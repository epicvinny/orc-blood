// Exercise the same commands as a game, including on a computer without a graphics card.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { launch, onCard } from '../lib/browser.mjs';
import { Host, streamInfo } from '../web/host.js';
import { game, says } from './kit.mjs';

const words = (...parts) => new Uint8Array(new Uint32Array(parts.flat()).buffer);

test('check rejects a settled picture missing its planted copies even when other things draw', async () => {
  for (const [ready, why] of [[1, /only 1 of 2 planted/], [2, /no indirect draws/], [3, /orc_draw_stats\.planted/]]) {
    const stats = JSON.stringify(JSON.stringify({ planted: { total: 2, ready } }));
    const g = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', `@export("orc_draw_stats")
pub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 { copy_out(mut out, std.bytes.of_str(${stats})) }
@export("orc_words")`));
    try {
      const { code, json } = await g.orc('check', '--json');
      assert.ok(code === 1 && says(json, null, why), JSON.stringify(json));
    } finally { g.end(); }
  }
});

test('compute counts as a timed pass and a steady dispatch can replay', () => {
  const info = streamInfo(words([32, 3, 70, 40, 1], [33, 4, 70, 1, 1, 1]));
  assert.equal(info.passes, 1);
  assert.deepEqual(info.lifecycleOps, ['compute']);
  assert.deepEqual(streamInfo(words([33, 4, 70, 1, 1, 1])).lifecycleOps, []);
  assert.throws(() => streamInfo(words([33, 3, 70, 1, 1])), /cut off/);
  assert.throws(() => Host.prototype.run.call({ device: { createCommandEncoder: () => ({}) } }, words([34, 2, 31, 4])), /outside a pass/);
});

test('replacing the inputs keeps the compute pipeline until the shader goes', () => {
  const groups = [], made = [];
  const device = {
    createCommandEncoder: () => ({ finish() {} }), queue: { submit() {} },
    createComputePipeline: ({ compute }) => {
      made.push(compute.module);
      return { getBindGroupLayout: () => compute.module };
    },
    createBindGroup: ({ layout, entries }) => groups.push([layout, entries[0].resource.buffer]),
  };
  const host = Object.assign(Object.create(Host.prototype), { device, objects: new Map() });
  host.put(40, { kind: 'shader', module: 'first' });
  for (const id of [1, 2]) host.put(id, { kind: 'buffer', buffer: id });
  host.run(words([32, 3, 70, 40, 1], [2, 1, 70], [32, 3, 70, 40, 2]));
  host.free(40);
  host.put(40, { kind: 'shader', module: 'next' });
  host.run(words([32, 3, 71, 40, 1]));
  assert.deepEqual(made, ['first', 'next']);
  assert.deepEqual(groups, [['first', 1], ['first', 2], ['next', 1]]);
});

test('the card picks detail, rejects hidden, tiny and off-screen copies and keeps sun casters', async () => {
  const browser = await launch({ card: onCard() });
  try {
    const page = await browser.newPage();
    const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
    await page.route('**/*', (route) => {
      const file = new URL(route.request().url()).pathname;
      return file === '/host.js' || file === '/surfaces.js'
        ? route.fulfill({ contentType: 'text/javascript', body: read(`../web${file}`) })
        : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    });
    await page.goto('http://127.0.0.1/');
    const result = await page.evaluate(async ([code, mesh]) => {
      const { Host: Runner } = await import('/host.js');
      const gpu = await navigator.gpu.requestAdapter();
      const device = await gpu.requestDevice();
      const errors = [], host = new Runner(device, null, (problem) => errors.push(problem));
      device.pushErrorScope('validation');
      function buffer(id, bytes, usage, data) {
        const b = device.createBuffer({ size: bytes, usage: usage | GPUBufferUsage.COPY_DST });
        if (data) device.queue.writeBuffer(b, 0, data);
        host.put(id, { kind: 'buffer', buffer: b, bytes });
        return b;
      }
      const u = GPUBufferUsage.UNIFORM, s = GPUBufferUsage.STORAGE;
      const frame = new Float32Array(428);
      frame[0] = frame[5] = 1;
      frame[11] = -1;
      frame[14] = 0.1;
      frame[16] = frame[21] = 1;
      frame[26] = -1;
      frame.set([64, 64, 1 / 64, 1 / 64], 56);
      frame[19] = 2;
      const camera = buffer(1, frame.byteLength, u, frame);
      const n = 100000, data = new Float32Array(n * 36);
      const bits = new Uint32Array(data.buffer);
      for (let i = 0; i < n; i++) {
        const off = i * 36;
        // Two distant crowns, one in front of the eye and one behind.
        // Both must cast with branches, even though only one gets a card.
        const crown = i === 2 || i === 6;
        const x = i >= 5 && !crown ? 300 : 0, z = [-1, -6, -12, -8, -6, -1, 12][i] ?? -1;
        data.set([x, 0, z, i === 3 ? 0.001 : 0.1, 400, 600, crown || i === 5 ? 500 : 0, i === 4 ? 1 : 0], off + 20);
        data[off + 3] = x;
        data[off + 11] = z;
        bits.set([0, 2, 4, 0], off + 28);
        data.set([0.04, 0.1, crown ? 2 : 0], off + 32);
        if (crown) data[off] = data[off + 5] = data[off + 10] = 1;
      }
      const plants = buffer(2, data.byteLength, s, data);
      // The argument rows can be in a different order from the mesh slots.
      // The last word carries the seats in each list above the number of lists.
      const seats = (count, lists = 1) => (count << 3) | lists;
      const bins = buffer(3, 96, s, new Uint32Array([0, 2, 0, seats(1), 1, 3, 0, seats(1), 2, 1, 0, seats(1), 3, 0, 0, seats(2), 5, 4, 0, seats(1), 6, 5, 0, seats(1)]));
      buffer(4, 16 * 80, s | GPUBufferUsage.VERTEX);
      const args = buffer(5, 200, s | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC);
      const sides = new Float32Array(32);
      sides.set([-1, 0, -1, 0, 1, 0, -1, 0]);
      sides.set([100, 0.5, 1, 0], 20);
      const control = buffer(6, 128, u, sides);
      const texture = device.createTexture({ size: [32, 32], mipLevelCount: 6, format: 'rg16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      host.put(8, { kind: 'texture', texture, view: texture.createView() });
      const enc = device.createCommandEncoder();
      for (let i = 0; i < 6; i++) {
        const view = texture.createView({ baseMipLevel: i, mipLevelCount: 1 });
        enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0.5, 0.75, 0, 0] }] }).end();
      }
      device.queue.submit([enc.finish()]);
      host.shader(9, code);
      const commands = [32, 9, 12, 9, 1, 2, 3, 4, 5, 6, 0x80000008, 33, 4, 12, Math.ceil(n / 64), 1, 1];
      host.run(new Uint8Array(new Uint32Array(commands).buffer));
      const copy = device.createCommandEncoder();
      const out = device.createBuffer({ size: 120, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      copy.copyBufferToBuffer(args, 0, out, 0, 120);
      device.queue.submit([copy.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const counts = [...new Uint32Array(out.getMappedRange())].filter((_, i) => i % 5 === 1);
      out.unmap();
      // The first crown casts near. Both trees at twelve metres miss
      // the first square and join it in the next two, even behind us.
      data[26] = 10;
      data[34] = 2;
      sides.set([0, 0, 1, 5, 1, 0, 0, 0.02], 24);
      device.queue.writeBuffer(plants, 0, data);
      device.queue.writeBuffer(control, 0, sides);
      device.queue.writeBuffer(bins, 0, new Uint32Array([0, 0, 0, seats(1), 1, 1, 1, seats(1, 3), 4, 4, 0, seats(1), 5, 5, 3, seats(3, 3), 14, 8, 0, seats(1), 15, 9, 0, seats(1)]));
      device.queue.writeBuffer(args, 0, new Uint32Array(50));
      host.run(new Uint8Array(new Uint32Array([33, 4, 12, Math.ceil(n / 64), 1, 1]).buffer));
      const read = device.createCommandEncoder();
      const rows = device.createBuffer({ size: 200, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      read.copyBufferToBuffer(args, 0, rows, 0, 200);
      device.queue.submit([read.finish()]);
      await rows.mapAsync(GPUMapMode.READ);
      const squares = [...new Uint32Array(rows.getMappedRange())].filter((_, i) => i % 5 === 1);
      rows.unmap();
      // The near cut keeps both children. At distance the parent alone must win.
      const words = new Uint32Array(36), reals = new Float32Array(words.buffer);
      for (let i = 0; i < 3; i++) {
        reals.set([0, 0, 0, i === 2 ? 1 : 0.5, i === 2 ? 0.25 : 0], 12 * i);
        words.set([i === 2 ? 0xffffffff : 2, 24 + i * 3, 3], 12 * i + 5);
        reals[12 * i + 11] = 1;
      }
      host.shader(13, mesh);
      const tree = buffer(14, words.byteLength, s, words);
      const transform = buffer(15, 160, s);
      const pages = buffer(16, 48, s | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_SRC);
      const command = buffer(17, 60, s | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC);
      const jobs = buffer(19, 48, s);
      buffer(20, 24, s);
      host.shader(21, mesh.replace('const again = false;', 'const again = true;'));
      for (const [id, shader] of [[18, 13], [22, 21]]) {
        host.run(wordsOf(32, 12, id, shader, 1, 14, 15, 5, 16, 6, 0x80000008, 19, 17, 20));
      }
      function wordsOf(...a) { return new Uint8Array(new Uint32Array(a).buffer); }
      async function cut(z, groups = 1, texel = 0, pair = false, again = false) {
        const row = (depth, scale) => [scale, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, depth, 0, 0, 0, 0, 0, 0, 0, 0];
        if (!again) {
          device.queue.writeBuffer(transform, 0, new Float32Array([...row(z, 1), ...row(z, 4)]));
          device.queue.writeBuffer(command, 0, new Uint32Array(15));
          const job = new Uint32Array([0, 3, 0, 0xffffffff, pair ? 2 : 1, 0, 0, pair ? 0 : 3, 0, 0, 0, 0]);
          new Float32Array(job.buffer)[5] = texel;
          device.queue.writeBuffer(jobs, 0, job);
        }
        host.run(wordsOf(33, 4, again ? 22 : 18, groups, 1, 1));
        const encoder = device.createCommandEncoder();
        const answer = device.createBuffer({ size: 52, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        encoder.copyBufferToBuffer(command, again ? 24 : 4, answer, 0, 4);
        encoder.copyBufferToBuffer(pages, 0, answer, 4, 48);
        device.queue.submit([encoder.finish()]);
        await answer.mapAsync(GPUMapMode.READ);
        const found = new Uint32Array(answer.getMappedRange());
        const out = Array.from({ length: found[0] }, (_, i) => {
          const p = 1 + (again ? 6 : 0) + i * 2;
          return [found[p], found[p + 1]];
        });
        answer.unmap();
        answer.destroy();
        return out.sort();
      }
      const hidden = await cut(-20);
      // The wall moved before lighting. The same cut must fill the hole.
      const clear = device.createCommandEncoder();
      for (let i = 0; i < 6; i++) {
        const view = texture.createView({ baseMipLevel: i, mipLevelCount: 1 });
        clear.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end();
      }
      device.queue.submit([clear.finish()]);
      const later = await cut(-20, 1, 0, false, true);
      device.queue.writeBuffer(control, 22 * 4, new Float32Array([0]));
      const near = await cut(-5), far = await cut(-20), behind = await cut(5);
      const split = await cut(-5, 2), spread = await cut(-5, 3), parent = await cut(-20, 3);
      const mixed = await cut(-20, 1, 0, true);
      const fine = await cut(-20, 1, 0.1), coarse = await cut(-5, 1, 0.3);
      device.queue.writeBuffer(camera, 19 * 4, new Float32Array([0]));
      const low = await cut(-5);
      device.queue.writeBuffer(tree, 32 * 4, new Float32Array([0, 0, -1, 0.01]));
      const back = await cut(-20);
      const error = await device.popErrorScope();
      if (error) errors.push(error.message);
      device.destroy();
      return { counts, squares, near, far, behind, hidden, later, fine, coarse, mixed, back, low, split, spread, parent, errors };
    }, [read('../../kit/plain/frame.wgsl') + read('../../kit/plain/cull_depth.wgsl') + read('../../kit/plain/cull.wgsl'),
      read('../../kit/plain/frame.wgsl') + read('../../kit/plain/cull_depth.wgsl') + read('../../kit/plain/cluster_mesh.wgsl')]);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.counts, [2, 1, 1, 1, 1, 0]);
    assert.deepEqual(result.squares, [1, 1, 1, 1, 1, 0, 2, 2, 1, 0]);
    assert.deepEqual(result.near, [[24, 0], [27, 0]]);
    assert.deepEqual(result.far, [[30, 0]]);
    assert.deepEqual(result.later, result.far);
    assert.deepEqual(result.mixed, [[24, 1], [27, 1], [30, 0]]);
    assert.deepEqual(result.fine, result.near);
    assert.deepEqual(result.coarse, result.far);
    assert.deepEqual(result.back, []);
    assert.deepEqual(result.split.sort(), result.near);
    assert.deepEqual(result.spread.sort(), result.near);
    assert.deepEqual(result.parent, result.far);
    assert.deepEqual(result.behind, []);
    assert.deepEqual(result.hidden, []);
    assert.deepEqual(result.low, result.far);
  } finally { await browser.close(); }
});
