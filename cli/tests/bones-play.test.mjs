import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exceptions, findings, inFew } from '../lib/bones-play.mjs';
import { Tracks } from '../lib/tracks.mjs';

const cast = { actor: 0, file: 'doll.glb', first: 1, last: 12, steps: 12, person: true, compared: 12,
  missing: ['neck'], strides: [], lowest: 0.62, low_step: 12, knee: 0.11, knee_step: 12 };
const fault = { step: 12, joint: 'hips', rule: 'run height', much: 0.62, least: 0.88, most: 1.08, unit: 'of standing', what: 'drop', over: 1.3, count: 3 };
const result = { count: 12, tracks: [{ ...cast, faults: [fault, { ...fault, much: 1.6, over: 1.5 }] }], crowds: 0, cuts: [] };
const row = { play: 'race', actor: 0, file: 'doll.glb', joint: 'hips', rule: 'run height', side: 'low', limit: 0.61, reason: 'Ducks under a branch' };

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

test('a whole check tells each kind of fault once, where it is worst, and what was not looked at once', () => {
  const play = (name, unchecked, ...faults) => ({ name: `plays/${name}.play`, unchecked, faults: faults.map(([joint, over]) => ({ file: 'doll.glb', joint, rule: 'slide', side: 'high', over })), problems: faults.map(([joint, over]) => ({ where: `plays/${name}.play`, what: `${joint} slides ${over}`, fix: 'Look.' })) });
  const at = (actor, steps) => `actor ${actor} doll.glb, steps 1 to ${steps} has no recording at ${steps - 1} steps`;
  const all = [play('race', [at(0, 9)], ['left heel', 9], ['right heel', 2]), play('hill', [at(3, 77)], ['right heel', 5], ['left heel', 1]), play('pond', ['actor 1 duck.glb, steps 2 to 4 has no recognised human skeleton'], ['hips', 1])];
  const r = inFew(all, 2);
  assert.deepEqual(r.problems.map((p) => [p.where, p.what]), [['plays/race.play', 'left heel slides 9. Also in hill'], ['plays/hill.play', 'right heel slides 5. Also in race'], ['the poses', 'one more kind of fault, less than these']]);
  assert.deepEqual(r.notes, ['doll.glb has no recording at some steps (in 2 plays)', 'duck.glb has no recognised human skeleton (in plays/pond.play)']);
  const many = inFew(['a', 'b', 'c', 'd', 'e', 'f'].map((n, i) => play(n, [], ['hips', 10 - i])));
  assert.deepEqual(many.problems.map((p) => p.what), ['hips slides 10. Also in 5 more plays']);
  assert.deepEqual(inFew([play('race', [])]), { problems: [], notes: [] });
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
