import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeStride, posture } from '../lib/posture.mjs';
import { measures, movingRows, origin } from '../lib/posture-play.mjs';

const plan = {
  place: 'runner', hips: 'belt', neck: 'collar',
  left: ['a', 'b', 'c', 'd'], right: ['e', 'f', 'g', 'h'],
  standing: 1, heel: 0.09, sole: 0.02, ranges: [['run', 1, 12]],
};

test('only disjoint whole ranges with a named joint at each end of each bone', () => {
  assert.equal(measures(plan), plan);
  for (const patch of [{ heel: -1 }, { standing: 0 }, { left: plan.right }, { ranges: [] },
    { ranges: [['walk', 1, 5], ['stop', 5, 8]] }, { ranges: [['run', 0, 1]] }, { ranges: [['run', 3, 3.1]] }]) {
    assert.throws(() => measures({ ...plan, ...patch }));
  }
});

test('read the last write, reject truncated commands and undo a rotated bind', () => {
  const write = [3, 15, 501, 0, 48, ...Array(12).fill(0)];
  const bytes = Buffer.from(new Uint32Array([...write, ...write.slice(0, -1), 17]).buffer);
  assert.equal(movingRows(bytes, 1).getUint32(44, true), 17);
  assert.throws(() => movingRows(bytes, 2));
  assert.throws(() => movingRows(bytes.subarray(0, bytes.length - 1), 1));
  assert.deepEqual(origin([0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 6, -4, -8, 1]), [2, 3, 4]);
  assert.throws(() => origin(Array(16).fill(0)));
});

test('a heel can carry a raised ball and a straight leg bends by zero', () => {
  const leg = [[0, 1, 0], [0, 0.5, 0], [0, 0.09, 0], [0, 0.05, 0.12]];
  const p = posture(1, { hips: [0, 1, 0], neck: [0, 2, 1], left: leg, right: leg }, 0, plan);
  assert.equal(p.lean, 45);
  const pose = { hips: [0, 1, 0], neck: [0, 2, 1], left: leg, right: leg };
  assert.equal(posture(1, pose, 0, plan, [0, 0, -1]).forward, -45);
  assert.equal(posture(1, pose, 0, plan, [1, 0, 0]).forward, 0);
  assert.equal(p.legs[0].angle, 0);
  assert.equal(p.legs[0].down, true);
});

function cycle() {
  return Array.from({ length: 24 }, (_, i) => ({
    step: i + 1, height: 0.96 + 0.04 * Math.sin(i * Math.PI / 6), lean: 11, forward: 11,
    legs: [0, 1].map((side) => ({ height: 0.44, angle: 40, down: (i + 6 * side + 10) % 12 < 4, ball: [0, 0.02, 0] })),
  }));
}

test('judge every step, count flight and check the middle of each complete support', () => {
  const a = cycle(), read = () => judgeStride(a, 1, 'run');
  assert.deepEqual(read().faults, []);
  assert.equal(read().flight, 1 / 3);
  assert.deepEqual(read().knees.map((p) => p.step), [5, 11, 17]);
  const next = { ...a[0], step: 25 };
  assert.deepEqual(judgeStride(a, 1, 'run', undefined, next).knees.map((p) => p.step), [5, 11, 17, 23]);
  a[4].legs[0].angle = 51;
  a[4].legs[0].ball[0] = 0.011;
  a[7].height = 0.8;
  a[8].forward = -11;
  a[8].legs[1].height = 0.37;
  for (const key of ['knee at mid-stance', 'foot travel', 'height / standing', 'change in height', 'lean', 'lower knee', 'vertical travel']) {
    assert.ok(read().faults.some((v) => v.what.startsWith(key)), key);
  }
  assert.throws(() => judgeStride([a[0], a[2]], 1, 'run'));
});

test('a missed support is not a pass, and a plant continues across a change', () => {
  const a = cycle();
  assert.ok(judgeStride(a.slice(0, 3), 1, 'walk').faults.length);
  a[3].legs[0].ball[2] = 0.02;
  a[3].legs[0].angle = 76;
  a[3].height = 0.85;
  for (const kind of ['turn', 'start', 'stop']) {
    const { faults } = judgeStride([a[3]], 1, kind, a[2]);
    assert.equal(faults.length, 4);
  }
});

test('the shoulder line and both upper arms oppose the legs, even with an offset', () => {
  const arms = [['i', 'j'], ['k', 'l']];
  assert.equal(measures({ ...plan, arms }).arms, arms);
  for (const bad of [[['a', 'j'], arms[1]], [arms[0]], [arms[0], []]]) {
    assert.throws(() => measures({ ...plan, arms: bad }));
  }
  const a = cycle();
  for (const [i, row] of a.entries()) {
    const f = Math.cos(i * Math.PI / 6);
    const side = (x, z) => [[x, 1, z], [x, 0.55, 2*z], [x, 0.09, 0], [x, 0.05, 0.1]];
    const arm = (x, z) => [[x, 1.5, z], [x, 1.2, 2*z + 0.1]];
    const pose = { hips: [0, 1, 0], neck: [0, 2, 0.2], left: side(-0.1, f/20), right: side(0.1, -f/20),
      arms: [arm(-0.2, -f/15), arm(0.2, f/15)] };
    row.swing = posture(row.step, pose, 0, plan, [0, 0, 1]).swing;
  }
  const read = () => judgeStride(a, 1, 'run');
  assert.deepEqual(read().faults, []);
  assert.ok(read().swing.every((s) => s.value < -0.98));
  for (const row of a) {
    row.swing[0][1] *= -1;
    row.swing[1][1] = 0;
  }
  assert.deepEqual(read().faults.map((f) => f.what), [
    'correlation of shoulders and hips', 'correlation of left arm and leg',
  ]);
});
