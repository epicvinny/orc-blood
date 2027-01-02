// orc_inspect mode 3. Copy all numbers before the next call reuses the game's buffer.
import { GameError } from './game.js';

export function readPoses(bytes) {
  const bad = () => { throw new GameError('the list of poses is incomplete or has the wrong form', 'Use the same version of the engine and orc. See orc help upgrade.'); };
  let at = 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), decoder = new TextDecoder('utf-8', { fatal: true });
  const take = (n) => { const start = at; at += n; if (at > bytes.length) bad(); return start; };
  const count = () => v.getUint32(take(4), true);
  const text = () => { const n = count(), start = take(n); try { return decoder.decode(bytes.subarray(start, at)); } catch { bad(); } };
  const floats = (n) => {
    const numbers = [];
    for (let i = 0; i < n; i++) {
      const x = v.getFloat32(take(4), true);
      if (!Number.isFinite(x)) bad();
      numbers.push(x);
    }
    return numbers;
  };
  // somebody who is led by his recordings: where the walker is, what has him, and how his feet are held
  const leading = () => {
    const walker = floats(3), [low, tip, price] = floats(3), taken = count(), leads = [], feet = [], many = count();
    for (let i = 0; i < many; i++) { const clip = text(), [second, length, rate, share, steps, since, seconds] = floats(7); leads.push({ clip, second, length, rate, share, steps, since, seconds, group: count() }); }
    for (let i = 0; i < 2; i++) { const stands = count() > 0, at = floats(3), up = floats(3), [holds, off, turn, by] = floats(4); feet.push({ stands, at, up, holds, off, turn, by, why: text() }); }
    return { walker, low, tip, price, taken, leads, feet };
  };
  const version = count();
  if (version < 1 || version > 4) bad();
  const crowds = count(), actors = [], many = count();
  for (let index = 0; index < many; index++) {
    const file = text(), n = count();
    if (!n) throw new GameError(`figure ${index} (${file}) has no pose`, 'Check that the file is a figure and has arrived.');
    const place = floats(3), [yaw, size, low, tall, screen] = floats(version >= 2 ? 5 : 4);
    const support = version >= 3 ? [count(), ...floats(10)] : undefined;
    const world = floats(12);
    if (screen < 0 || screen > 1) bad();
    const legs = count() ? { ...Object.fromEntries(['shows', 'much', 'aloft'].map((k) => [k, floats(1)[0]])), left: floats(9), right: floats(9) } : null;
    const lead = version >= 4 && count() ? leading() : null;
    const clip = text(), [second, length, share, still] = floats(4), joints = [], held = [];
    for (let i = 0; i < n; i++) {
      const name = text(), parent = count() - 1;
      if (parent >= i) bad();
      joints.push({ name, parent, pose: floats(12), raw: floats(12) });
    }
    while (count()) held.push({ joint: text(), file: text(), at: floats(3), turn: floats(4), size: floats(3) });
    actors.push({ index, file, place, yaw, size, low, tall, screen, support, world, legs, lead, clip, second, length, share, still, joints, held });
  }
  if (at !== bytes.length) bad();
  return { actors, crowds };
}

export function poses(game) {
  const bytes = game.hasInspect() && game.i.receive('orc_inspect', game.h, 3);
  if (bytes?.length) return readPoses(bytes);
  if (game.lacks()) return null;
  throw new GameError('this game does not show the poses of its actors', 'Run orc upgrade and check orc_inspect in game/web.blood.', 'silent');
}

// Only for a close inspection. Read nine samples of the main eye, before adding the bones or text.
// A median keeps one errant pixel at a silhouette from changing the answer as a film advances.
const readers = new WeakMap();
export async function centreDepth(host) {
  const { device } = host, depth = host.objects.get(50);
  if (host.older || depth?.texture?.format !== 'depth32float' || !(depth.texture.usage & GPUTextureUsage.TEXTURE_BINDING)) return null;
  if (!readers.has(device)) {
    const module = device.createShaderModule({ code: `
      @group(0) @binding(0) var picture: texture_depth_2d;
      @group(0) @binding(1) var<storage, read_write> result: array<f32, 9>;
      @compute @workgroup_size(3, 3)
      fn centre(@builtin(local_invocation_id) xy: vec3u, @builtin(local_invocation_index) i: u32) {
        let size = vec2i(textureDimensions(picture));
        let at = size / 2 + (vec2i(xy.xy) - 1) * max(size / 80, vec2i(1));
        result[i] = textureLoad(picture, clamp(at, vec2i(0), size - 1), 0);
      }` });
    readers.set(device, device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'centre' } }));
  }
  const pipeline = readers.get(device), size = 9 * 4;
  let result, copy;
  try {
    result = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    copy = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: depth.view }, { binding: 1, resource: { buffer: result } },
    ] });
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(1);
    pass.end();
    encoder.copyBufferToBuffer(result, 0, copy, 0, size);
    device.queue.submit([encoder.finish()]);
    await copy.mapAsync(GPUMapMode.READ);
    const middle = new Float32Array(copy.getMappedRange()).slice().sort()[4];
    copy.unmap();
    return middle;
  } finally { copy?.destroy(); result?.destroy(); }
}
