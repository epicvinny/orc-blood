// Who is led by his recordings: what had him when, how far he was from the walker, and why a foot was let go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apartAt, feetAt, ledAt, ledIn, ledInWords, ledShort, legsOfLed, rowsOfLed } from '../lib/leading.mjs';
import { readMaking } from '../studio/making.js';

const lead = (clip, second, more = {}) => ({ clip, second, length: 2, rate: 1, share: 1, steps: 1, since: 0, seconds: 0.5, group: 3, ...more });
const foot = (stands, more = {}) => ({ stands, holds: +stands, off: 0.01, turn: 0, by: 0, why: 'lifted', ...more });
const step = (leads, taken, [left, right], far = 0.1) => ({ feet: [0, 0, 0], lead: { walker: [far, 5, 0], low: 0, tip: 0, price: 0.25, taken, leads, feet: [left, right] } });
const steps = [
  step([lead('Stand', 1)], 1, [foot(true), foot(true)]),
  step([lead('Stand', 1.02, { share: 0.6 }), lead('Start', 0.2, { share: 0.4 })], 2, [foot(true), foot(true)]),
  step([lead('Start', 0.22, { rate: 1.1 })], 2, [foot(false, { why: 'far', by: 0.36 }), foot(true)], 0.42),
  step([lead('Start', 0.24, { rate: 0.9 })], 2, [foot(false, { why: 'far', by: 0.36 }), foot(false)]),
  null,
  step([lead('Start', 0.9)], 3, [foot(true), foot(false)]),
];

test('what led him, each once, with how fast it went, how far he was from the walker, and his feet', () => {
  const led = ledIn(steps, 100);
  assert.equal(led.steps, 5);
  assert.deepEqual(led.taken.map((t) => [t.step, t.clip, t.second, t.was?.clip, t.has, t.until]), [[100, 'Stand', 1, undefined, 100, 100], [101, 'Start', 0.2, 'Stand', 102, 103], [105, 'Start', 0.9, undefined, 105, 105]]);
  assert.deepEqual([led.taken[0].rate, led.taken[1].rate], [null, [0.9, 1.1]]);
  assert.deepEqual([led.apart.most, led.apart.step], [0.42, 102]);
  assert.deepEqual(led.feet.left, [{ from: 100, to: 101, why: 'far', by: 0.36, without: 3 }, { from: 105, to: null }]);
  assert.deepEqual(led.feet.right, [{ from: 100, to: 102, why: 'lifted', by: 0 }]);
  assert.equal(ledIn([null, { feet: [0, 0, 0] }]), null);
});

test('the sentences name the recording, and the foot that was let go too early with its reason', () => {
  const words = ledInWords(ledIn(steps, 100)).join('\n');
  assert.match(words, /lead him in 5 steps, 3 one after another\. His body is 16 cm from the walker on average, 42 at most \(step 102\)/);
  assert.match(words, /step {2}101 {2}Start at 0\.20 s after Stand at 1\.00 s, has all of him from 102 on, 0\.90 to 1\.10 times as fast as recorded/);
  assert.match(words, /stand 3 times, and one of them is let go though the recording has the foot down:\n {2}left foot, steps 100 to 101, let go: 36 cm from where the recordings have it; it stands again after 3 steps$/);
  const one = ledAt(steps[2]).join('\n');
  assert.match(one, /42 cm from the walker\. What plays costs 0\.250/);
  assert.match(one, /left foot is free: let go: 36 cm/);
  assert.match(one, /right foot stands, held 100%, 1 cm and 0 degrees/);
  assert.deepEqual(steps.filter(Boolean).map(feetAt), ['LR', 'LR', 'lR', 'l.', 'L.']);
  assert.equal(apartAt(null), null);
  assert.equal(ledShort(steps[2]), 'led by Start at 0.22 s (100%, 1.10 times as fast); 42 cm from the walker; left foot let go: 36 cm from where the recordings have it');
});

