// orc trace without a game: how the making of a figure is read, what each part did to the hips, and the sentence that is made of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMaking, reckoned } from '../studio/making.js';
import { chosenIn, keysIn, rowsOf, rowsOfKeys, saidIn, verdictOf } from '../lib/trace.mjs';
import { game } from './kit.mjs';

const at = (y, x = 0) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0];
/** Three joints, hips and two feet, after each of these steps: [name, height of the hips, says]. */
function making(steps, { why = {}, clips = [['Run', 0.4, 0.7, 1, 0, 0]] } = {}) {
  const parts = [], count = (n) => parts.push(Buffer.from(Uint32Array.of(n).buffer)), number = (...x) => parts.push(Buffer.from(Float32Array.from(x).buffer)), word = (s) => { const b = Buffer.from(s); count(b.length); parts.push(b); }, pairs = (all) => { count(Object.keys(all).length); for (const [k, v] of Object.entries(all)) { word(k); number(v); } };
  count(1); word('man.glb'); number(1);
  count(clips.length); for (const [name, ...rest] of clips) { word(name); number(...rest); }
  count(0);
  pairs(why);
  count(steps.length); count(3);
  for (const [name, hips, says = {}] of steps) { word(name); pairs(says); number(...at(hips), ...at(0.03, 0.1), ...at(0.03, -0.1)); }
  return new Uint8Array(Buffer.concat(parts));
}
const ROLES = { hips: 0, heelL: 1, heelR: 2 }, pose = (raw) => ({ place: [0, 2, 0], world: at(2), joints: [{ raw: at(raw) }, { raw: at(0) }, { raw: at(0) }] });
const STEPS = [['clips', 0.86], ['what is left of a cut', 0.87], ['low in the knees', 0.70, { down: 0.17 }], ['down for a short leg', 0.68, { down: 0.02, 'left lacks': 0.02, 'left asks': 0.02 }], ['at last', 0.68]];

test('the making is read as it was written, and nothing while a file is missing', () => {
  const m = readMaking(making(STEPS, { why: { 'the push': 0.15 } }));
  assert.deepEqual([m.file, m.clips[0].clip, m.stages.length, m.stages[2].name], ['man.glb', 'Run', 5, 'low in the knees']);
  assert.ok(Math.abs(m.clips[0].second - 0.4) < 1e-6 && Math.abs(m.why['the push'] - 0.15) < 1e-6 && Math.abs(m.stages[2].says.down - 0.17) < 1e-6);
  assert.equal(m.stages[3].places.length, 36);
  assert.equal(readMaking(new Uint8Array(0)), null);
  assert.throws(() => readMaking(new Uint8Array(Buffer.from(Uint32Array.of(9).buffer))), /newer way than this orc reads/);
});

test('each part is charged with what it did to the hips, over the ground that he stands on', () => {
  const r = reckoned(readMaking(making(STEPS)), pose(0.86), ROLES), by = Object.fromEntries(r.heights.map((h) => [h.name, Math.round(h.by * 1000)]));
  assert.ok(Math.abs(r.clipHips - 0.86) < 1e-6 && Math.abs(r.hips - 0.68) < 1e-6);
  assert.deepEqual(by, { clips: 0, 'what is left of a cut': 10, 'low in the knees': -170, 'down for a short leg': -20, 'at last': 0 });
});

test('the sentence names the part that took most, and the push that is still felt', () => {
  const one = (step, why) => ({ step, ...reckoned(readMaking(making(STEPS, { why })), pose(0.86), ROLES) });
  const before = one(110, { 'its gait': 0.01, 'the push': 0.18, asked: 0.19, 'push in m/s2': 12 }), now = one(118, { 'its gait': 0.01, 'the push': 0.05, asked: 0.06, 'push in m/s2': 2 });
  const said = verdictOf(now, 0.95, [before, now]);
  assert.match(said, /^hips 68\.0 cm up, 72% of standing; the recording itself -9\.0; low in the knees -17\.0 \(the push 18\.0 at 12 m\/s2, its gait 1\.0, asked for 8 steps before\); down for a short leg -2\.0 \(left lacks 2\.0 cm, left asks 2\.0 cm\)/);
  // one that is pushed as hard now as ever needs no look back
  assert.doesNotMatch(verdictOf(before, 0.95, [before]), /before/);
});

