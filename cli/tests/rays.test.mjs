import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { launch } from '../lib/browser.mjs';

const shader = (name) => fs.readFileSync(new URL('../../kit/plain/' + name + '.wgsl', import.meta.url), 'utf8');

test('the card finds the nearest triangle on either side before and after a refit', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(import.meta.url);
    const hits = await page.evaluate(async ([build, walk]) => {
      const adapter = await navigator.gpu.requestAdapter();
      const d = await adapter.requestDevice();
      d.pushErrorScope('validation');
      const buffer = (size, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST) => d.createBuffer({ size, usage });
      const pipeline = async (code, entryPoint) => {
        const module = d.createShaderModule({ code });
        const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
        if (errors.length) throw Error(errors.map((m) => m.lineNum + ' ' + m.message).join('\n'));
        return d.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } });
      };
      const refit = await pipeline(build, 'refit');
      const find = await pipeline(walk + `
        @group(0) @binding(2) var<storage, read_write> answers: array<vec4f>;
        @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) thread: vec3u) {
          let ray = thread.x;
          let dir = select(1.0, -1.0, ray % 2u != 0u);
          let r = ray_hit(vec3f(f32(ray / 2u) * 0.125 - 1.0, 0.25, 5.0 - 5.0 * dir), vec3f(0,0,dir), 0.01, 9.0);
          answers[ray] = vec4f(r.t, select(-1.0, f32(r.id), r.found), r.uv);
        }`, 'probe');
      const group = (p, ...buffers) => d.createBindGroup({ layout: p.getBindGroupLayout(0),
        entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
      const boxes = buffer(9 * 32), faces = buffer(19 * 48), out = buffer(120 * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
      const rows = [7, 3, 1, 0].map((start) => {
        const row = buffer(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        d.queue.writeBuffer(row, 0, new Uint32Array([start]));
        return group(refit, boxes, faces, row);
      });
      const frames = [];
      for (const step of [0, 1]) {
        const data = new Float32Array(19 * 12);
        for (let i = 0; i < 19; i++) {
          const x = i / 4 + step, z = 1 + (i * 5) % 7;
          data.set([x, 0, z, 0, x + 1, 0, z, 0, x, i === 12 ? 0 : 1, z, 0], i * 12);
          new Uint32Array(data.buffer)[i * 12 + 3] = 100 + i;
        }
        d.queue.writeBuffer(faces, 0, data);
        const encoder = d.createCommandEncoder(), pass = encoder.beginComputePass();
        pass.setPipeline(refit);
        for (const row of rows) { pass.setBindGroup(0, row); pass.dispatchWorkgroups(1); }
        pass.setPipeline(find);
        pass.setBindGroup(0, group(find, boxes, faces, out));
        pass.dispatchWorkgroups(120);
        pass.end();
        const read = buffer(out.size, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        encoder.copyBufferToBuffer(out, 0, read, 0, out.size);
        d.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        frames.push([...new Float32Array(read.getMappedRange())]);
        read.unmap();
      }
      const error = await d.popErrorScope();
      if (error) throw Error(error.message);
      d.destroy();
      return frames;
    }, [shader('rays_refit'), shader('rays')]);
    // Independent brute force at a fixed y. The cross section of each triangle is 3/4 wide.
    for (const [step, frame] of hits.entries()) for (let j = 0; j < 120; j++) {
      let answer = [9, -1, 0, 0];
      for (let i = 0; i < 19; i++) {
        const u = Math.floor(j / 2) / 8 - 1 - i / 4 - step, z = 1 + (i * 5) % 7, t = j % 2 ? 10 - z : z;
        if (i !== 12 && u >= 0 && u <= 0.75 && t < answer[0]) answer = [t, i + 100, u, 0.25];
      }
      assert.deepEqual(frame.slice(4 * j, 4 * j + 4).map((x) => x || 0), answer, `step ${step}, ray ${j}`);
    }
  } finally { await browser.close(); }
});
