// A .glb as the studio of orc pose draws it: its corners on their joints, its looks and how it stands at rest. In Node and in the page. Nodes stand in the order
// in which the engine keeps them, parents before their children, so a pose of the game fits by its numbers alone.
import { NOWHERE, both, placed } from './space.js';

const KINDS = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** So many numbers a corner has: place, normal, place on the picture, four joints in two, four weights. */
export const CORNER = 14;

/** { json, view } of a file's bytes. */
export function opened(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw Error('it is no .glb file');
  const long = v.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))), at = 20 + long;
  return { json, bin: at + 8 <= v.byteLength ? bytes.subarray(at + 8, at + 8 + v.getUint32(at, true)) : new Uint8Array(0) };
}
/** The numbers behind an accessor. */
export function read({ json, bin }, index) {
  const a = json.accessors[index], [get, size, full] = KINDS[a.componentType], wide = WIDE[a.type], out = new Float32Array(a.count * wide);
  if (a.bufferView === undefined) return { out, wide, count: a.count };
  const b = json.bufferViews[a.bufferView], from = (b.byteOffset ?? 0) + (a.byteOffset ?? 0), step = b.byteStride || size * wide, v = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < wide; k++) { const x = v[get](from + i * step + k * size, true); out[i * wide + k] = a.normalized ? Math.max(-1, x / full) : x; }
  return { out, wide, count: a.count };
}

/** The nodes in the engine's order: { nodes: [{ name, parent, own }], place: number in the file to number here, rest: twelve numbers for each }. */
export function skeleton(json) {
  const all = json.nodes ?? [], parents = all.map(() => -1);
  for (const [i, n] of all.entries()) for (const c of n.children ?? []) parents[c] = i;
  const order = all.map((_, i) => i).filter((i) => parents[i] < 0);
  for (const i of order) order.push(...all[i].children ?? []);
  const place = [];
  order.forEach((i, k) => { place[i] = k; });
  const nodes = order.map((i) => ({ name: all[i].name ?? '', parent: parents[i] < 0 ? -1 : place[parents[i]], file: i })), rest = new Float64Array(nodes.length * 12);
  nodes.forEach((n, k) => { const j = all[n.file], m = j.matrix, own = m ? [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]] : placed(j.translation, j.rotation, j.scale); both(n.parent < 0 ? NOWHERE : rest, n.parent < 0 ? 0 : n.parent * 12, own, 0, rest, k * 12); });
  return { nodes, place, rest };
}

/** All of it for drawing. `palette`: the joints that corners hang on, { node, back }; one that hangs on no skin stands on its own node. */
export function model(bytes) {
  const glb = opened(bytes), { json } = glb, { nodes, place, rest } = skeleton(json), palette = [], parts = [], skins = new Map();
  for (const [k, n] of nodes.entries()) {
    const own = json.nodes[n.file], mesh = json.meshes?.[own.mesh];
    if (!mesh) continue;
    let first;
    if (own.skin === undefined) { first = palette.length; palette.push({ node: k, back: NOWHERE }); } else if (skins.has(own.skin)) first = skins.get(own.skin); else {
      const s = json.skins[own.skin], m = s.inverseBindMatrices === undefined ? null : read(glb, s.inverseBindMatrices).out;
      skins.set(own.skin, first = palette.length);
      s.joints.forEach((j, i) => { const q = i * 16; palette.push({ node: place[j], back: m ? [m[q], m[q + 4], m[q + 8], m[q + 12], m[q + 1], m[q + 5], m[q + 9], m[q + 13], m[q + 2], m[q + 6], m[q + 10], m[q + 14]] : NOWHERE }); });
    }
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const at = read(glb, p.attributes.POSITION), many = at.count, has = (name) => (p.attributes[name] === undefined ? null : read(glb, p.attributes[name]).out), normal = has('NORMAL'), uv = has('TEXCOORD_0'), js = own.skin === undefined ? null : has('JOINTS_0'), ws = own.skin === undefined ? null : has('WEIGHTS_0');
      const order = p.indices === undefined ? Uint32Array.from({ length: many }, (_, i) => i) : Uint32Array.from(read(glb, p.indices).out), corners = new Float32Array(many * CORNER), words = new Uint32Array(corners.buffer);
      for (let i = 0; i < many; i++) {
        const q = i * CORNER, four = (all, or) => (all ? [0, 1, 2, 3].map((c) => all[i * 4 + c]) : or), j = four(js, [0, 0, 0, 0]).map((x) => x + first), w = four(ws, [1, 0, 0, 0]), sum = w[0] + w[1] + w[2] + w[3] || 1;
        corners.set([at.out[i * 3], at.out[i * 3 + 1], at.out[i * 3 + 2], ...(normal ? [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]] : [0, 1, 0]), ...(uv ? [uv[i * 2], uv[i * 2 + 1]] : [0, 0])], q);
        words[q + 8] = j[0] | (j[1] << 16);
        words[q + 9] = j[2] | (j[3] << 16);
        corners.set(w.map((x) => x / sum), q + 10);
      }
      if (!normal) smooth(corners, order);
      parts.push({ corners, order, material: p.material ?? -1 });
    }
  }
  const images = (json.images ?? []).map((i) => { const b = json.bufferViews?.[i.bufferView]; return b ? { type: i.mimeType ?? 'image/png', bytes: glb.bin.slice(b.byteOffset ?? 0, (b.byteOffset ?? 0) + b.byteLength) } : null; });
  const materials = (json.materials ?? []).map((m) => { const p = m.pbrMetallicRoughness ?? {}, t = json.textures?.[p.baseColorTexture?.index]; return { colour: p.baseColorFactor ?? [1, 1, 1, 1], rough: p.roughnessFactor ?? 1, metal: p.baseColorTexture && p.metallicRoughnessTexture ? 0.25 * (p.metallicFactor ?? 1) : p.metallicFactor ?? 1, image: t?.source ?? t?.extensions?.EXT_texture_webp?.source ?? -1, cut: m.alphaMode === 'MASK' ? m.alphaCutoff ?? 0.5 : 0, glow: m.emissiveFactor ?? [0, 0, 0] }; });
  return { nodes, rest, palette, parts, images, materials };
}
/** Normals for a file without any: the mean of the triangles round a corner. */
function smooth(corners, order) {
  for (let i = 0; i < corners.length; i += CORNER) corners.fill(0, i + 3, i + 6);
  for (let t = 0; t + 2 < order.length; t += 3) {
    const [a, b, c] = [order[t] * CORNER, order[t + 1] * CORNER, order[t + 2] * CORNER], e = [0, 1, 2].map((k) => corners[b + k] - corners[a + k]), f = [0, 1, 2].map((k) => corners[c + k] - corners[a + k]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) corners[v + 3 + k] += n[k];
  }
}
