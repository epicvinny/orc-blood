// Why a picture came late.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { garbageOf, hitches, inWords } from '../lib/hitches.mjs';

/** Pictures every 8 ms, of which each takes its parts' usual time. What is given for one changes what it does, and with that when the next one comes. */
function film(count, change = {}) {
  const out = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const row = { step: 100 + i, callback: 0.5, files: 0, game: 2, own: 3, wait: 3.5, delay: 1, gpu: 7, memory: 50e6 + (i >= (change.grows ?? Infinity) ? 16e6 : 0), traffic: { bufferBytes: 2e5, textures: 0, textureWrites: 0, pipelines: 0 }, ...change[i] };
    out.push({ ...row, at, between: i ? at - out[i - 1].at : 8 });
    at += row.files + row.own + row.wait + row.delay + row.callback;
  }
  return out;
}
const why = (change, garbage) => hitches(film(30, change), garbage).map((h) => [h.step, h.why.map((w) => w.part), h.why[0]?.what]);

test('an even film has no late picture', () => {
  assert.deepEqual(why({}), []);
  assert.deepEqual(inWords([]), ['no picture came much later than the others']);
});

test('each late picture names what took longer than usual', () => {
  assert.deepEqual(why({ 9: { files: 24, given: ['foe.glb', 'sword.glb'] } }), [[110, ['files'], '24 ms taking in foe.glb, sword.glb']]);
  assert.deepEqual(why({ 9: { own: 21, traffic: { pipelines: 3, textures: 2, textureWrites: 0, bufferBytes: 5.4e6 } } }), [[110, ['send'], '18 ms handing it to the card: 3 pipelines were made, 2 pictures made on the card, 5.4 MB uploaded']]);
  assert.deepEqual(why({ 9: { game: 16, own: 17 }, grows: 9 }), [[110, ['game'], '16 ms of the game\'s own work, usually 2.0 ms; its memory grew by 16.0 MB']]);
  assert.deepEqual(why({ 9: { wait: 20, gpu: 23 } }), [[110, ['card'], '17 ms waiting for the card, which worked 23 ms on one picture, usually 7.0 ms']]);
  assert.match(why({ 9: { wait: 20 } })[0][2], /no slower at this game's pictures than usual: its driver or other programs had it/);
  assert.deepEqual(why({ 9: { delay: 15 } }).map(([, parts]) => parts), [['rest']]);
});

test('garbage is found on the browser\'s own clock and is not blamed on the game', () => {
  const frames = film(30, { 9: { game: 14, own: 15 } }), page = { pid: 7, tid: 1 };
  const events = [{ name: 'orc walk', ...page, ts: 5_000_000 }, { name: 'MinorGC', ...page, ts: 5_000_000 + (frames[9].at + 3) * 1000, dur: 12_000 }, { name: 'MajorGC', pid: 7, tid: 9, ts: 5_000_000, dur: 90_000 }];
  // the mark was set 2 ms before the first counted picture
  const garbage = garbageOf(events.map((e) => (e.name === 'orc walk' ? { ...e, ts: e.ts - 2000 } : e)), -2);
  assert.deepEqual(garbage.map((g) => [Math.round(g.at - frames[9].at), g.ms]), [[3, 12]]);
  const [late, ...others] = hitches(frames, garbage);
  assert.deepEqual([late.step, late.why.map((w) => w.part), others], [110, ['garbage'], []]);
  assert.deepEqual(garbageOf(events, null), []);
  assert.deepEqual(garbageOf(events.slice(1), -2), []);
});

test('in words: what happens most, then the worst pictures', () => {
  const lines = inWords(hitches(film(60, { 9: { wait: 20, gpu: 23 }, 19: { wait: 30, gpu: 33 }, 29: { files: 50, given: ['a.glb', 'b.glb', 'c.glb', 'd.glb', 'e.glb'] } })), 2);
  assert.deepEqual(lines, ['3 pictures came much later than the others: 2 by the card, 1 by loading',
    '  58 ms at step 130: 50 ms taking in a.glb, b.glb, c.glb and 2 more files', '  35 ms at step 120: 27 ms waiting for the card, which worked 33 ms on one picture, usually 7.0 ms']);
});
