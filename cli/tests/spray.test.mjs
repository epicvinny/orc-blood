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

test('river waves cross each change of drift without a jump or a lull', async () => {
  const v = await samples(`
    ${part('river', 'wave_weights')}
    ${part('river', 'wave_age')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let beat = f32(id.x) / 16.0;
      out[id.x] = vec4f(wave_weights(beat), wave_age(beat + 2048.0));
    }`, 33);
  for (let i = 0; i < v.length; i += 4) {
    const [a, b, x, y] = v.slice(i, i + 4);
    assert.ok(Math.abs(a * a + b * b - 1) < 0.00001);
    assert.ok(Math.max(Math.abs(x), Math.abs(y)) <= 0.25);
    // A speed can change across the cut on either side of the line.
    if (Math.abs(x) >= 0.1875) assert.equal(a, 0);
    if (Math.abs(y) >= 0.1875) assert.equal(b, 0);
    if (i && a > 0) assert.equal(x - v[i - 2], 1 / 32);
    if (i && b > 0) assert.equal(y - v[i - 1], 1 / 32);
  }
});

test('shallow runs raise short crests that fade within a pixel', async () => {
  const v = await samples(`
    ${part('river', 'wave_steepness')}
    ${part('river', 'wave_share')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let width = 0.02 * f32(id.x);
      out[id.x] = vec4f(wave_steepness(0.1, 2.0, 0.0, 0.0),
        wave_steepness(2.5, 0.2, 0.3, 0.1), wave_steepness(3.0, 0.0, 1.0, 0.2), wave_share(width, 0.08));
    }`, 4);
  assert.ok(v[0] > 0.04 && v[0] < 0.06 && v[1] > 0.25 && v[1] < 0.35);
  assert.equal(v[2], 0);
  assert.ok(v[3] === 1 && v[3] > v[7] && v[7] > v[11] && v[11] > v[15] && v[15] === 0);
});

test('a crest sees over the bank only on its upward face', async () => {
  const v = await samples(`
    ${part('river', 'sky_gap')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs() {
      out[0] = vec4f(sky_gap(-0.18, 0.3, 0.0), sky_gap(0.36, 0.3, 0.0),
        sky_gap(0.18, 0.3, 0.2), sky_gap(0.12, 0.02, 0.0));
      out[1] = vec4f(sky_gap(0.06, 0.3, 0.0), sky_gap(0.12, 0.3, 0.0),
        sky_gap(0.18, 0.3, 0.0), sky_gap(0.24, 0.3, 0.0));
    }`, 2);
  assert.equal(v[0] + v[3], 0);
  assert.equal(v[1], 1);
  assert.ok(v[2] > 0 && v[2] < 1);
  // Every small crest finds its own tone between the bank and the sky.
  assert.ok(v[4] > 0.05 && v[5] > v[4] + 0.1 && v[6] > v[5] + 0.1 && v[7] > v[6] + 0.1 && v[7] < 1);
});

test('clear gaps stay clear even when a current carries air out of a fall', async () => {
  const v = await samples(`
    ${part('river', 'air_below')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs() {
      out[0] = vec4f(air_below(1.5, 0.0, 1.0), air_below(0.0, 1.0, 1.0),
        air_below(0.7, 0.4, 0.2), air_below(0.7, 0.4, 0.8));
    }`, 1);
  assert.equal(v[0] + v[1], 0);
  assert.ok(v[2] > 0 && v[2] < v[3] && v[3] < 1);
});

test('rain fills flat hollows from the bottom with a damp rim', async () => {
  const v = await samples(`
    ${part('layers', 'pooled')}
    ${part('layers', 'rain_ring')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let h = array(0.0, 0.1, 0.34, 0.34, 0.56, 0.70);
      let rain = select(select(1.0, 0.4, id.x == 2u), 0.0, id.x == 0u);
      let up = select(1.0, 0.72, id.x == 1u);
      out[id.x] = vec4f(pooled(h[id.x], up, rain), rain_ring(vec2f(0.0, 0.2), 0.1, rain));
    }`, 6);
  assert.equal(v[0] + v[1] + v[4] + v[8] + v[16] + v[20] + v[21], 0);
  assert.equal(v[12], 1);
  assert.ok(v[17] > 0 && v[17] < 1);
  // Neighbouring cells must agree at their shared edge.
  for (let i = 2; i < v.length; i += 4) assert.ok(v[i] === 0 && v[i + 1] === 0);
});

test('only a fresh whitecap in a gale lifts a long, low veil', async () => {
  const v = await samples(`
    ${part('splash_weather', 'spindrift')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let wind = select(20.0, 11.0, id.x == 0u);
      let white = select(0.7, 0.0, id.x == 1u);
      let age = select(0.5, 1.0, id.x == 3u);
      out[id.x] = vec4f(spindrift(wind, white, age, 0.5, 0.5), 1.0);
    }`, 4);
  assert.ok(v[2] === 0 && v[6] === 0 && v[14] === 0);
  assert.ok(v[8] > 4 * v[9] && v[9] > 0 && v[10] > 0);
});

test('a rain rim lasts thirty milliseconds before the narrow jet', async () => {
  const v = await samples(`
    ${part('splash_rain', 'rain_tip')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      let age = array(0.015, 0.015, 0.030, 0.060, 0.090, 0.015)[id.x];
      let seed = vec3f(f32(id.x % 2u));
      out[id.x] = rain_tip(age, seed, select(0.0001, 0.020, id.x == 5u));
    }`, 6);
  assert.ok(Math.abs(v[1] - 0.003) < 1e-6 && Math.abs(v[5] - 0.008) < 1e-6);
  assert.ok(v[2] < 0 && v[6] > 0 && v[3] < v[7]);
  assert.ok(v[11] < 1e-6 && v[19] < 1e-6);
  assert.ok(v[12] < v[0] && v[13] > v[5] && v[15] > 0);
  assert.ok(v[23] > 0 && v[23] < v[7]);
});

test('mist keeps the cool sky tint and fades with the daylight', async () => {
  const values = await samples(`
    ${part('splash_drops', 'mist_light')}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn cs(@builtin(global_invocation_id) id: vec3u) {
      // The bank can stand in shade while the veil still sees the sky.
      let day = f32(min(id.x, 1u));
      let sky = vec3f(1.0, 0.56, 0.24) * select(day, 0.0, id.x == 2u);
      out[id.x] = vec4f(mist_light(sky, vec3f(0.78, 0.52, 0.39) * day), 1.0);
    }`, 3);
  assert.deepEqual(values.slice(0, 3), [0, 0, 0]);
  const [r, g, b] = values.slice(4);
  assert.ok(r <= g && g < b && r > 0.75 * b);
  assert.ok(values[8] > 0 && values[8] < 0.5 * r);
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