test('without a play, a sensible time or a figure it says what to do', async () => {
  const g = game();
  try {
    for (const [args, what] of [[[], /does not say which play/], [['win', '--from', 'soon'], /--from soon is no time/], [['win', '--every', '0'], /whole number/], [['win'], /no figure|how its figures|figures stand/]]) {
      const { code, json } = await g.orc('trace', ...args, '--json');
      assert.equal(code, 2, JSON.stringify(json));
      assert.match(json.problems[0].what, what);
    }
  } finally { g.end(); }
});

test('what the game says becomes sentences and rows: words first, then flags, then counts, and neither clocks nor numbers with a part', () => {
  const words = Array.from({ length: 200 }, (_, i) => ({ clock: i, height: i / 7, half: i % 2 ? 1 : 0.5, blows: i < 120 ? 0 : 1, armed: i >= 40, does: i < 50 ? '' : i < 90 ? 'strikes' : 'guards', 'sound.hit': i > 60 ? 1 : 0, steady: 'yes' }));
  assert.deepEqual(rowsOf(words), [
    { name: 'does', spans: [[0, ''], [50, 'strikes'], [90, 'guards']] },
    { name: 'armed', spans: [[0, false], [40, true]] },
    { name: 'blows', spans: [[0, 0], [120, 1]] },
  ]);
  assert.deepEqual(rowsOf(words, 1).map((r) => r.name), ['does']);
  assert.deepEqual(saidIn(words, 300), [{ step: 340, changes: ['armed false -> true'] }, { step: 350, changes: ['does - -> strikes'] }, { step: 390, changes: ['does strikes -> guards'] }, { step: 420, changes: ['blows 0 -> 1'] }]);
  assert.deepEqual([rowsOf([]), rowsOf([undefined, { does: 'a' }, { does: 'b' }])], [[], [{ name: 'does', spans: [[1, 'a'], [2, 'b']] }]]);
});

test('which keys were down when, in a line and as a row', () => {
  const keys = [{ step: 62, held: 'ahead+fast' }, { step: 236, held: 'back+fast' }, { step: 308, held: '' }];
  assert.equal(keysIn(keys), 'Keys: step 62 ahead+fast, step 236 back+fast, step 308 none.');
  assert.equal(keysIn(keys, 240, 320), 'Keys: before back+fast, step 308 none.');
  assert.equal(keysIn(keys, 0, 1000, 1), 'Keys: step 62 ahead+fast, and 2 changes more.');
  assert.deepEqual([keysIn([]), keysIn(keys, 400, 500)], [null, null]);
  const all = [{ steps: Array(40) }];
  assert.deepEqual(rowsOfKeys({ keys, first: 230, all }), [{ name: 'keys', spans: [[0, 'ahead+fast'], [6, 'back+fast']] }]);
  assert.deepEqual(rowsOfKeys({ keys, first: 400, all }), []);
  assert.deepEqual(rowsOfKeys({ all }), []);
});

test('only what was taken anew is told as a choice', () => {
  const way = (name, parts) => ({ name, parts, sum: Object.values(parts).reduce((a, b) => a + b, 0) }), reason = (ago, ...ways) => ({ ago, what: 'recording', ways });
  const all = chosenIn([{ step: 5, reasons: [reason(0, way('Run at 0.10 s', { feet: 0.02 }), way('Walk at 0.50 s, to go on', { feet: 0.4 }))] }, { step: 6, reasons: [reason(0, way('Run at 0.12 s, to go on', { feet: 0.03 }))] }, { step: 7, reasons: [reason(1, way('Run at 0.14 s', {}))] }]);
  assert.deepEqual(all.map((c) => [c.step, c.took.name, c.beat.map((w) => w.name)]), [[5, 'Run at 0.10 s', ['Walk at 0.50 s, to go on']]]);
});
