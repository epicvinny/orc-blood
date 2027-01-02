// What finished jobs leave in a game: large pictures have to reach the graphics card before they fill the game's memory.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { Game, WAITING, openingParts } from '../web/game.js';
import { game as folder } from './kit.mjs';

/** A game whose module only keeps what it is given, until `orc_clear`. */
function game() {
  const g = Object.create(Game.prototype), held = [];
  g.i = {
    send: (name, bytes) => { assert.match(name, /^orc_(job_done|file)$/); held.push(bytes.length); },
    // Asked for its commands it says how long they are, and what is taken out says how many results are in it.
    receive: () => new Uint8Array([held.length]),
    alloc: () => 16,
    bytes: () => new Uint8Array([held.length]),
    call: (name) => { if (name === 'orc_commands') return held.reduce((n, b) => n + b, 0); if (name === 'blood_free') return; assert.equal(name, 'orc_clear'); held.length = 0; },
  };
  return { g, waits: () => held.reduce((n, b) => n + b, 0) };
}
const picture = { length: WAITING / 4 };

test('a single large write leaves the game in slices and is read as one command stream', () => {
  const { g } = game(), block = new Uint8Array(4 << 20);
  let calls = 0, free = 0, cleared = 0, short = false;
  g.steps = 0;
  g.i.has = (k) => k === 'orc_command_slice';
  g.i.alloc = (n) => { assert.equal(n, block.length); return 16; };
  g.i.memoryBytes = () => WAITING + 7;
  g.i.bytes = (at, n) => block.subarray(0, n);
  g.i.call = (k, h, offset, at, n) => {
    if (k === 'orc_draw') return;
    if (k === 'orc_commands') return WAITING + 7;
    if (k === 'blood_free') { free++; return; }
    if (k === 'orc_clear') { cleared++; return; }
    assert.equal(k, 'orc_command_slice');
    assert.equal(at, 16);
    block.fill(++calls);
    return short ? n - 1 : n;
  };
  const bytes = g.draw(320, 180);
  assert.equal(bytes.length, WAITING + 7);
  assert.deepEqual([bytes[0], bytes[block.length], bytes.at(-1)], [1, 2, 6]);
  assert.equal(cleared, 1);
  short = true;
  assert.throws(() => g.draw(320, 180), /wrong size/);
  assert.equal(free, 2);
  assert.equal(cleared, 1);
});

test('the page starts files once and delivers opening parts in order, even when the first comes last', async () => {
  const requests = [], workers = [];
  const make = () => {
    const w = { postMessage({ part }) {
      if (part === undefined) return;
      const give = () => w.onmessage({ data: { part, head: Uint8Array.of(part), commands: Uint8Array.of(10 + part) } });
      if (part === 0) setImmediate(give); else queueMicrotask(give);
    }, terminate() { w.closed = true; } };
    workers.push(w);
    return w;
  };
  const result = await openingParts({}, 2, { parts: 3, files: ['one', 'one', 'two'] }, make, (file) => requests.push(file), 2);
  assert.equal(workers.length, 2);
  assert.ok(workers.every((w) => w.closed));
  assert.deepEqual(requests, ['one', 'two']);
  assert.deepEqual([...result.heads], [1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 2]);
  const { g } = game(), sent = [];
  g.uploads = result.uploads;
  g.flush = (b) => sent.push(b[0]);
  g.handOver();
  g.handOver();
  assert.deepEqual(sent, [0, 10, 11, 12]);
});

test('a worker bakes a file already here and leaves late and missing files alone', async () => {
  const sent = [];
  const make = () => {
    const w = { postMessage({ part, file, bytes, module }) {
      if (module) return;
      if (file) sent.push([file, ...bytes]);
      setImmediate(() => w.onmessage({ data: { part, file, head: Uint8Array.of(7), commands: new Uint8Array() } }));
    }, terminate() {} };
    return w;
  };
  let late;
  const files = ['a', 'b', 'c'];
  const read = (file) => file === 'c' ? new Promise((resolve) => { late = resolve; }) : Promise.resolve(file === 'a' ? Uint8Array.of(1) : null);
  const { early, uploads } = await openingParts({}, 2, { parts: 2, files, bake: files }, make, read, 1);
  late(Uint8Array.of(3));
  assert.deepEqual(sent, [['a', 1]]);
  assert.deepEqual(await early.get('a'), { baked: Uint8Array.of(7) });
  assert.equal(await early.get('b'), null);
  assert.deepEqual(await early.get('c'), Uint8Array.of(3));
  assert.equal(uploads.length, 2);
  await assert.rejects(openingParts({}, 2, { parts: 1, files, bake: ['d'] }, make, read, 1), /unknown file/);
});

