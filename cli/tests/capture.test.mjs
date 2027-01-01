import test from 'node:test';
import assert from 'node:assert/strict';
import { bvh, capture, gltf, tree } from '../lib/capture.mjs';

const source = `HIERARCHY
ROOT Basin {
 OFFSET 0 1 0
 CHANNELS 6 Xposition Yposition Zposition Yrotation Xrotation Zrotation
 JOINT Wrist {
  OFFSET 1 0 0
  CHANNELS 3 Yrotation Xrotation Zrotation
  End Site { OFFSET 1 0 0 }
 }
}
MOTION
Frames: 2
Frame Time: 0.5
0 0 0 0 0 0 0 0 0
1 0 3 90 0 0 0 0 0`;

test('BVH moves a child with its parent, between frames as well', () => {
  const s = bvh(source);
  assert.equal(s.end, 0.5);
  assert.deepEqual(s.sample(0)[1].p, [1, 1, 0]);
  assert.ok(Math.abs(s.sample(0.25)[1].p[0] - 0.5 - Math.SQRT1_2) < 1e-7);
  assert.ok(Math.abs(s.sample(s.end)[1].p[2] - 2) < 1e-7);
  assert.throws(() => bvh(source.slice(0, -2)).sample(0.5), /frame 2/);
  assert.throws(() => bvh(source.replace('Frames: 2', 'Frames: 1')), /frame count/);
});

test('glTF follows the hierarchy even when a child comes first, and can hold a key', () => {
  const bin = Buffer.from(new Float32Array([0, 1, 0, 0, 0, 0, 2, 0]).buffer);
  const json = { asset: { version: '2.0' }, buffers: [{ uri: 'steps.bin', byteLength: bin.length }],
    nodes: [{ translation: [1, 0, 0] }, { children: [0] }],
    bufferViews: [{ buffer: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: 24 }],
    accessors: ['SCALAR', 'VEC3'].map((type, bufferView) => ({ type, bufferView, componentType: 5126, count: 2 })),
    animations: [{ name: 'Hop', channels: [{ target: { node: 1, path: 'translation' }, sampler: 0 }],
      samplers: [{ input: 0, output: 1 }] }] };
  const read = () => capture(Buffer.from(JSON.stringify(json)), 'Hop', (file) => { assert.equal(file, 'steps.bin'); return bin; });
  assert.deepEqual(read().sample(0.5)[0].p, [1, 1, 0]);
  json.animations[0].samplers[0].interpolation = 'STEP';
  assert.deepEqual(gltf({ json, bin }).sample(0.5)[0].p, [1, 0, 0]);
  assert.deepEqual(read().sample(1)[0].p, [1, 2, 0]);
  json.buffers[0].uri = '../steps.bin';
  assert.throws(read, /beside/);
  assert.throws(() => tree([{ children: [1] }, { children: [0] }]), /ancestor/);
});
