// A capture is a tree at rest and a way of asking for its local transforms at any second.
// There is no need to load a mesh, its pictures or its skin.
import { numbers, readGlb } from './glb.mjs';

export const zero = [0, 0, 0], still = [0, 0, 0, 1];
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const scale = (a, n) => a.map((v) => v * n);
export const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0);
export const cross = ([x, y, z], [a, b, c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
export function unit(v) {
  const n = Math.hypot(...v);
  if (!(n > 1e-10 && Number.isFinite(n))) throw Error('a direction or turn has no length');
  return scale(v, 1/n);
}
export const back = ([x, y, z, w]) => [-x, -y, -z, w];
export const times = ([x, y, z, w], [a, b, c, d]) =>
  [w*a+x*d+y*c-z*b, w*b+y*d+z*a-x*c, w*c+z*d+x*b-y*a, w*d-x*a-y*b-z*c];
export const rotate = (q, p) => times(times(q, [...p, 0]), back(q)).slice(0, 3);
export const around = (axis, angle) => [...scale(axis, Math.sin(angle/2)), Math.cos(angle/2)];
export const up = [0, 1, 0];

function between(a, b, f) {
  if (a.length === 3) return add(a, scale(sub(b, a), f));
  const d = dot(a, b);
  if (d < 0) return between(a, scale(b, -1), f);
  if (d > 0.9995) return unit(add(a, scale(sub(b, a), f)));
  const t = Math.acos(d);
  return unit(add(scale(a, Math.sin((1-f)*t)), scale(b, Math.sin(f*t))));
}

export function tree(nodes) {
  if (!nodes?.length || nodes.length > 65536) throw Error('expected a tree of 1 to 65536 joints');
  const parents = nodes.map(() => -1), order = [];
  for (const [i, n] of nodes.entries()) {
    for (const j of n.children ?? []) {
      if (parents[j] !== -1) throw Error('missing joint or two parents for one joint');
      parents[j] = i;
    }
    if (n.matrix || (n.scale && !n.scale.every((x) => x > 0 && Math.abs(x-n.scale[0]) < 1e-6))) {
      throw Error('export the skeleton with separate translation, turn and uniform scale on each joint');
    }
  }
  for (const [i, parent] of parents.entries()) if (parent < 0) order.push(i);
  for (const i of order) for (const j of nodes[i].children ?? []) order.push(j);
  if (order.length !== nodes.length) throw Error('a joint is its own ancestor');
  const rest = nodes.map((n) => ({ p: n.translation ?? zero, q: unit(n.rotation ?? still), s: n.scale?.[0] ?? 1 }));
  function world(pose) {
    const out = [];
    for (const i of order) {
      const { p, q, s } = pose[i], a = out[parents[i]];
      out[i] = a ? { p: add(a.p, rotate(a.q, scale(p, a.s))), q: times(a.q, q), s: a.s*s } : pose[i];
    }
    return out;
  }
  return { nodes, parents, order, rest, world, bind: world(rest) };
}

export function gltf(glb, name) {
  const { nodes, animations = [] } = glb.json;
  const a = name == null && animations.length === 1 ? animations[0] : animations.find((c) => c.name === name);
  if (!a) throw Error('choose one clip by name from ' + animations.map((c) => c.name).join(', '));
  const rig = tree(nodes), used = new Set(), tracks = [];
  let end = 0, keys = 0;
  for (const { sampler, target: { node, path } } of a.channels) {
    if (path === 'weights') continue;
    const s = a.samplers[sampler], width = path === 'rotation' ? 4 : 3;
    if (!s || !rig.rest[node] || !['translation', 'rotation', 'scale'].includes(path) || used.has(node + path)) throw Error('broken or repeated joint channel');
    used.add(node + path);
    if (!['LINEAR', 'STEP'].includes(s.interpolation ?? 'LINEAR')) throw Error('export straight or stepped keys for ' + nodes[node].name);
    const t = numbers(glb, s.input, 'key times'), v = numbers(glb, s.output, 'joint keys');
    if ((keys += t.count) > 8e6 || t.wide !== 1 || !t.count || t.count !== v.count || v.wide !== width ||
        !t.out.every((x, k) => Number.isFinite(x) && x >= 0 && (!k || x > t.out[k-1])) || !v.out.every(Number.isFinite)) throw Error('check the times and values on ' + nodes[node].name);
    if (path === 'scale') {
      if (!v.out.every((x) => Math.abs(x-rig.rest[node].s) < 1e-5)) throw Error('bake moving scales into the skeleton first');
      continue;
    }
    end = Math.max(end, t.out.at(-1));
    const key = (i) => Array.from(v.out.subarray(i*width, (i+1)*width));
    tracks.push((pose, at) => {
      let l = 0, r = t.count;
      while (r-l > 1) { const k = (l+r) >> 1; if (t.out[k] <= at) l = k; else r = k; }
      const v = r === t.count || at <= t.out[l] || s.interpolation === 'STEP' ? key(l) :
        between(key(l), key(r), (at-t.out[l])/(t.out[r]-t.out[l]));
      if (width === 4) pose[node].q = unit(v);
      else pose[node].p = v;
    });
  }
  return { ...rig, end, sample(at) {
    const out = rig.rest.map((j) => ({ ...j }));
    for (const put of tracks) put(out, at);
    return rig.world(out);
  } };
}

// BVH rotations are intrinsic, in the order the file gives, including on the root.
export function bvh(text) {
  const lines = text.trim().split(/\r?\n\s*MOTION\s*\r?\n/);
  if (lines.length !== 2) throw Error('no BVH motion section');
  const words = lines[0].match(/[{}]|[^\s{}]+/g) ?? [], nodes = [], channels = [];
  let i = 0, width = 0;
  function want(s) { if (words[i++] !== s) throw Error('expected ' + s + ' in the BVH hierarchy'); }
  function joint(depth) {
    if (depth > 256 || nodes.length >= 1024) throw Error('too many BVH joints');
    const name = words[i++], index = nodes.length, children = [];
    want('{'); want('OFFSET');
    const translation = [Number(words[i++]), Number(words[i++]), Number(words[i++])];
    if (!translation.every(Number.isFinite)) throw Error('bad joint offset at ' + name);
    nodes.push({ name, children, translation });
    want('CHANNELS');
    const count = Number(words[i++]);
    if (![3, 6].includes(count)) throw Error('expected three or six channels at ' + name);
    for (let j = 0; j < count; j++) {
      const channel = words[i++];
      if (!/^[XYZ](position|rotation)$/.test(channel)) throw Error('unknown BVH channel ' + channel);
      const axis = 'XYZ'.indexOf(channel[0]);
      channels.push({ index, axis, direction: [0, 1, 2].map((k) => +(k === axis)), turn: channel.endsWith('rotation') });
      width++;
    }
    while (words[i] === 'JOINT') { i++; children.push(joint(depth+1)); }
    if (words[i] === 'End') { i++; want('Site'); want('{'); want('OFFSET'); i += 3; want('}'); }
    want('}');
    return index;
  }
  want('HIERARCHY'); want('ROOT'); joint(0);
  const rows = lines[1].trim().split(/\r?\n/);
  const count = Number(rows.shift()?.match(/^Frames:\s*(\d+)\s*$/)?.[1]);
  const dt = Number(rows.shift()?.match(/^\s*Frame Time:\s*(\S+)\s*$/)?.[1]);
  if (i !== words.length || !(dt > 0 && Number.isFinite(dt)) || count !== rows.length || count < 2) throw Error('check the BVH hierarchy, frame count and time');
  const rig = tree(nodes);
  function frame(k) {
    const values = rows[k].trim().split(/\s+/).map(Number);
    if (values.length !== width || !values.every(Number.isFinite)) throw Error('broken BVH frame ' + (k+1));
    const out = rig.rest.map((j) => ({ ...j, p: j.p.slice() }));
    for (const [i, { index, axis, direction, turn }] of channels.entries()) {
      const n = out[index];
      if (turn) n.q = times(n.q, around(direction, values[i]*Math.PI/180));
      else n.p[axis] += values[i];
    }
    return out;
  }
  return { ...rig, end: (count-1)*dt, sample(at) {
    const t = Math.max(0, Math.min(at/dt, count-1)), k = Math.floor(t), a = frame(k);
    if (t === k) return rig.world(a);
    const b = frame(k+1);
    return rig.world(a.map(({ p, q, s }, j) => ({ p: between(p, b[j].p, t-k), q: between(q, b[j].q, t-k), s })));
  } };
}

export function capture(bytes, name, read) {
  if (bytes.toString('ascii', 0, 4) === 'glTF') return gltf(readGlb(bytes), name);
  const text = bytes.toString('utf8').trimStart();
  if (!text.startsWith('{')) return bvh(text);
  const json = JSON.parse(text);
  if (json.asset?.version !== '2.0' || json.buffers?.length !== 1) throw Error('expected glTF 2.0 with one data buffer');
  const uri = json.buffers[0].uri;
  if (/^data:application\/(octet-stream|gltf-buffer);base64,/.test(uri)) return gltf({ json, bin: Buffer.from(uri.split(',')[1], 'base64') }, name);
  if (!/^[a-zA-Z0-9_. -]+\.bin$/i.test(uri)) throw Error('put a .bin beside the .gltf or embed it');
  return gltf({ json, bin: read(uri) }, name);
}
