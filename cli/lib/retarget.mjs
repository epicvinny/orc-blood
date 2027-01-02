import fs from 'node:fs';
import path from 'node:path';
import { capture, dot, scale, tree } from './capture.mjs';
import { readGlb } from './glb.mjs';
import { fit } from './limbs.mjs';
import { noLink, options, stopped } from './say.mjs';
import { MAX_GLB_BYTES } from './skeleton.mjs';

export const help = `orc retarget PLAN.json --onto FIGURE.glb --out MOVES.glb [--json]
  Give a two-legged figure the movements of others. Makes a new file of joints and clips, without a mesh.
  Plan: {"fps":30,"clips":[{"file":"walk.bvh","name":"Walk"},{"file":"take.glb","clip":"Jump","name":"Hop","start":0.1,"end":0.9,"rate":1.2}]}
  Files in the plan are relative to it. Give start and end in source seconds. Choose 30 or 60 keys a second.
  "arms":"bends" keeps the bends of the elbows instead of where the hands are from the hips.
  The path in each animation's extras.path is separate: [right, forward, turn left] from the start, metres and radians,
  every 1/60 second including zero and the very end. The pose stays in place. See docs/models.md for joint names.
  Use trusted files. The output must be new.`;

function read(file) {
  const s = fs.statSync(file);
  if (!s.isFile() || s.size > MAX_GLB_BYTES) throw Error('choose a file of at most 128 MiB');
  return fs.readFileSync(file);
}

export function moves(nodes, clips) {
  const data = [], bufferViews = [], accessors = [], animations = [];
  let offset = 0;
  function values(rows, type, more = {}) {
    // Signed, normalized shorts keep the error of a turn well under a millimetre at arm's length.
    const packed = type === 'VEC4', numbers = packed ? Int16Array.from(rows.flat(), (n) => Math.round(n*32767)) : Float32Array.from(rows.flat());
    const bytes = Buffer.from(numbers.buffer);
    data.push(bytes);
    const bufferView = bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }) - 1;
    offset += bytes.length;
    return accessors.push({ bufferView, type, count: rows.length, componentType: packed ? 5122 : 5126, ...(packed && { normalized: true }), ...more }) - 1;
  }
  for (const { name, frames, times, path, hips, joints } of clips) {
    const input = values(times, 'SCALAR', { min: [0], max: [times.at(-1)] });
    const samplers = [], channels = [];
    function track(node, path, output) {
      const sampler = samplers.push({ input, output }) - 1;
      channels.push({ sampler, target: { node, path } });
    }
    track(hips, 'translation', values(frames.map((f) => f[hips].p), 'VEC3'));
    for (const j of joints) {
      const turns = frames.map((f) => f[j].q);
      for (let i = 1; i < turns.length; i++) if (dot(turns[i-1], turns[i]) < 0) turns[i] = scale(turns[i], -1);
      track(j, 'rotation', values(turns, 'VEC4'));
    }
    animations.push({ name, channels, samplers, extras: { path: path.map((p) => p.map((v) => +v.toFixed(6))) } });
  }
  // Keep the target's indexing but no geometry, materials, extras or references to other files.
  const { order, parents } = tree(nodes), roots = order.filter((i) => parents[i] < 0);
  const doc = { asset: { version: '2.0', generator: 'ORC BLOOD, orc retarget' },
    scenes: [{ nodes: roots }], scene: 0,
    nodes: nodes.map(({ name, children, translation, rotation, scale }) => ({ name, children, translation, rotation, scale })),
    animations, accessors, bufferViews, buffers: [{ byteLength: offset }] };
  const json = Buffer.from(JSON.stringify(doc)), pad = Buffer.alloc(-json.length & 3, 32);
  const words = (...v) => Buffer.from(new Uint32Array(v).buffer);
  const n = json.length + pad.length;
  return Buffer.concat([words(0x46546c67, 2, 28+n+offset, n, 0x4e4f534a), json, pad, words(offset, 0x004e4942), ...data]);
}

export function retarget(argv) {
  const { named, plain } = options(argv, { onto: true, out: true });
  if (plain.length !== 1 || !named.onto || !named.out?.toLowerCase().endsWith('.glb')) throw stopped('give a plan, figure and new moves file', help);
  let where = plain[0];
  try {
    const plan = JSON.parse(read(where));
    if (!Array.isArray(plan.clips) || !plan.clips.length) throw Error('no clips in the plan');
    where = named.onto;
    const target = tree(readGlb(read(where)).json.nodes), names = new Set(), summary = [];
    let keys = 0;
    function* clips() {
      for (const cut of plan.clips) {
        const { file, name, clip } = cut;
        where = path.resolve(path.dirname(plain[0]), file);
        if (typeof name !== 'string' || !name.trim() || names.has(name)) throw Error('give each clip a different name');
        names.add(name);
        const source = capture(read(where), clip, (f) => read(path.join(path.dirname(where), f)));
        const options = { ...plan, ...cut };
        keys += ((options.end ?? source.end)-(options.start ?? 0))*60/(options.rate ?? 1);
        if (keys > 120000) throw Error('split the plan into shorter files');
        const motion = fit(source, target, options);
        summary.push({ name, seconds: motion.seconds, keys: motion.frames.length, travel: motion.path.at(-1) });
        yield { name, ...motion };
      }
    }
    const bytes = moves(target.nodes, clips());
    where = named.out;
    noLink(process.cwd(), where);
    fs.writeFileSync(where, bytes, { flag: 'wx' });
    return { verdict: 'pass', file: where, bytes: bytes.length, clips: summary,
      lines: [where + ': ' + summary.length + ' clips in ' + bytes.length + ' bytes. Credit their sources in CREDITS.md.'] };
  } catch (e) {
    throw stopped(e.message, e.code === 'EEXIST' ? 'Choose another output. The old file is untouched.' : 'Check this file and the joint names in the plan. See orc help retarget.', where);
  }
}
