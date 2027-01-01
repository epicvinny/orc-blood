import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, MAY } from '../web/game.js';
import { Words } from '../web/words.js';

const sample = 'box tl 1 2 18 7 1 151515aa\nicon tl 1 2 4 ddccbbff M0 0L5 5Z\ntext c 0 0 4 ffffffff Play';

test('the first signs are optional and borrow only the current handle', () => {
  assert.ok(MAY.includes('orc_first_words'));
  const game = Object.assign(Object.create(Game.prototype), { h: 9n, i: { has: () => false } });
  assert.equal(game.firstWords(), '');
  game.i.has = (name) => name === 'orc_first_words';
  game.i.text = (...args) => { assert.deepEqual(args, ['orc_first_words', 9n]); return sample; };
  assert.equal(game.firstWords(), sample);
});

test('the page paints the sample and restores the title before the first key', async () => {
  const shown = [], cover = { style: { opacity: '' } };
  const words = Object.assign(Object.create(Words.prototype), {
    epoch: 0, last: { lines: ['Title'] }, show: (...args) => shown.push([...args, cover.style.opacity]),
  });
  const original = Object.getOwnPropertyDescriptors(globalThis);
  const keys = ['document', 'requestAnimationFrame', 'cancelAnimationFrame'];
  try {
    globalThis.document = { hidden: false };
    const callbacks = [];
    globalThis.requestAnimationFrame = (fn) => callbacks.push(fn);
    globalThis.cancelAnimationFrame = () => {};
    await words.prepare('', 200, 100);
    assert.equal(callbacks.length, 0);
    const done = words.prepare(sample, 200, 100, cover);
    assert.equal(shown.length, 1);
    for (let i = 0; i < 3; i++) callbacks.shift()();
    await done;
    assert.deepEqual(shown, [[sample, 200, 100, '0.996'], ['Title', 200, 100, '']]);
    await assert.rejects(words.prepare('image tl 0 0 5 5 dot.png', 200, 100), /orc_first_words/);
    const closing = words.prepare(sample, 200, 100, cover);
    words.epoch++;
    for (let i = 0; i < 3; i++) callbacks.shift()();
    await closing;
    assert.equal(shown.length, 3, 'a game already closed gets no title back');
    assert.equal(cover.style.opacity, '');
    document.hidden = true;
    await words.prepare(sample, 200, 100);
    assert.equal(shown.length, 3);
  } finally {
    for (const name of keys) {
      if (original[name]) Object.defineProperty(globalThis, name, original[name]);
      else delete globalThis[name];
    }
  }
});
