import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { launch } from '../lib/browser.mjs';

test('a still picture and twelve steps on the way to it leave the same whitecaps', async () => {
  const code = fs.readFileSync(new URL('../../kit/plain/water_white.wgsl', import.meta.url), 'utf8');
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(import.meta.url);
    const counts = await page.evaluate(async (code) => {
      const adapter = await navigator.gpu.requestAdapter();
      const device = await adapter.requestDevice();
      try {
        device.pushErrorScope('validation');
        const module = device.createShaderModule({ code });
        const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
        if (errors.length) throw Error(errors.map((m) => m.message).join('\n'));
        const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'cs' } });
        const size = [32, 32, 2], bytes = 32 * 32 * 2 * 8;
        const readback = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const maps = Array.from({ length: 4 }, () => device.createTexture({
          size, format: 'rgba16float', usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
        }));
        const layers = maps.map((map) => [0, 1].map((baseArrayLayer) => map.createView({ dimension: '2d', baseArrayLayer, arrayLayerCount: 1 })));
        // One travelling crest on each grid. The charts stay put, so the two offsets into the previous grid are zero.
        const data = new Float32Array(20 + 48 * 8);
        data.set([0, 0, 4, 16, -13, 17, 0, 0, -3, 9, 0, 0, 0.325, 0.17, 0.25, 1, 1.46, 0.17, 0.25, 1]);
        for (const i of [0, 24]) data.set([0.115, 0.078, 0.93, 0.31, 0.48, 0.12, 0.03, 0], 20 + 8 * i);
        const numbers = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM });
        function step(from, to, tick, steps) {
          data.set([tick, steps]);
          device.queue.writeBuffer(numbers, 0, data);
          const entries = [{ binding: 0, resource: { buffer: numbers } }];
          for (const resource of [...layers[from], ...layers[to]]) entries.push({ binding: entries.length, resource });
          const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }));
          pass.dispatchWorkgroups(4, 4, 2);
          pass.end();
          device.queue.submit([encoder.finish()]);
        }
        async function read(which) {
          const encoder = device.createCommandEncoder();
          encoder.copyTextureToBuffer({ texture: maps[which] }, { buffer: readback, bytesPerRow: 256, rowsPerImage: 32 }, size);
          device.queue.submit([encoder.finish()]);
          await readback.mapAsync(GPUMapMode.READ);
          const copy = new Uint16Array(readback.getMappedRange().slice(0));
          readback.unmap();
          return copy;
        }
        step(0, 1, 240, -1);
        const alone = await read(1);
        step(0, 2, 228, -1);
        const early = await read(2);
        for (let i = 0; i < 12; i++) step(2 + i % 2, 3 - i % 2, 229 + i, 1);
        const run = await read(2);
        step(2, 3, 240, 0);
        const same = await read(3);
        const problem = await device.popErrorScope();
        if (problem) throw Error(problem.message);
        const changed = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0);
        return { ages: new Set(alone).size, moved: changed(early, alone), run: changed(run, alone), same: changed(same, run) };
      } finally { device.destroy(); }
    }, code);
    assert.ok(counts.ages > 3 && counts.moved > 0);
    assert.equal(counts.run, 0);
    assert.equal(counts.same, 0);
  } finally { await browser.close(); }
});
