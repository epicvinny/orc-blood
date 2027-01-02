import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { launch } from '../lib/browser.mjs';

// Run the shader's own maths, including its rounding, without a camera
// or a particular background hiding the faintest drops.
function part(file, name) {
  const source = fs.readFileSync(new URL(`../../kit/plain/${file}.wgsl`, import.meta.url), 'utf8');
  const start = source.indexOf(`fn ${name}(`);
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

async function samples(code, count) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(import.meta.url);
    return await page.evaluate(async ([code, count]) => {
      const adapter = await navigator.gpu.requestAdapter();
      const device = await adapter.requestDevice();
      try {
        const module = device.createShaderModule({ code });
        const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'cs' } });
        const size = count * 16;
        const output = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
        const copy = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: output } }] }));
        pass.dispatchWorkgroups(count);
        pass.end();
        encoder.copyBufferToBuffer(output, 0, copy, 0, size);
        device.queue.submit([encoder.finish()]);
        await copy.mapAsync(GPUMapMode.READ);
        return Array.from(new Float32Array(copy.getMappedRange()));
      } finally { device.destroy(); }
    }, [code, count]);
  } finally { await browser.close(); }
}

test('mist keeps the cool sky tint and fades with the daylight', async () => {
  const values = await samples(`
    ${part('splash_drops', 'mist_light')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let sky = vec3f(1.0, 0.56, 0.24) * f32(id.x);
      out[id.x] = vec4f(mist_light(sky, vec3f(0.78, 0.52, 0.39)), 1.0);
    }`, 2);
  assert.deepEqual(values.slice(0, 3), [0, 0, 0]);
  const [r, g, b] = values.slice(4);
  assert.ok(r <= g && g < b && r > 0.75 * b);
});

test('a drop keeps its share of light across a pixel and along its flight', async () => {
  const values = await samples(`
    ${part('splash_drops', 'drop_trace')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let r = 0.001 + 0.001 * f32(id.x % 3u);
      let pace = select(3.0, 8.0, id.x >= 3u);
      out[id.x] = vec4f(drop_trace(r, 0.012, pace), r);
    }`, 6);
  for (let i = 0; i < values.length; i += 4) {
    const [width, length, cover, radius] = values.slice(i, i + 4);
    assert.ok(width >= 0.006 && cover > 0 && cover < 0.04);
    assert.ok(Math.abs(2 * (length - radius) - (i < 12 ? 3 : 8) / 60) < 1e-6);
    assert.ok(Math.abs(width * length * cover - radius * radius) < 1e-10);
  }
});
