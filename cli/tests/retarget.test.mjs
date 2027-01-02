import test from 'node:test';
import assert from 'node:assert/strict';
import { around, gltf, rotate, tree, up } from '../lib/capture.mjs';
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

test('a root already turned at the first key is turned back: the pose looks ahead, the turn counts from zero', () => {
  const base = person(1, false);
  const turned = { ...base, sample(t) {
    const local = structuredClone(base.rest);
    local[0].p = [0, 0, t];
    local[0].q = around(up, 0.5 - t);
    return base.world(local);
  } };
  const b = person(1, false), m = fit(turned, b);
  assert.ok(Math.abs(m.path[0][2]) < 1e-9 && Math.abs(m.path.at(-1)[2] + 1.01) < 1e-6, 'the turn counts from zero');
  const expect = rotate(around(up, -0.5), [0, 0, 1.01]);
  assert.ok(Math.abs(m.path.at(-1)[0] + expect[0]) < 1e-3 && Math.abs(m.path.at(-1)[1] - expect[2]) < 1e-3, 'the path begins in the direction the take begins with');
  const sample = b.world(m.frames[0]);
  for (const j of [1, 4, 5, 8, 11]) for (let k = 0; k < 3; k++) assert.ok(Math.abs(sample[j].p[k] - base.bind[j].p[k]) < 1e-6, `joint ${j} axis ${k} looks ahead`);
});

test('collar, twist, back and finger joints follow by name on both rigs', () => {
  function richer(size, target) {
    const rig = person(size, false), nodes = rig.nodes;
    const hips = nodes.findIndex((n) => n.name === 'hips'), elbow = nodes.findIndex((n) => n.name === 'lowerarmL');
    const hand = nodes.findIndex((n) => n.name === 'handL'), thigh = nodes.findIndex((n) => n.name === 'thighL');
    const add = (n, parent, y) => { const i = nodes.push({ name: n, children: [], translation: [0.02, y, 0] }) - 1; nodes[parent].children.push(i); return i; };
    const ids = { back2: add(target.back2, hips, 0.1), collar: add(target.collar, hips, 0.1), twist: add(target.twist, elbow, -0.05),
      thightwist: add(target.thightwist, thigh, -0.2), thumb1: add(target.thumb1, hand, -0.02) };
    ids.thumb2 = add(target.thumb2, ids.thumb1, -0.02);
    const out = tree(nodes);
    return { ...out, end: 1.01, sample(t) {
      const local = structuredClone(out.rest);
      local[0].p = [0, 0, t*size];
      local[ids.collar].q = around(up, 0.4*t);
      local[ids.thumb2].q = around([1, 0, 0], 0.7*t);
      local[ids.twist].q = around(up, -0.3*t);
      local[ids.thightwist].q = around([1, 0, 0], 0.5*t);
      return out.world(local);
    }, ids };
  }
  const a = richer(1, { back2: 'spine_04', collar: 'clavicle_l', twist: 'lowerarm_twist_01_l', thightwist: 'thigh_twist_01_l', thumb1: 'thumb_01_l', thumb2: 'thumb_02_l' });
  const b = richer(1, { back2: 'back.2', collar: 'arm.L.collar', twist: 'arm.L.twist', thightwist: 'leg.L.twist', thumb1: 'hand.L.thumb.1', thumb2: 'hand.L.thumb.2' });
  const m = fit(a, b);
  for (const k of ['back2', 'collar', 'twist', 'thightwist', 'thumb1', 'thumb2']) assert.ok(m.joints.includes(b.ids[k]), k + ' is mapped');
  const moved = b.world(m.frames[15]), home = b.bind;
  assert.ok(moved[b.ids.collar].q[1] > 0.08 && Math.abs(moved[b.ids.thumb2].q[0]) > 0.15, 'collar and finger turn with the source');
  assert.ok(Math.abs(moved[b.ids.twist].q[1]) > 0.05 && Math.abs(moved[b.ids.thightwist].q[0]) > 0.05, 'a twist joint turns with the source bone it sits on');
  // A rig without those joints still retargets on the old roles alone.
  const plain = person(1, false);
  assert.equal(fit(a, plain).joints.length, 15);
});

test('with arms of another length the elbows keep their bend when the plan says so', () => {
  const a = person(1, false), b = person(1, false);
  for (const i of [6, 7, 12, 13]) b.nodes[i].translation = b.nodes[i].translation.map((n) => n*0.9);
  const short = { ...tree(b.nodes), end: 1 };
  const bend = (rig, pose) => {
    const [p, q, r] = [6, 7, 8].map((j) => pose[j].p);
    const [u, v] = [q.map((n, k) => n - p[k]), r.map((n, k) => n - q[k])];
    return Math.acos((u[0]*v[0] + u[1]*v[1] + u[2]*v[2])/Math.hypot(...u)/Math.hypot(...v));
  };
  const was = bend(a, a.sample(0));
  assert.ok(Math.abs(bend(short, short.world(fit(a, short, { arms: 'bends' }).frames[0])) - was) < 1e-4);
  assert.ok(Math.abs(bend(short, short.world(fit(a, short).frames[0])) - was) > 0.05);
  assert.throws(() => fit(a, b, { arms: 'loose' }), /arms is/);
});