test('an opening with a broken file name or a failed part leaves no worker behind', async () => {
  let closed = 0;
  const make = () => {
    const w = { postMessage({ part }) { if (part === 0) queueMicrotask(() => w.onmessage({ data: { error: 'broken part' } })); },
      terminate() { closed++; } };
    return w;
  };
  const open = (files) => openingParts({}, 1, { parts: 3, files }, make, assert.fail, 2);
  await assert.rejects(open(['../out']), /broken plan/);
  assert.equal(closed, 0);
  await assert.rejects(open([]), /broken part/);
  assert.equal(closed, 2);
});

test('a large second batch takes slices starting after the first', () => {
  const { g } = game(), block = new Uint8Array(4 << 20);
  let next = 32;
  g.i.has = (k) => k === 'orc_batch' || k === 'orc_command_slice';
  g.i.alloc = (n) => { assert.ok(n <= block.length); return 16; };
  g.i.memoryBytes = () => WAITING + 32;
  g.i.bytes = (at, n) => block.subarray(0, n);
  g.i.call = (k, h, index, at, n) => {
    if (k === 'orc_commands') return WAITING + 32;
    if (k === 'orc_batch') return index === 0 ? 32 : WAITING;
    if (k === 'blood_free') return;
    assert.equal(k, 'orc_command_slice');
    assert.equal(index, next);
    next += n;
    return n;
  };
  assert.deepEqual(g.batches().map((b) => b.length), [32, WAITING]);
  assert.equal(next, WAITING + 32);
});

test('a large opening comes out one complete batch at a time and clears once', async () => {
  const { g } = game(), calls = [];
  let index;
  g.i.has = (k) => k === 'orc_batch';
  g.i.call = (k, h, i) => {
    if (k === 'orc_commands') return WAITING;
    if (k === 'orc_batch') { index = i; return picture.length; }
    calls.push(k);
  };
  g.i.alloc = (n) => { assert.equal(n, picture.length); return 16; };
  g.i.bytes = () => new Uint8Array([index]);
  g.flush = async ([i]) => { calls.push(i); await Promise.resolve(); calls.push(-i - 1); };
  g.handOver();
  await g.flushing;
  assert.deepEqual(calls, [...Array(4).fill('blood_free'), 'orc_clear', 0, -1, 1, -2, 2, -3, 3, -4]);
});

test('a short or overlong series of batches never reaches the card', () => {
  for (const n of [0, WAITING + 1]) {
    const { g } = game();
    g.i.has = () => true;
    g.i.call = (name) => name === 'orc_commands' ? WAITING : n;
    g.flush = () => assert.fail('incomplete');
    assert.throws(() => g.handOver(), /batches do not fit/);
  }
});

test('many large pictures go to the card while the game still loads', () => {
  const { g, waits } = game(), flushed = [];
  g.flush = (stream) => flushed.push(stream[0]);
  for (let i = 0; i < 10; i++) { g.jobDone(picture); assert.ok(waits() < WAITING, `${waits()} bytes wait`); }
  assert.deepEqual(flushed, [4, 4]);
  assert.equal(waits(), 2 * picture.length, 'the rest waits for the first picture');
});

test('what a picture took with it no longer counts', () => {
  const { g } = game(), flushed = [], { call } = g.i;
  g.i.call = (name) => { if (name !== 'orc_draw') call(name); };
  g.flush = (stream) => flushed.push(stream[0]);
  for (let i = 0; i < 3; i++) { g.jobDone(picture); g.jobDone(picture); g.draw(1, 1); }
  assert.deepEqual(flushed, []);
});

test('who has no card and looks at no picture lets them go', () => {
  const { g, waits } = game();
  g.i.alloc = () => assert.fail('nobody needs a copy');
  g.drops = true;
  for (let i = 0; i < 10; i++) { g.jobDone(picture); assert.ok(waits() < WAITING, `${waits()} bytes wait`); }
});

