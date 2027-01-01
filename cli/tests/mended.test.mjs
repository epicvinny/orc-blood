// What a message from the server changed: a twin goes the same step without it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inWords, mended } from '../lib/mended.mjs';
import { readPlay } from '../web/play.js';

/** A game with the player at x and a foe whom the page lets go on at 10 cm a step. The server says now and then where he really is. */
class Walk {
  steps = 0; me = 0; foe = 5; heard = []; settled = 0;
  twin({ later }) { assert.ok(later || !this.steps); return Object.assign(new Walk(), this, { heard: [...this.heard], twins: undefined }); }
  held() { return 0; }
  speaks() {}
  async settle() { this.settled += 1; }
  receive(bytes) { this.foe = bytes[0] / 10; }
  wire(word) { this.heard.push(word); }
  tell(text) { this.heard.push(text); }
  step() { this.talks?.before(); this.steps += 1; this.me += 0.05; this.foe += 0.1; }
}
const sees = (g) => ({ actors: [{ file: 'hero.glb', place: [g.me, 0, 0] }, { file: 'foe.glb', place: [0, 0, g.foe] }], numbers: { 'foe.z': g.foe, steps: g.steps } });
const says = (at, metres) => ({ at, kind: 'message', bytes: Uint8Array.of(metres * 10) });
async function played(told, span) {
  const game = new Walk();
  return { game, ...await mended(game, { ...readPlay('wait 20\n'), mark: { told } }, () => null, { sees, ...span }) };
}

test('who was moved, when and how far: right guesses move nobody, and a wrong one is a jump', async () => {
  // at step 4 he is at 5.4, as guessed; at step 10 he should be at 6.0 and is at 7.0
  const r = await played([says(4, 5.4), { at: 6, kind: 'words', bytes: new TextEncoder().encode('hello') }, says(10, 7)]);
  assert.deepEqual(r.rows.map((x) => [x.step, x.messages, x.moved.map((m) => [m.who, Math.round(m.far * 100)])]), [[5, 1, []], [11, 1, [[2, 100]]]]);
  assert.deepEqual(r.rows[1].numbers.map((n) => [n.name, Math.round(n.guessed * 10) / 10, Math.round(n.now * 10) / 10]), [['foe.z', 6.1, 7.1]]);
  assert.equal(r.game.steps, 20);
  assert.ok(r.game.heard.includes('hello'), 'words come to the game as they did');
  const { lines, hints } = inWords(r);
  assert.match(lines[0], /^2 messages from the server at 2 of 20 steps; the longest silence 100 ms, from step 5 on/);
  assert.deepEqual(lines.slice(1, 3), ['  1 hero: never, the page was always right', '  2 foe: once, by 100.0 cm at step 11 (0.18 s)']);
  assert.deepEqual(hints.map((h) => [h.where, h.what]), [['step 11 (0.18 s)', 'foe (number 2) jumps by 100.0 cm because of a message']]);
});

test('only the steps that are asked for are looked at, and a play without messages says so', async () => {
  const told = [says(3, 9), says(10, 7), says(15, 1)];
  assert.deepEqual((await played(told, { from: 8, to: 12 })).rows.map((r) => r.step), [11]);
  assert.deepEqual(inWords(await played([])).lines, ['Nothing came from a server in these steps.']);
});
