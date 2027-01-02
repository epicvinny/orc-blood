// Garland and Heckbert, Surface Simplification Using Quadric Error Metrics.
// Keep endpoints so a cheaper triangle still uses exactly the same material,
// normal and texture coordinates. Never collapse an edge on the cut.
import fs from 'node:fs';
import { flatten, readGlb } from './glb.mjs';
import { stopped } from './say.mjs';

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normal = (a, b, c) => cross(minus(b, a), minus(c, a));
const length = (a) => Math.sqrt(dot(a, a));
const distance = (a, b) => length(minus(a, b));

// When both fans project with the same winding, they cover the same
// polygon. Within that projection their separation is bounded by the
// thickness of a slab containing the old one-ring. A fold, a split fan
// or a flat triangle falls back to the length of the collapsing edge.
function thickness(points, fan, from, to, edge) {
  if (fan.faces.length !== fan.adjacent.size) return edge;
  const axis = [0, 0, 0], normals = [];
  for (const face of fan.faces) {
    const n = normal(points[face[0]], points[face[1]], points[face[2]]);
    normals.push(n);
    for (let j = 0; j < 3; j++) axis[j] += n[j];
    if (!face.includes(to)) normals.push(normal(...face.map((i) => points[i === from ? to : i])));
  }
  const size = length(axis);
  if (!size || normals.some((n) => dot(n, axis) <= 1e-8 * size * length(n))) return edge;
  let low = 0, high = 0;
  for (const i of fan.adjacent) {
    const h = dot(minus(points[i], points[from]), axis) / size;
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  return Math.min(edge, high - low + edge * 1e-7);
}

function simplify(points, faces, axis) {
  const wanted = Math.max(32, Math.ceil(faces.length / 2));
  let error = 0;
  let bounds = new Map();
  const costs = new Map();
  while (faces.length > wanted) {
    const uses = new Map(), edges = new Map(), rim = new Set();
    for (const face of faces) {
      const [a, b, c] = face;
      const n = normal(points[a], points[b], points[c]);
      const scale = length(n);
      const plane = scale ? [n[0] / scale, n[1] / scale, n[2] / scale, -dot(n, points[a]) / scale] : null;
      for (let j = 0; j < 3; j++) {
        const i = face[j], k = face[(j + 1) % 3];
        if (!uses.has(i)) uses.set(i, { faces: [], adjacent: new Set() });
        const u = uses.get(i);
        u.faces.push(face);
        u.adjacent.add(k).add(face[(j + 2) % 3]);
        if (!costs.has(i)) costs.set(i, new Float64Array(10));
        if (!error && plane) {
          const q = costs.get(i);
          let at = 0;
          for (let x = 0; x < 4; x++) for (let y = x; y < 4; y++) q[at++] += plane[x] * plane[y];
        }
        const key = Math.min(i, k) * points.length + Math.max(i, k);
        const edge = edges.get(key);
        if (edge) edge.count++;
        else edges.set(key, { i, k, count: 1 });
      }
    }
    for (const { i, k, count } of edges.values()) if (count !== 2) rim.add(i).add(k);
    const candidates = [];
    for (const { i, k } of edges.values()) {
      if (rim.has(i) && rim.has(k)) continue;
      const d = distance(points[i], points[k]);
      if (!d) continue;
      for (const [from, to] of [[i, k], [k, i]]) {
        if (rim.has(from)) continue;
        const [x, y, z] = points[to], q = costs.get(from);
        const price = x * (q[0] * x + 2 * (q[1] * y + q[2] * z + q[3])) +
          y * (q[4] * y + 2 * (q[5] * z + q[6])) + z * (q[7] * z + 2 * q[8]) + q[9];
        candidates.push({ from, to, price: Math.max(0, price) + 1e-8 * d * d, d });
      }
    }
    candidates.sort((a, b) => a.price - b.price || a.from - b.from || a.to - b.to);
    // Only a later change to the same patch can add to its error.
    // Carry the worst bound from the whole fan, including its two
    // disappearing triangles, to every replacement triangle.
    const busy = new Set(), move = new Map(), changed = new Map();
    for (const { from, to, d } of candidates) {
      if (busy.has(from) || busy.has(to)) continue;
      const around = uses.get(from), next = uses.get(to);
      let common = 0;
      for (const i of around.adjacent) if (next.adjacent.has(i)) common++;
      if (common !== 2) continue;
      let valid = true;
      for (const face of around.faces) {
        if (face.includes(to)) continue;
        const [a, b, c] = face;
        const was = normal(points[a], points[b], points[c]);
        const now = normal(...face.map((i) => points[i === from ? to : i]));
        if (dot(was, now) <= 0.01 * dot(was, was) || (axis >= 0 && was[axis] * now[axis] <= 0)) { valid = false; break; }
      }
      if (!valid) continue;
      move.set(from, to);
      for (const u of [around, next]) for (const i of u.adjacent) busy.add(i);
      const q = costs.get(to), r = costs.get(from);
      for (let i = 0; i < q.length; i++) q[i] += r[i];
      let prior = 0;
      for (const f of around.faces) prior = Math.max(prior, bounds.get(f) ?? 0);
      const bound = prior + thickness(points, around, from, to, d);
      for (const f of around.faces) changed.set(f, bound);
      error = Math.max(error, bound);
      if (faces.length - 2 * move.size <= wanted) break;
    }
    if (!move.size) break;
    const kept = [], nextBounds = new Map();
    for (const face of faces) {
      const a = move.get(face[0]) ?? face[0], b = move.get(face[1]) ?? face[1], c = move.get(face[2]) ?? face[2];
      if (a === b || b === c || c === a) continue;
      const next = changed.has(face) ? [a, b, c] : face;
      kept.push(next);
      const bound = changed.get(face) ?? bounds.get(face);
      if (bound !== undefined) nextBounds.set(next, bound);
    }
    faces = kept;
    bounds = nextBounds;
  }
  return { faces, error };
}

// On a sheet the height difference is linear inside each overlap of
// two triangles. Its extreme is at a corner or where two edges cross.
// Compare the two cuts directly so distant, unrelated collapses in
// successive rounds do not add up at one point.
export function separation(points, before, after, h) {
  const x = (h + 1) % 3, y = (h + 2) % 3;
  const bounds = (face) => {
    const [a, b, c] = face.map((i) => points[i]);
    return { p: [a, b, c], left: Math.min(a[x], b[x], c[x]), right: Math.max(a[x], b[x], c[x]),
      low: Math.min(a[y], b[y], c[y]), high: Math.max(a[y], b[y], c[y]) };
  };
  let gap = 0;
  function corners(p, [a, b, c]) {
    const dx = b[x] - a[x], dy = b[y] - a[y], ex = c[x] - a[x], ey = c[y] - a[y];
    const det = dx * ey - dy * ex;
    for (const q of p) {
      if (q === a || q === b || q === c) continue;
      const u = q[x] - a[x], v = q[y] - a[y];
      const s = (u * ey - v * ex) / det, t = (v * dx - u * dy) / det;
      if (s >= -1e-9 && t >= -1e-9 && s + t <= 1.000000001) {
        gap = Math.max(gap, Math.abs(q[h] - a[h] - s * (b[h] - a[h]) - t * (c[h] - a[h])));
      }
    }
  }
  const coarse = after.map(bounds);
  for (const face of before) {
    const f = bounds(face);
    for (const g of coarse) {
      if (f.left >= g.right || f.right <= g.left || f.low >= g.high || f.high <= g.low) continue;
      corners(f.p, g.p);
      corners(g.p, f.p);
      for (let i = 0; i < 3; i++) {
        const a = f.p[i], b = f.p[(i + 1) % 3];
        const dx = b[x] - a[x], dy = b[y] - a[y];
        for (let j = 0; j < 3; j++) {
          const c = g.p[j], d = g.p[(j + 1) % 3];
          if (a === c || a === d || b === c || b === d) continue;
          const ex = d[x] - c[x], ey = d[y] - c[y], det = dx * ey - dy * ex;
          if (!det) continue;
          const u = c[x] - a[x], v = c[y] - a[y];
          const s = (u * ey - v * ex) / det, t = (u * dy - v * dx) / det;
          if (s > 0 && s < 1 && t > 0 && t < 1) {
            gap = Math.max(gap, Math.abs(a[h] - c[h] + s * (b[h] - a[h]) - t * (d[h] - c[h])));
          }
        }
      }
    }
  }
  return gap;
}


// Sort once by interleaved centroid coordinates. Every parent replaces an
// entire pair of children. Each child's sphere lies inside its parent's,
// so the two decisions agree even on the very first pixel of a silhouette.
function spread(x) {
  x = (x | x << 16) & 0x030000ff;
  x = (x | x << 8) & 0x0300f00f;
  x = (x | x << 4) & 0x030c30c3;
  return (x | x << 2) & 0x09249249;
}

export function hierarchy(points, triangles) {
  if (!triangles.length || points.length > 4194304 || triangles.length > 2000000) throw stopped('a cluster tree needs 1 to 2000000 triangles and at most 4194304 points', 'Split the model into smaller parts.');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let j = 0; j < 3; j++) {
    lo[j] = Math.min(lo[j], p[j]);
    hi[j] = Math.max(hi[j], p[j]);
  }
  // Do not stretch a shallow rock or a fold of ground into a cube.
  // Splitting thin layers by height would turn their borders into long strips.
  const span = hi.map((v, i) => v - lo[i]);
  const side = Math.max(...span) || 1;
  // For a shallow sheet seen along its short axis, preserve the winding
  // of every fan. All levels then cover the same projection. The distance
  // between them cannot exceed the height range of the original patch.
  let axis = span.indexOf(Math.min(...span));
  if (span[axis] * 8 >= side) axis = -1;
  const keys = new Uint32Array(triangles.length);
  let sign = 0;
  for (let i = 0; i < triangles.length; i++) {
    const [a, b, c] = triangles[i];
    if (axis >= 0) {
      const way = Math.sign(normal(points[a], points[b], points[c])[axis]);
      if (!way || (sign && sign !== way)) axis = -1;
      sign = way;
    }
    for (let j = 0; j < 3; j++) {
      const centre = (points[a][j] + points[b][j] + points[c][j]) / 3;
      if (span[j] * 8 >= side) keys[i] |= spread(Math.round(1023 * (centre - lo[j]) / side)) << j;
    }
  }
  const order = Uint32Array.from(keys, (_, i) => i).sort((a, b) => keys[a] - keys[b]);
  const nodes = [], heights = [];
  let level = [];
  for (let i = 0; i < triangles.length; i += 256) {
    const faces = Array.from(order.subarray(i, i + 256), (k) => triangles[k]);
    const at = [0, 0, 0];
    for (const face of faces) for (const k of face) for (let j = 0; j < 3; j++) at[j] += points[k][j] / (3 * faces.length);
    let radius = 0;
    for (const face of faces) for (const k of face) radius = Math.max(radius, distance(at, points[k]));
    if (axis >= 0) {
      let low = Infinity, high = -Infinity;
      for (const face of faces) for (const k of face) {
        low = Math.min(low, points[k][axis]);
        high = Math.max(high, points[k][axis]);
      }
      heights.push([low, high]);
    }
    level.push(nodes.length);
    nodes.push({ at, radius, faces, error: 0, parent: -1 });
  }
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 === level.length) { next.push(level[i]); continue; }
      const a = nodes[level[i]], b = nodes[level[i + 1]];
      const joined = a.faces.concat(b.faces);
      // Open fans, disconnected cards and split normals can leave no legal
      // collapse. Stop that branch instead of copying it all the way up.
      if (joined.length > 2048) continue;
      const coarse = simplify(points, joined, axis);
      if (coarse.faces.length === joined.length) continue;
      const at = a.at.map((v, j) => (v + b.at[j]) * 0.5);
      const radius = Math.max(distance(at, a.at) + a.radius, distance(at, b.at) + b.radius);
      a.parent = b.parent = nodes.length;
      next.push(nodes.length);
      const previous = Math.max(a.error, b.error);
      let error = previous + coarse.error;
      if (axis >= 0) {
        const [x, y] = heights[level[i]], [u, v] = heights[level[i + 1]];
        const low = Math.min(x, u), high = Math.max(y, v);
        heights.push([low, high]);
        const gap = separation(points, joined, coarse.faces, axis);
        error = Math.min(error, Math.max(previous, high - low) + side * 1e-9, previous + gap + side * 1e-8);
      }
      nodes.push({ at, radius, faces: coarse.faces, error, parent: -1 });
    }
    level = next;
  }
  return nodes;
}

