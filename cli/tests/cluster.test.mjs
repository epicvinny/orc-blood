// Exercise the same commands as a game, including on a computer without a graphics card.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { Host, streamInfo } from '../web/host.js';

const words = (...parts) => new Uint8Array(new Uint32Array(parts.flat()).buffer);

test('compute counts as a timed pass and a steady dispatch can replay', () => {
  const info = streamInfo(words([32, 3, 70, 40, 1], [33, 4, 70, 1, 1, 1]));
  assert.equal(info.passes, 1);
  assert.deepEqual(info.lifecycleOps, ['compute']);
  assert.deepEqual(streamInfo(words([33, 4, 70, 1, 1, 1])).lifecycleOps, []);
  assert.throws(() => streamInfo(words([33, 3, 70, 1, 1])), /cut off/);
  assert.throws(() => Host.prototype.run.call({ device: { createCommandEncoder: () => ({}) } }, words([34, 2, 31, 4])), /outside a pass/);
});

test('the card picks detail, rejects hidden, tiny and off-screen copies and keeps sun casters', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
    await page.route('**/*', (route) => route.request().url().endsWith('/host.js')
      ? route.fulfill({ contentType: 'text/javascript', body: read('../web/host.js') })
      : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('http://127.0.0.1/');
    const result = await page.evaluate(async ([code, down]) => {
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
      buffer(1, frame.byteLength, u, frame);
      const n = 100000, data = new Float32Array(n * 36);
      const bits = new Uint32Array(data.buffer);
      for (let i = 0; i < n; i++) {
        const off = i * 36;
        const x = i >= 5 ? 300 : 0, z = [-1, -6, -12, -8, -6][i] ?? -1;
        data.set([x, 0, z, i === 3 ? 0.001 : 0.1, 400, 600, i === 5 ? 500 : 0, i === 4 ? 1 : 0], off + 20);
        data[off + 3] = x;
        data[off + 11] = z;
        bits.set([0, 2, 4, 0], off + 28);
        data.set([0.04, 0.1], off + 32);
      }
      buffer(2, data.byteLength, s, data);
      buffer(3, 24, s, new Uint32Array([0, 1, 2, 3, 4, 5]));
      buffer(4, 480, s | GPUBufferUsage.VERTEX);
      const args = buffer(5, 120, s | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC);
      const sides = new Float32Array(24);
      sides.set([-1, 0, -1, 0, 1, 0, -1, 0]);
      sides.set([100, 0.5, 1, 0], 20);
      buffer(6, 96, u, sides);
      buffer(7, 65 * 4, s);
      const texture = device.createTexture({ size: [64, 64], format: 'depth32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      host.put(8, { kind: 'texture', texture, view: texture.createView() });
      const enc = device.createCommandEncoder();
      enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: texture.createView(), depthLoadOp: 'clear', depthClearValue: 0.5, depthStoreOp: 'store' } }).end();
      device.queue.submit([enc.finish()]);
      host.shader(9, code);
      host.shader(10, down);
      const commands = [32, 4, 11, 10, 0x80000008, 7, 32, 9, 12, 9, 1, 2, 3, 4, 5, 6, 7, 33, 4, 11, 1, 1, 1, 33, 4, 12, Math.ceil(n / 64), 1, 1];
      host.run(new Uint8Array(new Uint32Array(commands).buffer));
      const copy = device.createCommandEncoder();
      const out = device.createBuffer({ size: 120, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      copy.copyBufferToBuffer(args, 0, out, 0, 120);
      device.queue.submit([copy.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const counts = [...new Uint32Array(out.getMappedRange())].filter((_, i) => i % 5 === 1);
      const error = await device.popErrorScope();
      if (error) errors.push(error.message);
      device.destroy();
      return { counts, errors };
    }, [read('../../kit/plain/frame.wgsl') + read('../../kit/plain/cull.wgsl'), read('../../kit/plain/cull_depth.wgsl')]);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.counts, [1, 1, 1, 0, 1, 0]);
  } finally { await browser.close(); }
});
