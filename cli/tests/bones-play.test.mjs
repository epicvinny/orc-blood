import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exceptions, findings, line } from '../lib/bones-play.mjs';
import { checkBones } from '../lib/bones-check.mjs';
import { Tracks } from '../lib/tracks.mjs';

const cast = { actor: 0, file: 'doll.glb', first: 1, last: 12, steps: 12, person: true, compared: 12,
  missing: ['neck'], strides: [], lowest: 0.62, low_step: 12, knee: 0.11, knee_step: 12 };
const fault = { step: 12, joint: 'hips', rule: 'run height', much: 0.62, least: 0.88, most: 1.08, unit: 'of standing', what: 'drop', over: 1.3, count: 3 };
const result = { count: 12, tracks: [{ ...cast, faults: [fault, { ...fault, much: 1.6, over: 1.5 }] }], crowds: 0, cuts: [] };
const row = { play: 'race', actor: 0, file: 'doll.glb', joint: 'hips', rule: 'run height', side: 'low', limit: 0.61, reason: 'Ducks under a branch' };

test('the footprint at the peak is separate from all the bad steps across the track', () => {
  const text = line({ ...fault, step: 121, second: 121 / 60, joint: 'foot', what: 'slides from contact', rule: 'slide',
    unit: 'm', much: 0.14, planted: 115, file: 'doll.glb', actor: 0, count: 27, score: 0.6 });
  assert.match(text, /contact at step 115 \(0.100 s earlier\)/);
  assert.match(text, /27 across the track/);
});

test('check shows at most ten new faults and keeps only on request, separately for each play', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'plays/bones-kept.json');
  const play = (name, n) => {
    const r = findings(name, result, new Map());
    r.faults = Array.from({ length: n }, (_, i) => ({ ...r.faults[0], joint: 'joint' + i, over: 11 - i, score: i / 60 }));
    return [`plays/${name}.play`, r];
  };
  const run = (a, b, keep = false) => checkBones(dir, [play('up', a), play('down', b)], keep);
  const first = run(11, 3);
  assert.equal(first.problems.length, 1);
  assert.equal(first.lines.length, 10);
  assert.equal(first.bones.top[0].joint, 'joint10');
  assert.match(first.lines[0], /up step 12 joint10 run height 0\.52 of standing too high  orc see up --around --actor 0 --at 12 --studio --bones/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, first.bones.report))).faults.length, 14);
  assert.equal(fs.existsSync(file), false);
  assert.equal(run(11, 3, true).problems.length, 0);
  assert.equal(run(11, 3).problems.length, 0);
  assert.deepEqual(run(11, 3).lines, []);
  assert.equal(run(1, 2).problems.length, 0);
  assert.equal(run(1, 4).bones.changed, 1);
  assert.match(run(1, 4).lines[0], /down step 12 joint3/);
  assert.equal(JSON.parse(fs.readFileSync(file))['plays/up.play'].length, 11);
  fs.writeFileSync(file, '{"plays/down.play":5}');
  assert.equal(run(0, 1).bones.changed, 1);
  assert.equal(run(0, 1, true).bones.accepted, true);
  assert.equal(run(0, 1).bones.changed, 0);
  fs.writeFileSync(file, '{"plays/down.play":-1}');
  assert.throws(() => run(1, 1), /bad stretch/);
});

test('a new stretch or a deeper fault survives a higher peak elsewhere in the same track', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stretches-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const at = (step, much) => ({ step, much, least: 0.88, most: 1.08, over: 2 - much / 0.88, score: 1 - much, planted: 0 });
  const peaks = [at(6, 0.3), at(7, 0.4), at(10, 0.6)];
  const run = (readings, change = {}, accept = false) => {
    const r = findings('plays/up.play', result, new Map());
    r.faults = [{ ...r.faults[1], ...readings[0], readings, ...change }];
    return checkBones(dir, [['plays/up.play', r]], accept);
  };
  run(peaks, {}, true);
  const file = path.join(dir, 'plays/bones-kept.json');
  const rows = JSON.parse(fs.readFileSync(file));
  assert.deepEqual(rows['plays/up.play'].map((a) => [a.from, a.to]), [[6, 7], [10, 10]]);
  assert.equal(run([at(7, 0.55)]).bones.changed, 0);
  for (const v of [at(8, 0.8), at(10, 0.5), at(15, 0.7)]) {
    const check = run([peaks[0], v]);
    assert.equal(check.problems.length, 1);
    assert.equal(check.bones.top[0].step, v.step);
    assert.ok(check.lines[0].includes(`--at ${v.step} `));
  }
  for (const change of [{ joint: 'head' }, { rule: 'balance' }, { actor: 1 }, { file: 'other' }, { side: 'high' }]) {
    assert.equal(run(peaks, change).bones.changed, 1);
  }
  rows['plays/up.play'][0].to = 1;
  fs.writeFileSync(file, JSON.stringify(rows));
  assert.throws(() => run(peaks), /bad stretch/);
});

test('a kept exception has an actor, direction, bound and reason', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poses-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.mkdirSync(path.join(dir, 'plays'));
  const withRows = (...rows) => {
    fs.writeFileSync(path.join(dir, 'plays/bones.json'), JSON.stringify(rows));
    return exceptions(dir);
  };
  const check = (table) => findings('plays/race.play', result, table);
  const first = check(exceptions(dir));
  assert.deepEqual(first.faults.map((f) => f.side), ['high', 'low']);
  assert.equal(first.faults[0].second, 0.2);
  assert.match(first.unchecked[0], /neck/);
  const accepted = check(withRows(row));
  assert.equal(accepted.problems.length, 1);
  assert.equal(accepted.allowed[0].reason, row.reason);
  for (const change of [{ limit: 0.63 }, { actor: 1 }, { file: 'other' }, { play: 'hill' }, { rule: 'walk height' }]) {
    assert.equal(check(withRows({ ...row, ...change })).problems.length, 2);
  }
  for (const change of [{ reason: '  ' }, { file: '*' }, { side: 'either' }, { limit: null }]) assert.throws(() => withRows({ ...row, ...change }));
  assert.throws(() => withRows(row, row));
});

test('track all actors and both sides of a cut without inventing a speed across it', () => {
  const t = new Tracks();
  const a = { file: 'doll', index: 0, place: [0, 0, 0], world: Array(12).fill(0), tall: 2, size: 1, joints: [], held: [] };
  const record = (step, ...actors) => t.record({ actors, crowds: 0 }, step);
  record(1, a, { ...a, index: 1 });
  record(2, a);
  record(3, { ...a, place: [20, 0, 0] }, { ...a, index: 1 });
  assert.equal(t.count, 5);
  assert.deepEqual(t.cuts, [{ step: 3, actor: 0 }]);
  assert.deepEqual(t.rows.map((x) => x.rows.length), [2, 1, 1, 1]);
});
