// orc speed: its arithmetic, refusals and moment resets. Real card speed itself is not tested here.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { build } from '../lib/project.mjs';
import { measure, middle, summary } from '../lib/speed.mjs';
import { Stage } from '../lib/stage.mjs';
import { game } from './kit.mjs';

const g = game();
after(() => g.end());

test('one window of measuring: pictures a second, the slowest hundredth, the middle of the game\'s own work', () => {
  const between = [...Array(99).fill(10), 50];
  assert.deepEqual(summary({ pictures: 100, seconds: 1.25, between, own: [1, 9, 1.234] }), { perSecond: 80, slowest: 50, own: 1.23 });
  assert.deepEqual(summary({ pictures: 0, seconds: 1, between: [], own: [] }), { perSecond: 0, slowest: 0, own: 0 });
});
test('the middle one is told, and of two the slower', () => {
  const all = [90, 60, 80].map((perSecond) => ({ perSecond }));
  assert.equal(middle(all).perSecond, 80);
  assert.equal(middle(all.slice(0, 2)).perSecond, 60);
  assert.deepEqual(all.map((x) => x.perSecond), [90, 60, 80], 'the list stays as it was');
});
test('wrong options are told before anything is built', async () => {
  for (const [args, what] of [[['a', 'b'], /one play at a time/], [['--size', '20'], /--size is written/], [['--level', 'best'], /low, medium, high or cinema/], [['--least', '-3'], /--least is a number/], [['--at', 'soon'], /is no time/]]) {
    const { code, json } = await g.orc('speed', ...args, '--json');
    assert.equal(code, 2);
    assert.match(JSON.stringify(json), what);
  }
});
test('a wide screen fits within the same pixel limit', async () => {
  // Stop at the next option, before asking for a real card.
  for (const size of ['5120x1440', '4096x4096', '5121x720', '5120x4096', '720x4097', '63x720']) {
    const { code, json } = await g.orc('speed', '--size', size, '--level', 'best', '--json');
    assert.equal(code, 2);
    assert.match(JSON.stringify(json), ['5120x1440', '4096x4096'].includes(size) ? /low, medium, high or cinema/ : /--size is written/, size);
  }
});
test('software cards are refused before measuring begins', async () => {
  for (const card of [{ fallback: true, name: 'fake' }, { fallback: false, name: 'Google SwiftShader' }, { fallback: false, name: 'Mesa llvmpipe' }]) {
    const stage = { stands: true, do: async (k) => (k === 'card' ? card : null), problems: async () => [] };
    await assert.rejects(() => measure(stage, { play: null, asked: [60], least: null, seed: 1n, level: 'medium', size: '320x200' }), /no real graphics card/);
  }
});
test('multiple --at moments without a play reset to the start before each moment', async () => {
  const calls = [];
  const stage = {
    stands: true,
    browser: { newBrowserCDPSession: async () => ({ send: async () => ({ processInfo: [{ cpuTime: 0 }] }) }) },
    problems: async () => [],
    do: async (k, ...a) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU' };
      calls.push([k, ...a]);
      if (k === 'again') return true;
      if (k === 'go') return { gone: a[0], over: false };
      if (k === 'draw') return true;
      if (k === 'pace') return { pictures: 120, seconds: 1, between: [8], own: [1], steps: 400, over: false };
      return null;
    },
  };
  const out = await measure(stage, { play: null, asked: [60, 180], least: null, seed: 7n, level: 'medium', size: '320x200', quiet: async () => null, pause: async () => {} });
  assert.equal(out.verdict, 'pass');
  assert.deepEqual(calls.filter(([k]) => k === 'again' || k === 'go'), [['go', 60], ['again', { seed: '7', level: 1 }], ['go', 180]]);
});
test('a software page reports fallback, resets without a play, and is refused by measure', async () => {
  const made = await build(g.at);
  assert.ok(made.module, JSON.stringify(made.problems));
  const stage = await Stage.open(g.at, made.bytes, { width: 320, height: 200, seed: 1n, level: 'medium', card: false });
  try {
    const card = await stage.do('card');
    assert.equal(card.fallback, true);
    assert.notEqual(await stage.do('again', { seed: '1', level: 1 }), null);
    assert.notEqual(await stage.do('draw'), null);
    await assert.rejects(() => measure(stage, { play: null, asked: [60], least: null, seed: 1n, level: 'medium', size: '320x200' }), /no real graphics card/);
  } finally { await stage.close(); }
});
