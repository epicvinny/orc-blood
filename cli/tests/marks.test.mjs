// The key F8 on a page with ?stats, and orc marks: what was played comes again to the bit.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { takeMark, unpack } from '../lib/marks.mjs';
import { Diary, Same, Told, asMarked, readInputs, readOutside, sumOf } from '../web/diary.js';
import { Player, readPlay, writePlay } from '../web/play.js';
import { game, says } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs'), running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); });
async function open(g, ...args) {
  const c = spawn(process.execPath, [ORC, 'open', ...args, '--json', '--no-browser'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(c);
  let out = '', err = '';
  c.stderr.on('data', (d) => { err += d; });
  const over = new Promise((done) => { c.on('close', () => { running.delete(c); done(); }); });
  const first = await new Promise((done, fail) => { c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out)); } catch { /* not all of it yet */ } }); over.then(() => fail(Error(`it ended: ${out} ${err}`))); });
  return { url: first.url, said: () => err, end: () => { interrupt(c); return over; } };
}
const until = async (what, long = 60000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
const words = (...all) => all.map((a) => ({ name: a }));
/** A game that only notes down what it gets. */
const quiet = (actions = words('left', 'right', 'fire')) => ({ steps: 0, about: { actions }, seen: [], held(names) { return names.filter(Boolean).reduce((b, n) => b | (1 << this.about.actions.findIndex((a) => a.name === n)), 0); }, told: () => ({ state: 'playing' }), speaks() {} });

test('a written input gives each step the same 32 bits back, however the mouse went', () => {
  const diary = new Diary(), went = [];
  // small steps of a mouse, the same one for a while, a stick that hardly moves, and both zeros
  let x = 1;
  const chance = () => { x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (x >>> 0) / 2 ** 32; };
  for (let k = 0; k < 3000; k++) {
    const look = k % 7 < 3 ? [0, 0] : k % 7 === 3 ? [-0, 0.0022] : [(chance() - 0.5) * 0.2, chance() * 10 ** -Math.floor(chance() * 9)];
    const input = { held: k % 5 === 0 ? 5 : 0, look, point: k % 400 < 200 ? [0, 0] : [chance() * 2 - 1, chance()], wheel: k % 97 === 0 ? -0.25 : 0 };
    for (let n = 0; n < 1 + (k % 3); n++) { const own = n ? { ...input, wheel: 0 } : input; went.push(own); diary.step(own); }
  }
  const text = writePlay(quiet(), readInputs(diary.inputs()), { seed: '7', level: 1, title: 'x', last: [], exact: true }), play = readPlay(text);
  assert.deepEqual(play.wrong, []);
  const g = quiet(), p = new Player(g, play), bits = (i) => [i.held, ...i.look, ...i.point, i.wheel].map((v, k) => (k ? Math.fround(v) : v));
  for (const [k, was] of went.entries()) {
    const now = p.input();
    assert.ok(now, `step ${k} is missing`);
    assert.ok(bits(now).every((v, j) => Object.is(v, bits(was)[j])), `step ${k}: ${bits(was)} came back as ${bits(now)}`);
    g.steps += 1;
  }
  assert.equal(p.input(), null);
});

test('a play that somebody reads is written in six decimals as before', () => {
  const text = writePlay(quiet(), [{ held: 1, look: [0.1, 0], point: [0, 0], wheel: 0 }, { held: 1, look: [0.1, 0], point: [0, 0], wheel: 0 }], { seed: 1, level: 1, title: 'x', last: ['expect state = won'] });
  assert.equal(text, '# x\nseed 1\nlevel medium\nhold left 2 look 11.459156 0\nexpect state = won\n');
});

test('words, lines and messages from outside come before the same steps again, in their order', () => {
  const diary = new Diary(), log = [], one = { steps: 0, wire: (how) => log.push(`wire ${how}`), receive: (b) => log.push(`got ${[...b]}`), tell: (t) => log.push(t) };
  const live = { 0: ['hears on'], 2: ['hears on', 'typed baker Any bread?'], 3: ['hears on'] };
  diary.line(1, 'open');
  diary.message(1, new Uint8Array([1, 2, 3]));
  diary.message(1, new Uint8Array([9]));
  for (const [at, all] of Object.entries(live)) for (const t of all) diary.words(Number(at), t);
  diary.line(3, 'broken');
  const told = new Told(one, readOutside(diary.outside()).sort((a, b) => a.at - b.at));
  for (; one.steps < 5; one.steps++) { log.push(`- ${one.steps}`); told.before(); told.after(); }
  assert.deepEqual(log, ['- 0', 'hears on', '- 1', 'wire open', 'got 1,2,3', 'got 9', 'hears on', '- 2', 'hears on', 'typed baker Any bread?', '- 3', 'wire broken', 'hears on', '- 4', 'hears on']);
  assert.throws(() => readOutside(diary.outside().slice(0, -1)), /cut off/);
  assert.throws(() => readInputs(new Uint8Array(27)), /cut off/);
  assert.throws(() => asMarked({ load: () => false }, { save: 'x' }), /refuses the save/);
});

test('two runs are held against each other second by second, and the number that differs is named', () => {
  const text = (x) => `state playing\nx ${x}\n`, same = new Same({ sums: [sumOf(text(1)), sumOf(text(2)), sumOf(text(3))], seconds: [{ step: 120, text: text(2) }] });
  const at = (steps, x) => same.look({ steps, numbersText: () => text(x) });
  assert.equal(at(59, 9), null, 'only whole seconds are compared');
  assert.equal(at(60, 1), null);
  assert.deepEqual(at(120, 5), { step: 120, name: 'x', was: '2', now: '5' });
  assert.equal(same.held, 1);
});

test('pictures that took much longer than the others are told, and only those of the last seconds', () => {
  const d = new Diary();
  for (let s = 0; s < 2000; s++) d.painted(s, s === 100 || s === 1900 ? 60 : 8);
  const { median, slow, many } = d.slow(2000);
  assert.equal(median, 8);
  assert.deepEqual(slow, [[1900, 60]]);
  assert.equal(many, 899);
});

test('what is no mark is refused with a reason, and nothing is written', () => {
  const g = game();
  try {
    const head = Buffer.from(JSON.stringify({ mark: 1, game: 'x', step: 1, from: 0, seed: '1', level: 'low', sums: [], seconds: [], parts: [28, 0, 0] })), long = Buffer.alloc(4);
    long.writeUInt32LE(head.length);
    const inputs = Buffer.alloc(28);
    inputs.writeUInt32LE(1, 0);
    assert.equal(unpack(Buffer.concat([long, head, inputs])).inputs.length, 1);
    for (const [bytes, why] of [[Buffer.alloc(3), /cut off/], [Buffer.concat([long, head]), /don't fit/], [Buffer.concat([long, head, Buffer.alloc(28)]), /none/], [Buffer.from([2, 0, 0, 0, 0x7b, 0x7d, 0, 0]), /form undefined/]]) assert.throws(() => takeMark(g.at, bytes), why);
    assert.ok(!fs.existsSync(g.file('.orc/marks')) || !fs.readdirSync(g.file('.orc/marks')).length);
  } finally { g.end(); }
});

test('F8 on a live page: a mark, a word about it, and the same game again; another build is told, and the played one is kept', async () => {
  const g = game(({ swap }) => swap('game/game.blood', '{"name": "crash", "keys": []}', '{"name": "crash", "keys": ["KeyK"]}')), browser = await launch(), o = await open(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), has = (f) => fs.existsSync(g.file(`.orc/marks/${f}`)), toast = () => page.evaluate(() => document.querySelector('#again')?.textContent ?? '');
    await page.goto(`${o.url}?stats&level=low`);
    assert.ok(await until(() => page.evaluate(() => /F8/.test(document.querySelector('#orc-stats')?.textContent ?? ''))), 'the panel names the key');
    await page.keyboard.down('ArrowRight');
    assert.ok(await until(() => page.evaluate(() => window.orcStats().fps > 0)));
    await new Promise((r) => { setTimeout(r, 300); });
    await page.keyboard.up('ArrowRight');
    await new Promise((r) => { setTimeout(r, 1300); });
    await page.keyboard.press('F8');
    assert.ok(await until(async () => /Kept as mark-1\. F8 again/.test(await toast())), await toast());
    // the line opens, its letters reach no game, and the game stands still
    await page.keyboard.press('F8');
    assert.ok(await until(() => page.locator('#mark input').isVisible()));
    await page.keyboard.type('add left: r, a, d');
    assert.equal(await page.locator('#mark input').inputValue(), 'add left: r, a, d');
    await page.keyboard.press('Enter');
    assert.ok(await until(async () => /mark-1: “add left: r, a, d”/.test(await toast())), await toast());
    for (const f of ['mark-1.play', 'mark-1.json', 'mark-1.jpg']) assert.ok(has(f), f);
    const play = g.read('.orc/marks/mark-1.play').toString(), head = JSON.parse(g.read('.orc/marks/mark-1.json').toString());
    assert.match(play, /^# mark-1, kept with F8 on [\d-]+ [\d:]+ UTC: add left: r, a, d\. The last seconds begin at step 0 of \d+\.\nseed 1\nlevel low\n/);
    assert.match(play, /\nhold right \d+\n/);
    assert.equal(head.numbers.steps, head.step);
    assert.ok(head.sums.length >= 1 && head.pictures.many > 0, JSON.stringify(head.pictures));
    assert.equal(g.read('.orc/marks/mark-1.jpg').readUInt16BE(0), 0xffd8, 'a JPEG');
    // another page, or a stranger without the page's own address, puts nothing there
    const bare = await fetch(`${o.url}orc-mark`, { method: 'POST', body: 'x' });
    assert.equal(bare.status, 405);
    assert.equal((await fetch(`${o.url}orc-mark`, { method: 'POST', headers: { origin: 'http://example.com' }, body: 'x' })).status, 403);
    assert.match(await (await fetch(`${o.url}orc-mark`, { method: 'POST', headers: { origin: new URL(o.url).origin }, body: 'x' })).text(), /no mark/);

    // it falls, and the step is kept without anybody's pressing a key
    await page.keyboard.press('KeyK');
    assert.ok(await until(async () => /kept as mark-2/.test(await page.locator('#stop').innerText())), await page.locator('#stop').innerText());

    const list = (await g.orc('marks', '--json')).json;
    assert.deepEqual(list.marks.map((m) => [m.name, m.note, !!m.fell]), [['mark-2', '', true], ['mark-1', 'add left: r, a, d', false]]);
    const again = (await g.orc('marks', 'mark-1', '--json'));
    assert.equal(again.code, 0, JSON.stringify(again.json.problems));
    assert.equal(again.json.again.parts, null);
    assert.equal(again.json.again.steps, head.step);
    assert.equal(again.json.again.held, head.sums.length);
    const fell = (await g.orc('marks', 'mark-2')).text;
    assert.match(fell, /again: +this very build falls at the same step, \d+: .*an index past the end of a list/);

    // other rules: said, and from which second on
    fs.writeFileSync(g.file('game/game.blood'), g.read('game/game.blood').toString().replace('g.x += 0.0625', 'g.x += 0.0620'));
    const other = (await g.orc('marks', 'mark-1', '--json')).json;
    assert.equal(other.verdict, 'pass');
    assert.equal(other.again.parts.name, 'x');
    assert.equal(other.again.parts.step, 60);
    assert.match(other.hints[0].fix, /--as-played/);
    const kept = (await g.orc('marks', 'mark-1', '--as-played', '--json')).json;
    assert.equal(kept.again.parts, null, JSON.stringify(kept.again));
    // every command that takes a play takes a mark
    const watched = (await g.orc('play', 'mark-1', '--as-played', '--watch', 'x', '--json')).json;
    assert.equal(watched.plays[0].steps, head.step);
    assert.equal(watched.plays[0].numbers.x, head.numbers.x);
    assert.ok(says((await g.orc('play', '--as-played', '--auto', '--json')).json, null, /goes with one mark/));
    const seen = (await g.orc('see', 'mark-1', '--as-played', '--at', '-10', '--size', '64x64', '--json')).json;
    assert.equal(seen.verdict, 'pass', JSON.stringify(seen.problems));
    assert.equal(seen.step, head.step - 10);

    assert.equal((await g.orc('marks', '--forget', 'mark-1', '--json')).code, 0);
    assert.ok(!has('mark-1.play') && !has('mark-1.jpg') && has('mark-2.play'));
    assert.equal(fs.readdirSync(g.file('.orc/marks/builds')).length, 1, 'mark-2 still needs its build');
    await g.orc('marks', '--forget', 'mark-2', '--json');
    assert.equal(fs.readdirSync(g.file('.orc/marks/builds')).length, 0);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('without ?stats there is no key, and a game that has F8 for itself keeps it', async () => {
  const g = game(({ swap }) => swap('game/game.blood', '{"name": "left", "keys": ["ArrowLeft", "KeyA"]}', '{"name": "left", "keys": ["F8"]}')), browser = await launch(), o = await open(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), loaded = [];
    page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
    await page.goto(o.url);
    assert.ok(await until(() => page.evaluate(() => window.orcTook?.between > 0)));
    assert.ok(!loaded.includes('/marks.js'), 'nobody else loads a line of it');
    await page.goto(`${o.url}?stats`);
    assert.ok(await until(() => page.evaluate(() => (document.querySelector('#orc-stats')?.textContent ?? '') !== '')));
    assert.ok(!/F8/.test(await page.locator('#orc-stats').textContent()));
    await page.keyboard.press('F8', { delay: 300 });
    await new Promise((r) => { setTimeout(r, 400); });
    assert.ok(!fs.existsSync(g.file('.orc/marks')));
  } finally { await browser.close(); await o.end(); g.end(); }
});
