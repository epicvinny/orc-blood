import test from 'node:test';
import assert from 'node:assert/strict';
import { around, gltf, tree, up } from '../lib/capture.mjs';
import { fit } from '../lib/limbs.mjs';
import { moves } from '../lib/retarget.mjs';
import { readGlb } from '../lib/glb.mjs';

function person(size, out) {
  const nodes = [];
  function node(name, parent, x, y, z) {
    const i = nodes.push({ name, children: [], translation: [x*size, y*size, z*size] }) - 1;
    if (parent != null) nodes[parent].children.push(i);
    return i;
  }
  const hips = node('hips', node('root', null, 0, 0, 0), 0, 1, 0);
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1;
    const leg = node('thigh'+side, hips, sign*0.1, 0, 0);
    const knee = node('calf'+side, leg, 0, -0.45, 0.1);
    const heel = node('foot'+side, knee, 0, -0.45, -0.1);
    node('ball'+side, heel, 0, -0.1, 0.12);
    const arm = node('upperarm'+side, hips, sign*0.2, 0.42, 0);
    const elbow = node('lowerarm'+side, arm, sign*(out ? 0.3 : 0.18), out ? 0 : -0.24, 0);
    node('hand'+side, elbow, sign*0.24, 0, 0.18);
  }
  const rig = tree(nodes);
  return { ...rig, end: 1.01, sample(t) {
    const local = structuredClone(rig.rest);
    local[0].p = [0, 0, t*size];
    local[0].q = around(up, -t);
    local[7].q = around([1, 0, 0], t);
    return rig.world(local);
  } };
}

test('the path takes the turn and scaled travel, the pose keeps its heel, toe and hand', () => {
  const a = person(2, false), b = person(1, true);
  const m = fit(a, b);
  assert.equal(m.path.length, 62);
  assert.equal(m.times.length, 32);
  assert.equal(m.times.at(-1), a.end);
  assert.ok(Math.abs(m.path[60][2]+1) < 1e-6);
  assert.equal(m.path[60][1], 1);
  const sample = b.world(m.frames[0]);
  for (const j of [1, 4, 5, 8]) for (let k = 0; k < 3; k++) assert.ok(Math.abs(sample[j].p[k] - a.bind[j].p[k]/2) < 1e-6);
  const bytes = moves(b.nodes, [{ name: 'Step', ...m }]), glb = readGlb(bytes);
  assert.equal(glb.json.meshes, undefined);
  assert.equal(glb.json.accessors[2].componentType, 5122);
  assert.deepEqual(glb.json.animations[0].extras.path.at(-1), [0, 1.01, -1.01]);
  const p = gltf(glb).sample(0.5), original = b.world(m.frames[15]);
  for (const j of [4, 5, 7, 8]) for (let k = 0; k < 3; k++) assert.ok(Math.abs(p[j].p[k] - original[j].p[k]) < 0.0001);
  assert.notDeepEqual(p[8].q, sample[8].q);
});

test('explicit joint names and source seconds give a new take at 60 Hz', () => {
  const a = person(1, true), b = person(1, false);
  a.nodes[4].name = 'shoe';
  assert.throws(() => fit(a, b), /heelL/);
  const map = { heelL: 'shoe' };
  const m = fit(a, b, { map, start: 0.2, end: 0.8, fps: 60, rate: 2 });
  assert.equal(m.frames.length, 19);
  assert.equal(m.path.length, 19);
  assert.ok(Math.abs(m.path.at(-1)[2]+0.6) < 1e-6);
  assert.throws(() => fit(a, b, { map, rate: 0 }), /rate/);
  assert.throws(() => fit(a, b, { map, end: 2 }), /end/);
});