// A bent or closed group may have no common back. Keep it in that case.
// The shader widens this cone by the angle subtended by the group's ball.
export function backCone(points, faces) {
  const sum = [0, 0, 0], normals = [];
  for (const [a, b, c] of faces) {
    const n = normal(points[a], points[b], points[c]), size = length(n);
    if (!size) continue;
    for (let i = 0; i < 3; i++) sum[i] += n[i];
    normals.push(n.map(v => v / size));
  }
  const size = length(sum), axis = sum.map(v => v / (size || 1));
  let least = 1;
  for (const n of normals) least = Math.min(least, dot(axis, n));
  if (!size || least <= 0) return [0, 0, 0, 1];
  return [...axis, Math.min(1, Math.sqrt(1 - least * least) + 1e-5)];
}

// One instance draws at most 128 triangles. Keep one byte per corner,
// followed by the shared point numbers. Neighbours at different levels
// must read the very same point on a border, including across UV seams.
function pages(faces, short) {
  const result = [];
  let at = 0;
  while (at < faces.length) {
    const points = new Map(), indices = [];
    while (at < faces.length && indices.length < 384) {
      const face = faces[at];
      if (points.size + face.filter(k => !points.has(k)).length > 256) break;
      for (const k of face) {
        if (!points.has(k)) points.set(k, points.size);
        indices.push(points.get(k));
      }
      at++;
    }
    const start = (indices.length + 3) & ~3;
    const data = Buffer.alloc((start + points.size * (short ? 2 : 4) + 3) & ~3);
    data.set(indices);
    for (const [k, i] of points) {
      if (short) data.writeUInt16LE(k, start + 2 * i);
      else data.writeUInt32LE(k, start + 4 * i);
    }
    result.push({ data, count: indices.length / 3, points: points.size });
  }
  return result;
}

