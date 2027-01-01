import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measure, pacing, speed } from '../lib/speed.mjs';
import { walk } from '../web/walk.js';

test('a walk keeps the actual worst moment, strict cutoffs and both tails', () => {
  const gaps = [...Array(990).fill(6), 8.3 - 1e-13, 8.4, 9, 10, 11, 12, 14, 20, 21, 25];
  const frames = gaps.map((between, step) => ({ step, between, at: 6 * step, cardBetween: 5 }));
  assert.deepEqual(pacing(frames), {
    pictures: 1000, under8_3: 990, shareUnder8_3: 0.99, under12: 995, over20: 2, p99: 8.3, p999: 25,
    worst: { ms: 25, step: 999, at: 16.65, elapsed: 5.994 }, missed120: 0,
  });
  // Browser callbacks are timely, but two card results arrive together and one refresh has no new picture.
  assert.equal(pacing([1, 2, 16, 1].map((cardBetween) => ({ cardBetween, between: 6, at: 0 }))).missed120, 1);
});

test('a walk refuses other measurements or a card without timestamps', async () => {
  for (const args of [[], ['a', 'b'], ['a', '--prices'], ['a', '--least', '30'], ['a', '--at', '1s', '--at', '2s']]) {
    await assert.rejects(speed(['--walk', ...args]), /--walk needs one play/);
  }
  const stage = { stands: true, do: async () => ({ name: 'Card', timestamps: false }) };
  await assert.rejects(measure(stage, { walk: true, asked: [] }), /timestamp-query/);
});

test('a measured play starts once, measures no more than one minute and stops at the end', async () => {
  const calls = [], play = { seed: 1n, level: 3, orders: [{ kind: 'wait', steps: 4000 }] };
  const stage = {
    stands: true, problems: async () => [],
    async do(k, arg) {
      calls.push([k, arg]);
      if (k === 'card') return { name: 'Card', timestamps: true };
      if (k === 'go') return { gone: arg };
      if (k === 'walk') return { steps: 300, frames: [{ at: 12, step: 61, between: 12, gpu: 5, cardBetween: 9 }] };
      return true;
    },
  };
  const args = { walk: true, asked: [60], play, quiet: async () => 0, pause: async () => {} };
  const result = await measure(stage, args);
  assert.equal(result.verdict, 'pass');
  assert.equal(result.steps, 300);
  assert.equal(result.worst.step, 61);
  assert.equal(result.spans.under8_3, 1);
  assert.equal(result.intervalTimer, 6);
  assert.equal(result.spans.p999, 5);
  assert.equal(result.completions.under8_3, 0);
  assert.equal(result.completions.max, 9);
  assert.deepEqual(calls.map(([k]) => k), ['card', 'start', 'go', 'draw', 'walk']);
  assert.deepEqual(calls.at(-1), ['walk', 3600]);
  await assert.rejects(measure(stage, { ...args, asked: [4000] }), /no play left/);
});

test('the page keeps orders through a late picture and matches the overlapping card results', async (t) => {
  const frame = globalThis.requestAnimationFrame, used = new Set(), freed = new Set(), pending = [];
  let time = 0, pictures = 0, done = false, prepared = 0;
  t.mock.method(performance, 'now', () => time);
  t.mock.method(globalThis, 'setTimeout', (go, interval) => {
    assert.equal(interval, 6);
    go();
  });
  globalThis.requestAnimationFrame = (go) => {
    time += pictures === 34 ? 45 : 6;
    go(time);
  };
  try {
    const game = { steps: 60, firstWords: () => 'map', problem() {}, draw: () => new Uint8Array(4), words() {} };
    const words = {
      async prepare(text, width, height) {
        assert.deepEqual([text, width, height, game.steps, pictures], ['map', 800, 600, 60, 0]);
        await Promise.resolve();
        prepared++;
        time += 120;
      },
      show() {},
    };
    const player = { next: () => ++game.steps };
    const host = {
      runTimed(stream, opts, slot) {
        assert.equal(prepared, 1);
        assert.ok(!used.has(slot));
        used.add(slot);
        const n = ++pictures;
        return new Promise((resolve) => {
          pending.push(() => {
            used.delete(slot);
            resolve({ valid: true, span: n / 10, end: BigInt(n * 6e6), drawn: { passes: 2, draws: 5 } });
          });
          if (pending.length === 3) pending.shift()();
        });
      },
      done() { done = true; pending.forEach((release) => release()); },
      freeTimer(slot) { freed.add(slot); },
    };
    const result = await walk({ game, player, host, words, settle() {}, width: 800, height: 600 }, 4);
    assert.equal(result.steps, 4);
    assert.deepEqual(result.frames.map((r) => [r.step, r.between, r.gpu, r.cardBetween]),
      [[60, 6, 3.4, 6], [63, 45, 3.5, 6], [63, 6, 3.6, 6], [63, 6, 3.7, 6], [64, 6, 3.8, 6]]);
    assert.ok(done && !used.size && freed.size === 3);
  } finally {
    if (frame) globalThis.requestAnimationFrame = frame;
    else delete globalThis.requestAnimationFrame;
  }
});

test('a bad timer is reported and all its slots are released', async () => {
  const freed = [], frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (done) => done();
  try {
    const host = { runTimed: async () => ({ valid: false, reason: 'inverted' }), freeTimer: (s) => freed.push(s) };
    const game = { steps: 0, firstWords: () => '', problem() {}, draw: () => new Uint8Array(4), words() {} };
    await assert.rejects(walk({ game, host, words: { prepare() {}, show() {} }, settle() {} }, 1), /inverted/);
    assert.equal(new Set(freed).size, 3);
  } finally {
    if (frame) globalThis.requestAnimationFrame = frame;
    else delete globalThis.requestAnimationFrame;
  }
});