test('a game that keeps results elsewhere than among its commands is told to let go, too', () => {
  const { g } = game(), { call } = g.i, flushed = [];
  let times = 0;
  g.i.call = (name) => { if (name === 'orc_commands') return 0; if (name === 'orc_clear') times += 1; return call(name); };
  g.i.bytes = (at, n) => new Uint8Array(n);
  g.flush = (stream) => flushed.push(stream.length);
  for (let i = 0; i < 4; i++) g.jobDone(picture);
  assert.deepEqual([flushed, times], [[0], 1]);
});

test('commands that get longer while they are taken out are a fault of the game', () => {
  const { g } = game();
  let n = WAITING;
  g.i.call = (name) => (name === 'orc_commands' ? n++ : 0);
  g.flush = () => assert.fail('nothing whole is there');
  assert.throws(() => g.give(0, new Uint8Array(1)), /get longer each time/);
});

test('without a card they stay where they are', () => {
  const { g, waits } = game();
  for (let i = 0; i < 5; i++) g.jobDone(picture);
  assert.equal(waits(), 5 * picture.length);
});

/** The test game with four jobs whose results are 100 MB together, so that they reach the card while it loads. The first one
 *  makes a buffer with the number `made`. */
const heavy = (made) => folder(({ swap }) => {
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub asked: u32 = 0\n    pub jobs: u32 = 0\n');
  swap('game/web.blood', '@export("orc_words")', `@export("orc_job")
pub fn c_job(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let n = 0u32
    if g.asked < 4 { n = copy_out(mut out, "work"); g.asked += 1 }
    std.hot.box_put(h, move g)
    n
}
@export("orc_run_job")
pub fn c_run_job(_job: [u8], mut _out: [u8]) -> u32 { 25000000 }
@export("orc_job_done")
pub fn c_job_done(h: u64, _result: [u8]) {
    let g = std.hot.box_take<Game>(h)
    if g.jobs == 0 { for word in [1u32, 3, ${made}, 16, 0x40] { g.out.push_u32_le(word) } }
    g.jobs += 1
    std.hot.box_put(h, move g)
}
@export("orc_words")`);
});

test('a strip of a play begins anew on an empty card', async () => {
  const g = heavy(50);
  try {
    const { code, json } = await g.orc('see', 'win', '--strip', '2', '--size', '160x90', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    assert.equal(json.pictures, 2);
  } finally { g.end(); }
});

test('commands that make no sense stop the page while it loads, too', async () => {
  const g = heavy(0), browser = await launch(), o = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'open', '--json'], { cwd: g.at, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  const over = new Promise((done) => { o.on('close', done); });
  try {
    let said = '';
    const url = await new Promise((done, fail) => { o.stdout.on('data', (d) => { said += d; try { done(JSON.parse(said).url); } catch { /* not all of it yet */ } }); over.then(() => fail(Error(`it ended: ${said}`))); });
    const page = await browser.newPage();
    await page.goto(url);
    await page.locator('#stop').waitFor({ timeout: 20000 });
    assert.match(await page.locator('#stop').innerText(), /The game stopped[\s\S]*the object number 0 is out of range/);
  } finally { await browser.close(); o.kill(); await over; g.end(); }
});

test('orc play has no card, and large pictures don\'t fill the memory there either', async () => {
  // Eight jobs of 25 MB each. The game stops when more than 110 MB of them wait, as a real one does at its limit.
  const g = heavy(50);
  const file = g.file('game/web.blood'), text = fs.readFileSync(file, 'utf8');
  const swap = (t, a, b) => { assert.ok(t.includes(a), a); return t.replace(a, b); };
  let t = swap(text, 'if g.asked < 4 ', 'if g.asked < 8 ');
  t = swap(t, '    g.jobs += 1\n', '    g.jobs += 1\n    g.waits += 25\n    assert g.waits <= 110\n');
  t = swap(t, '    g.out.clear()\n', '    g.out.clear()\n    g.waits = 0\n');
  fs.writeFileSync(file, t);
  const own = g.file('game/game.blood');
  fs.writeFileSync(own, swap(fs.readFileSync(own, 'utf8'), '    pub jobs: u32 = 0\n', '    pub jobs: u32 = 0\n    pub waits: u32 = 0\n'));
  try {
    const { code, json } = await g.orc('play', 'win', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems ?? json));
  } finally { g.end(); }
});