export function clusterBytes(points, nodes) {
  const short = points.length <= 65536;
  const header = Buffer.alloc(nodes.length * 48), chunks = [header];
  let offset = header.length;
  nodes.forEach((n, i) => {
    const p = i * 48, strips = pages(n.faces, short);
    for (let j = 0; j < 3; j++) header.writeFloatLE(n.at[j], p + j * 4);
    header.writeFloatLE(n.radius + 0.0001, p + 12);
    header.writeFloatLE(n.error, p + 16);
    header.writeInt32LE(n.parent, p + 20);
    header.writeUInt32LE(offset / 4, p + 24);
    header.writeUInt32LE(strips.length | (short ? 0x10000 : 0x20000), p + 28);
    backCone(points, n.faces).forEach((v, j) => header.writeFloatLE(v, p + 32 + 4 * j));
    const table = Buffer.alloc(8 * strips.length);
    chunks.push(table);
    offset += table.length;
    strips.forEach(({ data, count, points }, j) => {
      table.writeUInt32LE(offset / 4, j * 8);
      table.writeUInt32LE(count | (points << 8), j * 8 + 4);
      chunks.push(data);
      offset += data.length;
    });
  });
  if (offset + 16 > 128 * 1024 * 1024) throw stopped('the cluster tree exceeds 128 MiB', 'Split this mesh into smaller parts.');
  const tail = Buffer.alloc(16);
  tail.writeUInt32LE(nodes.length);
  tail.writeUInt32LE(offset + 16, 4);
  tail.write('orcTree2', 8, 'ascii');
  chunks.push(tail);
  return Buffer.concat(chunks, offset + 16);
}