test('a foot that he sets right at rest is no fault', () => {
  const rest = lead('Stand', 1), all = [step([rest], 1, [foot(true), foot(true)]), step([rest], 1, [foot(false, { why: 'set', by: 0.18 }), foot(true)]), step([rest], 1, [foot(true), foot(true)])], words = ledInWords(ledIn(all, 20)).join('\n');
  assert.match(words, /His feet stand 3 times, and each until its recording lifts it\.\nAt rest he sets a foot right: the left one in step 21, which stood 18 cm beside its place\.$/);
  assert.equal(feetAt(all[1]), '.R');
});

test('rows for below the curves begin anew when a recording is taken again', () => {
  const rows = rowsOfLed(steps);
  assert.deepEqual(rows.map((r) => r.name), ['led by', 'left let go']);
  assert.deepEqual(rows[0].spans.map(([i, v]) => [i, v.replaceAll('\u200b', '')]), [[0, 'Stand'], [1, 'Start'], [4, ''], [5, 'Start']]);
  assert.deepEqual(rows[1].spans, [[0, ''], [2, 'too far'], [4, '']]);
  assert.deepEqual(rowsOfLed([{ feet: [0, 0, 0] }]), []);
});

test('the numbers are read as the game writes them, and an engine from before still is', () => {
  const pack = (version, led) => {
    const parts = [], count = (...all) => { for (const n of all) { const b = Buffer.alloc(4); b.writeUInt32LE(n); parts.push(b); } }, floats = (...all) => { const b = Buffer.alloc(4 * all.length); all.forEach((x, i) => b.writeFloatLE(x, 4 * i)); parts.push(b); }, text = (t) => { count(Buffer.byteLength(t)); parts.push(Buffer.from(t)); };
    count(version); text('a.glb'); floats(1);
    // no clips, no cuts, no reason to be low
    count(0, 0, 0);
    if (version > 1) {
      count(led ? 1 : 0);
      if (led) {
        floats(4, 5, 6, 0.02, 0.1, 0.25); count(7, 1);
        text('Run'); floats(0.5, 2, 1.25, 0.75, 0.5, 0.1, 0.5); count(9);
        count(1); floats(7, 8, 9, 0, 1, 0, 1, 0.02, 0.1, 0); text('lifted');
        count(0); floats(1, 2, 3, 0, 1, 0, 0, 0.36, 0, 0.36); text('far');
      }
    }
    count(1, 1); text('at last'); count(0); floats(...Array(12).fill(0));
    return new Uint8Array(Buffer.concat(parts));
  };
  const m = readMaking(pack(2, true)), f = Math.fround;
  assert.deepEqual(m.lead, { walker: [4, 5, 6], low: f(0.02), tip: f(0.1), price: 0.25, taken: 7, leads: [{ clip: 'Run', second: 0.5, length: 2, rate: 1.25, share: 0.75, steps: 0.5, since: f(0.1), seconds: 0.5, group: 9 }],
    feet: [{ stands: true, at: [7, 8, 9], up: [0, 1, 0], holds: 1, off: f(0.02), turn: f(0.1), by: 0, why: 'lifted' }, { stands: false, at: [1, 2, 3], up: [0, 1, 0], holds: 0, off: f(0.36), turn: 0, by: f(0.36), why: 'far' }] });
  assert.deepEqual([m.stages.length, m.stages[0].name], [1, 'at last']);
  for (const other of [pack(2, false), pack(1)]) { const n = readMaking(other); assert.deepEqual([n.lead, n.stages[0].name], [null, 'at last']); }
  assert.throws(() => readMaking(pack(3, false)), (e) => e.name === 'Stopped' && /newer way than this orc reads/.test(e.message) && /orc upgrade/.test(e.fix));
  // how a planned foot is told, so that the rings and the lanes of the feet need to know nothing of it
  const legs = legsOfLed(m.lead);
  assert.deepEqual([legs.left, legs.right], [[7, 8, 9, 0, 1, 0, 0.5, 1, 0], [1, 2, 3, 0, 1, 0, 1.5, 1, 0]]);
});
