// The line of a game for many: what carries its messages in a page, its order in a play, and what a game has to have for it. Without a game and without a server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measured, places, serveGame } from '../lib/serve.mjs';
import { MOST_MESSAGE } from '../web/game.js';
import { longest, readPlay } from '../web/play.js';
import { Wire, serverIn } from '../web/wire.js';

/** A WebSocket that does what the test says. */
class Toy {
  static all = [];
  constructor(url) { Object.assign(this, { url, readyState: 0, bufferedAmount: 0, sent: [], shut: false }); Toy.all.push(this); }
  opens() { this.readyState = 1; this.onopen(); }
  breaks() { this.readyState = 3; this.onclose(); }
  brings(...bytes) { this.onmessage({ data: new Uint8Array(bytes).buffer }); }
  send(bytes) { this.sent.push([...bytes]); }
  close() { this.shut = true; }
}
const game = () => ({ got: [], out: null, wire(how) { this.got.push(how); }, receive(b) { this.got.push([...b]); }, toSend() { return this.out; } });
const lines = [];
test('the game and its page need two different ports', async () => {
  await assert.rejects(serveGame(['--port', '8000', '--server-port', '8000']), /different ports/);
  await assert.rejects(serveGame(['--server-port', '65536']), /--server-port/);
});
const wire = () => { Toy.all = []; const w = new Wire({ web: 'ws://127.0.0.1:9/' }, { WebSocket: Toy }); lines.push(w); return { w, line: Toy.all[0], g: game() }; };
test.after(() => { for (const w of lines) w.close(); });

test('two pictures may be on the way, but a third waits and orders do not', async () => {
  const { w, line, g } = wire();
  line.opens();
  let first, second;
  assert.equal(w.picture(100), 0);
  w.painted(new Promise((done) => { first = done; }));
  assert.equal(w.picture(110), 10);
  w.painted(new Promise((_, fail) => { second = fail; }));
  assert.equal(w.picture(120), null);
  line.brings(7);
  w.before(g);
  g.out = new Uint8Array([8]);
  w.after(g);
  assert.deepEqual(g.got, ['open', [7]]);
  assert.deepEqual(line.sent, [[8]]);
  first();
  await Promise.resolve();
  assert.equal(w.picture(130), 20, 'time since the last picture actually drawn');
  w.painted(new Promise(() => {}));
  assert.equal(w.picture(140), null);
  second(Error('device lost'));
  await Promise.resolve();
  assert.equal(w.picture(150), 20);
});

test('the game hears of the line before the messages, and all of them in their order', () => {
  const { w, line, g } = wire();
  w.before(g);
  assert.deepEqual(g.got, [], 'nothing is said before there is a line');
  line.opens();
  line.brings(1, 2);
  line.brings(3);
  w.before(g);
  assert.deepEqual(g.got, ['open', [1, 2], [3]]);
  w.before(g);
  assert.equal(g.got.length, 3, 'each of them once');
});
test('what the game says goes out at once, and nothing goes behind a line that stands', () => {
  const { w, line, g } = wire();
  g.out = new Uint8Array([7]);
  w.after(g);
  assert.deepEqual(line.sent, [], 'not before it is open');
  line.opens();
  w.after(g);
  line.bufferedAmount = 5000;
  w.after(g);
  line.bufferedAmount = 0;
  g.out = null;
  w.after(g);
  assert.deepEqual(line.sent, [[7]]);
  assert.equal(w.stats().left, 1);
});
test('a page that was hidden gets the newest messages, and none that is too long', () => {
  const { w, line, g } = wire();
  line.opens();
  line.onmessage({ data: new ArrayBuffer(MOST_MESSAGE + 1) });
  line.onmessage({ data: 'words' });
  for (let k = 0; k < 200; k++) line.brings(k);
  w.before(g);
  assert.equal(g.got.length, 65);
  assert.deepEqual(g.got.at(-1), [199]);
});
test('a line that breaks is opened again, and the game is told both', async () => {
  const { w, line, g } = wire();
  w.pause = 5;
  line.opens();
  w.pause = 5;
  w.before(g);
  line.breaks();
  w.before(g);
  await new Promise((done) => { setTimeout(done, 60); });
  assert.equal(Toy.all.length, 2);
  Toy.all[1].opens();
  w.before(g);
  assert.deepEqual(g.got, ['open', 'broken', 'open']);
  w.close();
  assert.ok(Toy.all[1].shut);
});
test('the server stands in the page and nowhere else', () => {
  const page = (text) => ({ querySelector: () => (text === null ? null : { textContent: text }) });
  assert.equal(serverIn(page(null)), null);
  assert.equal(serverIn(page('{}')), null);
  assert.deepEqual(serverIn(page('{"web":"ws://127.0.0.1:1/"}')), { web: 'ws://127.0.0.1:1/', fast: null, sum: null });
  assert.throws(() => serverIn(page('{"web":"https://example.com"}')), /none for a WebSocket/);
});
test('a play says how bad the line is', () => {
  const play = readPlay('wire 80ms jitter 20ms loss 5%\nwait 60\nwire 0ms');
  assert.deepEqual(play.wrong, []);
  assert.deepEqual(play.orders.filter((o) => o.wire).map((o) => o.wire), [{ delay: 80, jitter: 20, loss: 0.05 }, { delay: 0, jitter: 0, loss: 0 }]);
  assert.equal(longest(play), 60, 'it takes no step');
  assert.match(readPlay('wire 80').wrong[0].fix, /wire 40ms/);
  assert.match(readPlay('wire 9000ms').wrong[0].what, /that bad/);
});
test('the windows lie side by side, and the measurements are words', () => {
  assert.deepEqual(places(2, [1000, 500]), [{ x: 0, y: 0, w: 500, h: 500 }, { x: 500, y: 0, w: 500, h: 500 }]);
  assert.equal(new Set(places(5).map((p) => `${p.x} ${p.y}`)).size, 5);
  const m = { players: 2, work: { p50: 100, p99: 250 }, late: { p99: 1000 }, down: 4000, up: 2000, skipped: 0 };
  assert.equal(measured(m), '2 players, a step takes 0.10 ms (1 in 100: 0.25), late by 1.00 ms at most in 99 of 100, 2.0 kB/s down and 1.0 up for each');
});