// One extra buffer view keeps the file an ordinary two-chunk glb. The footer
// finds the view without a second parse of the model's JSON in the game.
export function packClusters(bytes, dest) {
  const glb = readGlb(bytes), { json, bin } = glb;
  const mesh = json.meshes?.[0], face = mesh?.primitives[0];
  if (json.meshes?.length !== 1 || mesh.primitives.length !== 1 || (face.mode ?? 4) !== 4 ||
      json.nodes?.length !== 1 || json.nodes[0].mesh !== 0 || json.skins?.length || json.animations?.length || !json.buffers?.[0] ||
      face.indices === undefined || face.targets || (json.materials?.[face.material]?.alphaMode ?? 'OPAQUE') !== 'OPAQUE' || json.asset?.extras?.orcClusters !== undefined) {
    throw stopped('clusters need one stiff, opaque indexed mesh on one node', 'Export one solid part with no animation or previous cluster tree.');
  }
  const flat = flatten(glb);
  if (flat.bad || flat.noNormals || json.accessors[face.indices].count !== flat.triangles.length * 3) throw stopped('the mesh has broken points, indices or missing normals', 'Check it with orc model --measure.');
  const nodes = hierarchy(flat.points, flat.triangles);
  const tree = clusterBytes(flat.points, nodes);
  const orcClusters = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: tree.length });
  json.asset.extras = { ...json.asset.extras, orcClusters };
  json.buffers[0].byteLength = bin.length + tree.length;
  const raw = Buffer.from(JSON.stringify(json)), desc = Buffer.concat([raw, Buffer.alloc(-raw.length & 3, 32)]);
  const out = Buffer.concat([bytes.subarray(0, 20), desc, Buffer.alloc(8), bin, tree]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(desc.length, 12);
  out.writeUInt32LE(bin.length + tree.length, desc.length + 20);
  out.writeUInt32LE(0x004e4942, desc.length + 24);
  try { fs.writeFileSync(dest, out, { flag: 'wx' }); } catch (e) {
    throw stopped(`can't write ${dest}: ${e.message}`, 'Choose a new file in an existing folder.');
  }
  const triangles = flat.triangles.length, coarse = nodes.reduce((sum, n) => sum + (n.parent === -1 ? n.faces.length : 0), 0);
  return { verdict: 'pass', file: dest, nodes: nodes.length, triangles, coarse, bytes: tree.length,
    lines: [`${dest}: ${nodes.length} clusters, ${triangles} triangles down to ${coarse}, ${tree.length} extra bytes.`],
    unchecked: ['how it looks or how fast it draws'] };
}
