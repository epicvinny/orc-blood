// What a game keeps between two visits: the page's keeper with a store and a game that are stand-ins, and then the real page
// with the kit's own way of saving, written into the test game by hand.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import zlib from 'node:zlib';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { build } from '../lib/project.mjs';
import { Game, GameError, MOST_SAVE, lacks, readAbout } from '../web/game.js';
import { MOST_LINK, isLink, makeLink, readLink } from '../web/link.js';
import { Keeper, checkSum, unwrapped, wrapped } from '../web/saves.js';
import { game } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const KEY = 'orc save square', ASIDE = `${KEY} refused`, TRYING = `${KEY} trying`, STRIKES = `${KEY} strikes`, SLOTS = [`${KEY} a`, `${KEY} b`], BEFORE = `${KEY} before`;
/** A store's things with the save itself under KEY, whichever of the two copies it is in. */
const flat = (all) => { const rest = Object.fromEntries(Object.entries(all).filter(([k]) => !SLOTS.includes(k))), best = SLOTS.map((k) => unwrapped(all[k])).filter(Boolean).sort((a, b) => b.n - a.n)[0]; return best && !(KEY in rest) ? { ...rest, [KEY]: best.text } : rest; };

// --- the keeper alone ---
/** A store in memory. `room`: so many letters fit. */
const shelf = (all = {}, room = Infinity) => ({
  all,
  getItem: (k) => all[k] ?? null,
  setItem(k, v) { const size = Object.entries({ ...all, [k]: v }).reduce((n, [a, b]) => n + a.length + b.length, 0); if (size > room) throw new DOMException('full', 'QuotaExceededError'); all[k] = v; },
  removeItem(k) { delete all[k]; },
});
/** A game that takes what begins with "good". */
const toy = (more = {}) => ({ i: { dead: null }, steps: 0, text: '', freed: 0, got: [], load(t) { this.got.push(t); return t.startsWith('good'); }, save() { return { text: this.text }; }, free() { this.freed += 1; }, ...more });
const visit = (store, one = toy()) => { const said = [], fresh = toy(), k = new Keeper('square', { store, say: (t) => said.push(t) }); return { k, said, fresh, one, on: k.begin(one, () => fresh) }; };

test('a page can wait for a fresh game before trying the older save', async () => {
  const store = shelf({ [SLOTS[0]]: wrapped(7, 'good 7'), [SLOTS[1]]: wrapped(8, 'bad 8') });
  const first = toy(), fresh = toy(), keeper = new Keeper('square', { store });
  assert.equal(await keeper.begin(first, async () => fresh), fresh);
  assert.deepEqual(first.got, ['bad 8']);
  assert.equal(first.freed, 1);
  assert.deepEqual(fresh.got, ['good 7']);
});

test('a good save is given once, and written again only when it changed, once a second or at once', () => {
  const store = shelf({ [KEY]: 'good 1' }), { k, on, one, said } = visit(store);
  assert.ok(on === one && one.got.join() === 'good 1' && !said.length);
  assert.deepEqual(flat(store.all), { [KEY]: 'good 1' });
  one.text = 'good 2';
  k.keep(one, 5000);
  assert.equal(flat(store.all)[KEY], 'good 1', 'not before its first step');
  one.steps = 1;
  k.keep(one, 5000);
  assert.equal(flat(store.all)[KEY], 'good 2');
  one.text = 'good 3';
  k.keep(one, 5999);
  assert.equal(flat(store.all)[KEY], 'good 2');
  k.keep(one, 5999, true);
  assert.equal(flat(store.all)[KEY], 'good 3');
  one.text = '';
  k.keep(one, 9000);
  assert.equal(flat(store.all)[KEY], 'good 3', 'nothing to keep is no reason to forget');
  store.setItem = () => assert.fail('the same again is not written');
  one.text = 'good 3';
  k.keep(one, 12000);
});
test('a save that is refused or stops the game is kept aside, and a new game begins that hears nothing of it', () => {
  for (const [load, why, freed] of [[() => false, /broken, or newer/, 1], [function trap() { this.i.dead = true; throw new GameError('the game stopped inside orc_load: a trap'); }, /inside orc_load/, 0]]) {
    const store = shelf({ [KEY]: 'bad' }), one = toy({ load }), { on, fresh, said } = visit(store, one);
    assert.ok(on === fresh && !fresh.got.length);
    assert.equal(one.freed, freed);
    assert.deepEqual(flat(store.all), { [ASIDE]: 'bad' });
    assert.ok(said.length === 1 && why.test(said[0]) && said[0].includes(ASIDE), said.join());
  }
});
test('far too much is taken away and not copied, and a nearly full store has room for what is put aside', () => {
  const long = 'x'.repeat(MOST_SAVE + 1), a = shelf({ [KEY]: long });
  visit(a);
  assert.deepEqual(flat(a.all), {});
  const wide = shelf({ [KEY]: '字'.repeat(70000) });
  visit(wide);
  assert.deepEqual(flat(wide.all), {}, 'the limit is in bytes');
  // room for one of them and not for two
  const b = shelf({ [KEY]: 'bad'.repeat(100) }, KEY.length + 300 + 20);
  visit(b);
  assert.deepEqual(Object.keys(b.all), [ASIDE]);
});
test('a game that stops soon after its save: once is chance, twice in a row puts it aside', () => {
  const store = shelf({ [KEY]: 'good' });
  for (const strikes of ['1', '2']) {
    const { k, one } = visit(store);
    assert.equal(one.got.length, 1);
    k.stopped(599);
    assert.equal(store.all[STRIKES], strikes);
  }
  const { on, one, k } = visit(store);
  assert.ok(on === one && !one.got.length);
  assert.deepEqual(flat(store.all), { [ASIDE]: 'good' });
  // ten good seconds without it: it was the save
  one.steps = 600;
  one.text = 'good new';
  k.keep(one, 1);
  k.stopped(700);
  assert.deepEqual(flat(store.all), { [ASIDE]: 'good', [KEY]: 'good new' });
});
test('ten good seconds clear a strike, and what stops later blames nobody', () => {
  const store = shelf({ [KEY]: 'good', [STRIKES]: '1' }), { k, one } = visit(store);
  one.steps = 600;
  k.keep(one, 1);
  k.stopped(600);
  assert.deepEqual(flat(store.all), { [KEY]: 'good' });
});
test('a game that stops without the save too: it wasn\'t the save, and it comes back', () => {
  const store = shelf({ [KEY]: 'good', [STRIKES]: '2' }), { k, one } = visit(store);
  one.steps = 5;
  one.text = 'a beginning';
  k.keep(one, 1);
  k.stopped(5);
  assert.deepEqual(flat(store.all), { [KEY]: 'good' });
});
test('a page that was ended inside the game leaves its mark, and twice puts the save aside', () => {
  const store = shelf({ [KEY]: 'good' });
  let marked = null;
  visit(store, toy({ load() { marked = store.all[TRYING]; return true; } })).k.enter();
  assert.equal(marked, '1', 'while the save is read');
  assert.equal(store.all[TRYING], '1');
  const { k, one } = visit(store);
  assert.ok(one.got.length === 1 && store.all[STRIKES] === '1' && !(TRYING in store.all));
  k.enter();
  visit(store);
  assert.deepEqual(flat(store.all), { [ASIDE]: 'good' });
  // a healthy one leaves none, and neither does one without a save
  const well = shelf({ [KEY]: 'good' }), v = visit(well);
  v.k.enter();
  v.k.leave();
  assert.deepEqual(flat(well.all), { [KEY]: 'good' });
  const none = shelf();
  visit(none).k.enter();
  assert.deepEqual(flat(none.all), {});
});
test('strikes that somebody else wrote count for nothing', () => {
  for (const odd of ['3', '-1', '1.5', 'x', '', '99999999999', '02']) assert.equal(visit(shelf({ [KEY]: 'good', [STRIKES]: odd })).one.got.length, 1, odd);
});
test('no store, one that throws at everything and one that is full: the game plays, and the console is told once', () => {
  const boom = () => { throw new DOMException('no', 'SecurityError'); };
  for (const store of [null, { getItem: boom, setItem: boom, removeItem: boom }, shelf({}, 10)]) {
    const { k, one, on, said } = visit(store);
    assert.ok(on === one && !one.got.length);
    Object.assign(one, { steps: 1, text: 'good 1' });
    for (const at of [2000, 4000]) k.keep(one, at);
    k.stopped(1);
    assert.ok(said.length === 1 && /no room/.test(said[0]), said.join());
  }
});
test('a save that the game can\'t write leaves the older one', () => {
  const store = shelf({ [KEY]: 'good 1' }), { k, one, said } = visit(store, toy({ save: () => ({ wrong: 'the number best is infinite or none at all' }) }));
  one.steps = 1;
  for (const at of [2000, 4000]) k.keep(one, at);
  assert.equal(flat(store.all)[KEY], 'good 1');
  assert.ok(said.length === 1 && /best/.test(said[0]));
});

test('it says whether all of the progress is really in the store', () => {
  const store = shelf({}, 48), { k, one } = visit(store);
  assert.equal(k.keep(one, 1000, true), false, 'before the first step there is nothing');
  Object.assign(one, { steps: 1, text: 'good 1' });
  assert.equal(k.keep(one, 2000, true), true);
  assert.equal(k.keep(one, 2100, true), true, 'nothing new since');
  one.text = 'good but too long';
  assert.equal(k.keep(one, 3000, true), false, 'no room for the new one');
  assert.equal(k.keep(one, 4000, true), false, 'and still none');
  one.save = () => ({ wrong: 'the number best is infinite or none at all' });
  assert.equal(k.keep(one, 5000, true), false);
});
test('two copies by turns: whatever becomes of one writing, the progress is there', () => {
  const store = shelf(), { k, one } = visit(store);
  for (let n = 1; n <= 4; n++) { Object.assign(one, { steps: n, text: `good ${n}` }); k.keep(one, n * 2000); }
  assert.deepEqual(Object.keys(store.all).sort(), SLOTS);
  assert.deepEqual(SLOTS.map((key) => unwrapped(store.all[key]).text).sort(), ['good 3', 'good 4']);
  const [last, whole] = ['good 4', 'good 3'].map((text) => SLOTS.find((key) => unwrapped(store.all[key]).text === text));
  const good = store.all[last];
  for (const bad of [good.slice(0, -1), good.slice(0, 20), '', 'x', good.replace('good 4', 'good 5'), good.replace(/ 4 /, ' 5000 x '), `${good}\n`]) {
    const v = visit(shelf({ ...store.all, [last]: bad }));
    assert.deepEqual(v.one.got, ['good 3'], JSON.stringify(bad));
    assert.ok(v.said.length === 1 && /one of the two copies/.test(v.said[0]), v.said.join());
    // and the next writing takes the broken one's place
    Object.assign(v.one, { steps: 1, text: 'good 6' });
    v.k.keep(v.one, 9000);
    assert.equal(v.k.copies().length, 2);
    assert.equal(v.k.copies()[0].text, 'good 6');
  }
  const both = shelf({ [last]: 'x', [whole]: 'y' }), v = visit(both);
  assert.ok(v.on === v.one && !v.one.got.length);
  assert.ok([ASIDE] in both.all, 'and what was there lies aside');
});
test('the check sum is CRC-32, over the bytes', () => {
  assert.equal(checkSum('123456789'), 'cbf43926');
  assert.equal(checkSum('字 é'), zlib.crc32(Buffer.from('字 é')).toString(16).padStart(8, '0'));
});
test('a save from before there were two copies: read as it is, and its place is cleared only when there are two whole ones', () => {
  const store = shelf({ [KEY]: 'good old' }), { k, one } = visit(store), order = [], real = store.setItem;
  assert.deepEqual(one.got, ['good old']);
  assert.deepEqual(store.all, { [KEY]: 'good old' }, 'reading changes nothing');
  store.setItem = function set(key, v) { order.push([key, KEY in store.all]); real.call(this, key, v); };
  Object.assign(one, { steps: 1, text: 'good new' });
  k.keep(one, 2000);
  assert.deepEqual(order, [[SLOTS[0], true], [SLOTS[1], true]]);
  assert.deepEqual(k.copies().map((c) => c.text), ['good new', 'good old']);
  assert.ok(!(KEY in store.all));
  // an old page that is still open somewhere writes there again: that is later, and this page steps back
  store.all[KEY] = 'good later';
  one.text = 'good mine';
  k.keep(one, 4000);
  assert.ok(k.gone && store.all[KEY] === 'good later');
  assert.deepEqual(visit(store).one.got, ['good later']);
});
test('room for one copy and not for two: it is kept as when there was only one', () => {
  const text = `good ${'x'.repeat(300)}`, store = shelf({ [KEY]: text }, 420), { k, one, said } = visit(store);
  for (let n = 1; n < 4; n++) { Object.assign(one, { steps: n, text: `${text}${n}` }); k.keep(one, n * 2000); assert.equal(flat(store.all)[KEY], `${text}${n}`); }
  assert.deepEqual(said, []);
});
test('what the store refuses is held for as long as the page is there', () => {
  const held = new Map(), one = toy({ steps: 1, text: 'good 1' });
  new Keeper('square', { store: null, held }).keep(one, 2000);
  const next = toy();
  new Keeper('square', { store: null, held }).begin(next, () => assert.fail('no other game'));
  assert.deepEqual(next.got, ['good 1']);
});
test('of two tabs only one writes: the other sees it and stops', () => {
  const store = shelf({ [KEY]: 'good 0' }), away = [], tab = (name) => { const one = toy(), k = new Keeper('square', { store, away: () => away.push(name) }); k.begin(one, () => toy()); return { k, one, plays: (text, at) => { one.steps += 1; one.text = text; k.keep(one, at); } }; };
  const [a, b] = [tab('a'), tab('b')];
  a.plays('good 0', 1000);
  assert.equal(b.k.look(), false, 'only what is new is written');
  a.plays('good a', 3000);
  b.plays('good b', 3000);
  assert.deepEqual([away, a.k.copies()[0].text], [['b'], 'good a']);
  b.plays('good b2', 9000);
  a.plays('good a2', 9000);
  assert.deepEqual([away, a.k.copies()[0].text], [['b'], 'good a2'], 'told once, and never written over');
  const c = tab('c');
  assert.deepEqual(c.one.got, ['good a2']);
  c.plays('good c', 11000);
  assert.equal(a.k.look(), true);
  assert.deepEqual(away, ['b', 'a']);
});
test('a newest save that the game refuses: the one before is tried, and the other lies aside', () => {
  const store = shelf({ [SLOTS[0]]: wrapped(7, 'good 7'), [SLOTS[1]]: wrapped(8, 'bad 8') }), one = toy(), { k, fresh, on } = visit(store, one);
  assert.ok(on === fresh && fresh.got.join() === 'good 7');
  assert.deepEqual(flat(store.all), { [ASIDE]: 'bad 8', [KEY]: 'good 7' });
  assert.equal(k.look(), false);
});
test('taking progress over: the player\'s own stays beside it, and the two can be changed back', () => {
  const store = shelf({ [KEY]: 'good mine', [STRIKES]: '1' }), k = new Keeper('square', { store });
  assert.equal(k.hasBefore(), false);
  assert.ok(k.takeOver('good theirs') && k.hasBefore());
  assert.deepEqual(flat(store.all), { [BEFORE]: 'good mine', [KEY]: 'good theirs' });
  assert.ok(k.back());
  assert.deepEqual(flat(store.all), { [BEFORE]: 'good theirs', [KEY]: 'good mine' });
  // without room for both nothing is touched
  const small = shelf({ [KEY]: 'good mine' }, 40);
  assert.equal(new Keeper('square', { store: small }).takeOver('good theirs'), false);
  assert.deepEqual(small.all, { [KEY]: 'good mine' });
  // one from earlier that lies beside stays there when there is no room for another change
  const tight = shelf({ [SLOTS[0]]: wrapped(1, 'good mine'), [BEFORE]: 'good older' }, 134), k1 = new Keeper('square', { store: tight });
  assert.equal(k1.takeOver(`good ${'t'.repeat(60)}`), false);
  assert.deepEqual(flat(tight.all), { [KEY]: 'good mine', [BEFORE]: 'good older' });
  assert.equal(k1.back(), true, 'and that one still fits');
  // and what only this page holds, because the store takes nothing, is still held
  const held = new Map([[KEY, 'good mine']]), k2 = new Keeper('square', { store: null, held });
  assert.equal(k2.takeOver('good theirs'), false);
  assert.deepEqual([...held], [[KEY, 'good mine']]);
});

test('a good save never makes room for one that was refused', () => {
  const good = `good ${'g'.repeat(100)}`, bad = `bad ${'b'.repeat(100)}`, slot = wrapped(7, good);
  // room for the good copy and the refused one in its old place, and not for a word more
  const store = shelf({ [SLOTS[0]]: slot, [KEY]: bad }), room = Object.entries(store.all).reduce((n, [a, b]) => n + a.length + b.length, 0);
  const full = shelf({ ...store.all }, room), { k, fresh } = visit(full);
  assert.deepEqual(fresh.got, [good]);
  assert.equal(full.all[SLOTS[0]], slot, 'it wasn\'t even touched');
  assert.ok(!(KEY in full.all) && !k.elsewhere());
  Object.assign(fresh, { steps: 1, text: good });
  assert.equal(k.keep(fresh, 2000, true), true, 'nothing new, and all of it is there');
});
test('an old save in a store with room for one more of the same, and not for a longer one: the longer one still gets in', () => {
  const old = `good ${'o'.repeat(95)}`, next = `good ${'n'.repeat(130)}`, store = shelf({ [KEY]: old }, 260), { k, one } = visit(store);
  Object.assign(one, { steps: 1, text: next });
  assert.equal(k.keep(one, 2000, true), true);
  assert.equal(flat(store.all)[KEY], next);
});
test('one that fits nowhere: the old save stays, and nobody is told of another tab', () => {
  const old = `good ${'o'.repeat(95)}`, all = [];
  for (const [room, had] of [[260, { [KEY]: old }], [190, { [KEY]: old }], [260, { [SLOTS[0]]: wrapped(4, old) }], [140, { [SLOTS[0]]: wrapped(4, old) }]]) {
    const store = shelf({ ...had }, room), away = [], one = toy(), k = new Keeper('square', { store, away: () => away.push(1) });
    k.begin(one, () => assert.fail('no other game'));
    Object.assign(one, { steps: 1, text: `good ${'n'.repeat(400)}` });
    for (const at of [2000, 4000, 6000]) assert.equal(k.keep(one, at), false);
    assert.deepEqual([flat(store.all)[KEY], away.length, k.gone], [old, 0, false], `room for ${room}`);
    one.text = 'good and short';
    assert.equal(k.keep(one, 8000), true, 'and what fits again is kept');
    all.push(flat(store.all)[KEY]);
  }
  assert.deepEqual([...new Set(all)], ['good and short']);
});
test('a game that stops without its save too doesn\'t bring that back over what another tab kept meanwhile', () => {
  const store = shelf({ [KEY]: 'good', [STRIKES]: '2' }), { k, one } = visit(store), other = new Keeper('square', { store }), theirs = toy({ steps: 1, text: 'good theirs' });
  other.begin(theirs, () => toy());
  other.keep(theirs, 1000, true);
  one.steps = 5;
  k.stopped(5);
  assert.deepEqual(flat(store.all), { [ASIDE]: 'good', [KEY]: 'good theirs' });
});

// --- progress as a link ---
const HREF = 'https://example.com/play/?level=low#x', sealed = (bytes) => `#save=${zlib.gzipSync(bytes).toString('base64url')}`;
test('a link gives back exactly what went in, holds only the place of the game, and is for this game alone', async () => {
  for (const text of ['a', 'orc-save 1 2\nname Grom Hellscream 字 é\nend 1\n', 'x'.repeat(MOST_SAVE)]) {
    const link = await makeLink('square', text, HREF), at = new URL(link);
    assert.equal(`${at.origin}${at.pathname}${at.search}`, 'https://example.com/play/');
    assert.match(at.hash, /^#save=[A-Za-z0-9_-]+$/);
    assert.ok(isLink(at.hash));
    assert.equal(await readLink('square', at.hash), text);
    assert.equal(await readLink('squares', at.hash), null, 'another game');
  }
  let odd = '';
  for (let i = 0, x = 7; i < 40000; i++) { x = (x * 48271) % 2147483647; odd += String.fromCharCode(33 + x % 90); }
  assert.equal(await makeLink('square', odd, HREF), null, 'too long for a link');
});
test('a link from a stranger: broken, huge, or packed so that it would fill the memory', async () => {
  const good = new URL(await makeLink('square', 'orc-save 1 1\nlevel 3\nend 1\n', HREF)).hash, data = good.slice(6);
  const bad = ['#save=', '#save', '#', '', '#part0', `#save=${'A'.repeat(MOST_LINK + 1)}`, `#save=${'A'.repeat(1000)}`, `${good}A`, `${good}=`, `${good} `, `${good}%00`, good.toUpperCase(), sealed(''), sealed('square'), sealed('square\n'), sealed('\nx'), sealed(Buffer.from([...Buffer.from('square\n'), 0xff, 0xfe])), sealed(`square\n${'x'.repeat(MOST_SAVE + 60)}`), `#save=${Buffer.from('square\nplain').toString('base64url')}`];
  for (let i = 0; i < data.length; i++) bad.push(`#save=${data.slice(0, i)}`);
  for (const hash of bad) assert.equal(await readLink('square', hash), null, hash.slice(0, 80));
  // one sign changed anywhere: refused, or the very same save, for a few bits of gzip's head mean nothing
  for (let i = 0; i < data.length; i++) for (const c of ['A', '_', '9']) { const got = await readLink('square', `#save=${data.slice(0, i)}${c}${data.slice(i + 1)}`); assert.ok(got === null || got === 'orc-save 1 1\nlevel 3\nend 1\n', `${i} ${c}: ${got}`); }
  const bomb = zlib.gzipSync(Buffer.alloc(20e6, 97)).toString('base64url');
  assert.ok(bomb.length < MOST_LINK);
  const before = process.memoryUsage().arrayBuffers;
  assert.equal(await readLink('square', `#save=${bomb}`), null);
  assert.ok(process.memoryUsage().arrayBuffers - before < 8e6, 'and it was not unpacked to its end');
});
test('a game that wants a link has to save', () => {
  const about = (more) => readAbout({ has: () => true, text: () => JSON.stringify({ name: 'A', mouse: 'none', actions: [], ...more }) });
  assert.equal(about({ saves: 'a', link: true }).link, true);
  assert.equal(about({ saves: 'a' }).link, undefined);
  assert.throws(() => about({ link: true }), /keeps none/);
  assert.throws(() => about({ saves: 'a', link: 'yes' }), /form of the contract/);
});

test('bad text and too many bytes are refused in both directions', () => {
  const g = Object.create(Game.prototype);
  g.about = { saves: 'square' };
  let n = 1, freed = 0;
  g.i = { alloc: () => 1, call: (name) => name === 'blood_free' ? ++freed : n, bytes: () => Uint8Array.of(255) };
  assert.match(g.save().wrong, /UTF-8/);
  n = MOST_SAVE + 1;
  assert.ok(g.save().wrong);
  assert.equal(freed, 2);
  assert.equal(g.load('字'.repeat(70000)), false);
  assert.equal(g.load('\ud800'), false);
});

// --- the real page ---
const until = async (what, long = 20000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
const running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); });
async function serve(g) {
  const c = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'open', '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  running.add(c);
  let out = '';
  const over = new Promise((done) => { c.on('close', () => { running.delete(c); done(); }); });
  const { url } = await new Promise((done, fail) => { c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out)); } catch { /* not all of it yet */ } }); over.then(() => fail(Error(out))); });
  return { url, end: () => { interrupt(c); return over; } };
}
/** Goes right: `mark` grows with each step. The save is `mark=N` and one of the words that make it misbehave. */
const EXPORTS = `
@export("orc_save")
pub fn c_save(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let text = if g.mark > 0 { "mark=\${g.mark}" } else { "" }
    std.hot.box_put(h, move g)
    copy_out(mut out, text)
}
@export("orc_load")
pub fn c_load(h: u64, bytes: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let taken: u32 = 0
    if (try std.text.from_utf8_slice(bytes)) is .Ok(text) {
        if text == "trap" { g.mark = g.wants[7].len().to_u32() }
        if text == "half" { g.mark = 77 }
        if text == "late" { g.late = true ; taken = 1 }
        if text == "hang" { g.hang = true ; taken = 1 }
        if text.starts_with("mark=") {
            let parsed: Option<u64> = try std.num.parse_u64(text[5..text.len()].clone())
            if parsed is .Some(n) { g.mark = n.to_u32() ; taken = 1 }
        }
    }
    std.hot.box_put(h, move g)
    taken
}
`;
const saver = (more = () => {}) => game((o) => {
  const { swap } = o;
  swap('game/game.blood', '{"name": "Test square",', '{"name": "Test square", "saves": "square",');
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub mark: u32 = 0\n    pub late: bool = false\n    pub hang: bool = false\n');
  swap('game/game.blood', 'if held & RIGHT != 0 { g.x += 0.0625 }', 'if held & RIGHT != 0 { g.mark += 1 }\n    if g.late { g.over = g.wants[7].len().to_u32() }\n    while g.hang { g.steps = (g.steps + 1) % 1000 }');
  swap('game/web.blood', 'place ${g.x}', 'mark ${g.mark}');
  swap('game/web.blood', '\n    6\n}', `\n    6\n}\n${EXPORTS}`);
  more(o);
});
const stored = async (page) => flat(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))));
const mark = (page) => page.evaluate(() => (document.querySelector('#loading') ? NaN : Number(/mark (\d+)/.exec(document.querySelector('#words').innerText)?.[1] ?? NaN))).catch(() => NaN);
const press = async (page, until_) => { await page.keyboard.down('ArrowRight'); assert.ok(await until(async () => await mark(page) >= until_), 'it goes on'); await page.keyboard.up('ArrowRight'); await new Promise((r) => { setTimeout(r, 100); }); return mark(page); };

test('a real page: kept, there again after a reload, and written at once when it is hidden or left; ?seed= and ?tool pass it by', async () => {
  const g = saver(), browser = await launch(), o = await serve(g);
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 180 } }), page = await context.newPage(), wrong = [];
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(o.url);
    assert.ok(await until(async () => await mark(page) === 0));
    assert.deepEqual(await stored(page), {}, 'nothing to keep, nothing written');
    const first = await press(page, 3);
    assert.ok(await until(async () => (await stored(page))[KEY] === `mark=${first}`), JSON.stringify(await stored(page)));
    await page.reload();
    assert.ok(await until(async () => await mark(page) === first), 'it is there again');
    // no second goes by between the change and the end of the visit
    const hidden = await page.evaluate(async (key) => {
      dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
      const words = () => Number(/mark (\d+)/.exec(document.querySelector('#words').innerText)[1]), from = words();
      while (words() < from + 3) await new Promise((r) => { requestAnimationFrame(r); });
      dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
      for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); });
      const real = Storage.prototype.setItem, writes = [];
      Storage.prototype.setItem = function set(k, v) { if (/ [ab]$/.test(k) && k.startsWith(key)) writes.push(v); real.call(this, k, v); };
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      Storage.prototype.setItem = real;
      return { all: Object.fromEntries(Object.entries(localStorage)), mark: words(), writes: writes.length };
    }, KEY);
    assert.equal(flat(hidden.all)[KEY], `mark=${hidden.mark}`);
    await page.reload();
    assert.ok(await until(async () => await mark(page) === hidden.mark));
    const last = await press(page, hidden.mark + 3);
    await page.goto('about:blank');
    for (const [query, is] of [['?seed=7', 0], ['', last]]) {
      await page.goto(o.url + query);
      assert.ok(await until(async () => await mark(page) === is), `${query || 'without a seed'}: ${await mark(page)} and not ${is}`);
    }
    await page.goto(`${o.url}?seed=7`);
    assert.ok(await until(async () => await mark(page) === 0));
    await press(page, 3);
    await page.goto(`${o.url}?tool`);
    const tool = await page.evaluate(async () => { const orc = await window.orc; await orc.draw(); return document.querySelector('#words').innerText; });
    assert.match(tool, /mark 0/);
    assert.deepEqual(await stored(page), { [KEY]: `mark=${last}` }, 'neither of them writes');
    assert.deepEqual(wrong, []);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a real page: whatever lies in the store, a game begins', async () => {
  const g = saver(), browser = await launch(), o = await serve(g);
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 180 } }), page = await context.newPage();
    const lies = async (what) => { await page.goto(`${o.url}?seed=1`); await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [KEY, what]); }, comes = async (what) => { await lies(what); await page.goto(o.url); };
    for (const bad of ['trap', 'half', '', 'x', '\u0000', 'mark', '{"mark":5}', 'orc-save 1 1\nend 0\n']) {
      await comes(bad);
      assert.ok(await until(async () => await mark(page) === 0), JSON.stringify(bad));
      assert.ok(await page.locator('#stop').isHidden());
      assert.equal((await stored(page))[ASIDE], bad);
      await press(page, 2);
    }
    // some browsers let another page of the address write as much as this
    await comes('x'.repeat(4.5e6));
    assert.ok(await until(async () => await mark(page) === 0));
    assert.deepEqual(await stored(page), {});
    // it is taken and stops the game a moment later: the third visit is without it
    await comes('late');
    for (const visits of [1, 2]) {
      assert.ok(await until(async () => /stopped/.test(await page.locator('#stop').innerText())), `visit ${visits}`);
      await page.goto(o.url);
    }
    assert.ok(await until(async () => await mark(page) === 0));
    assert.equal((await stored(page))[ASIDE], 'late');
    // a file that doesn't come is the line's fault: the save stays, however often
    await context.route('**/colours.txt', (r) => r.abort());
    await comes('late');
    for (const visits of [1, 2, 3]) {
      assert.ok(await until(async () => /stopped/.test(await page.locator('#stop').innerText())), `visit ${visits}`);
      assert.deepEqual(await stored(page), { [KEY]: 'late' });
      await page.goto(o.url);
    }
    await context.unroute('**/colours.txt');
    // it never comes back: the page has to be ended from outside, as a browser does it
    await lies('hang');
    await page.close();
    for (let visits = 0; visits < 2; visits++) {
      const own = await context.newPage(), line = await context.newCDPSession(own), gone = new Promise((done) => { own.once('crash', done); });
      own.goto(o.url).catch(() => {});
      const silent = () => Promise.race([own.evaluate(() => false).catch(() => false), new Promise((r) => { setTimeout(r, 5000, true); })]);
      assert.ok(await until(silent, 40000), 'it answers nobody any more');
      line.send('Page.crash').catch(() => {});
      await gone;
      await own.close();
    }
    const last = await context.newPage();
    await last.goto(o.url);
    assert.ok(await until(async () => await mark(last) === 0), JSON.stringify(await stored(last).catch(String)));
    assert.equal((await stored(last))[ASIDE], 'hang');
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a real page: a store that refuses everything stops nothing, and a game that doesn\'t save leaves it alone', async () => {
  const [g, plain] = [saver(), game()], browser = await launch(), [o, p] = [await serve(g), await serve(plain)];
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
    await page.goto(o.url);
    assert.ok(await until(async () => await mark(page) === 0));
    await press(page, 3);
    await new Promise((r) => { setTimeout(r, 1200); });
    assert.ok(await page.locator('#stop').isHidden());
    const other = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await other.addInitScript(() => { window.touched = []; for (const f of ['getItem', 'setItem', 'removeItem']) { const real = Storage.prototype[f]; Storage.prototype[f] = function own(...a) { window.touched.push(a[0]); return real.apply(this, a); }; } });
    await other.goto(p.url);
    assert.ok(await until(() => other.evaluate(() => !document.querySelector('#loading'))));
    await new Promise((r) => { setTimeout(r, 1200); });
    await other.evaluate(() => { dispatchEvent(new Event('pagehide')); });
    assert.deepEqual(await other.evaluate(() => window.touched.filter((k) => k.startsWith('orc save'))), []);
  } finally { await browser.close(); await o.end(); await p.end(); g.end(); plain.end(); }
});

test('a real page: a second tab that plays on stops the first, and one click goes on there with everything', async () => {
  const g = saver(), browser = await launch(), o = await serve(g);
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 180 } }), a = await context.newPage();
    await a.goto(o.url);
    assert.ok(await until(async () => await mark(a) === 0));
    const first = await press(a, 3);
    assert.ok(await until(async () => (await stored(a))[KEY] === `mark=${first}`));
    const b = await context.newPage();
    await b.goto(o.url);
    assert.ok(await until(async () => await mark(b) === first));
    assert.ok(await a.locator('#stop').isHidden(), 'only looking on in another tab stops nobody');
    const second = await press(b, first + 5);
    assert.ok(await until(() => a.locator('#stop').isVisible()));
    assert.match(await a.locator('#stop').innerText(), /goes on in another tab/);
    assert.ok(await until(async () => (await stored(b))[KEY] === `mark=${second}`));
    await a.getByText('Go on here').click();
    assert.ok(await until(async () => await mark(a) === second), String(await mark(a)));
    await press(a, second + 3);
    assert.ok(await until(() => b.locator('#stop').isVisible()));
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a real page: progress as a link, to look at or to take over, and no link does any harm', async () => {
  const g = saver(({ swap }) => swap('game/game.blood', '"saves": "square",', '"saves": "square", "link": true,')), browser = await launch(), o = await serve(g);
  try {
    const context = await browser.newContext({ viewport: { width: 640, height: 480 } }), page = await context.newPage(), wrong = [], asked = [];
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(o.url);
    assert.ok(await until(async () => await mark(page) === 0));
    const share = page.getByText('Copy progress link'), controls = async () => { await page.locator('#controls').click(); await page.locator('#settings').waitFor(); };
    await controls();
    assert.ok(await until(() => page.getByText('There is no progress to share yet.').isDisabled().catch(() => false)));
    // a pad's directions go past a button that can't be pressed
    const names = await page.evaluate(async () => {
      let down = false;
      navigator.getGamepads = () => [{ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down && i === 13, value: 0 })) }];
      const frame = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }), out = [];
      for (let i = 0; i < 40; i++) { down = true; await frame(); down = false; await frame(); out.push(document.activeElement.textContent); }
      navigator.getGamepads = () => [];
      return out;
    });
    assert.ok(names.includes('Reset defaults') && names.includes('Done') && names.includes('Text size 1×') && !names.includes('There is no progress to share yet.'), names.join());
    await page.getByText('Done', { exact: true }).click();
    const mine = await press(page, 4);
    await controls();
    assert.ok(await until(() => share.isEnabled()));
    await share.click();
    const copied = page.getByText(/^Copied\. Whoever opens the link/);
    assert.ok(await until(() => copied.isVisible()));
    assert.ok(await copied.evaluate((e) => { const r = e.getBoundingClientRect(), p = document.querySelector('#settings').getBoundingClientRect(); return r.top >= p.top && r.bottom <= p.bottom; }), 'it is said where the player looks');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(link.startsWith(`${o.url}#save=`), link);
    // without a clipboard it stands there to be copied by hand
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('no'); }; });
    await share.click();
    assert.ok(await until(async () => await page.getByLabel('Progress link').inputValue() === link));

    // somebody with progress of their own opens it
    const other = await browser.newContext({ viewport: { width: 640, height: 480 } }), p = await other.newPage(), says = () => p.locator('#stop').innerText();
    p.on('pageerror', (e) => wrong.push(String(e)));
    p.on('request', (r) => asked.push(r.url()));
    await p.goto(o.url);
    assert.ok(await until(async () => await mark(p) === 0));
    const theirs = await press(p, mine + 6);
    assert.ok(await until(async () => (await stored(p))[KEY] === `mark=${theirs}`));
    const opens = async (at) => { await p.evaluate((at) => { location.href = at; }, at); assert.ok(await until(async () => await p.locator('#stop button').count() > 0), 'it asks'); assert.equal(await p.evaluate(() => location.hash), ''); };
    await opens(link);
    assert.match(await says(), /somebody’s progress/);
    await p.getByRole('button', { name: 'Look at it' }).click();
    assert.ok(await until(async () => await mark(p) === mine));
    await press(p, mine + 2);
    await new Promise((r) => { setTimeout(r, 1300); });
    assert.equal((await stored(p))[KEY], `mark=${theirs}`, 'nothing of it is kept');
    await p.reload();
    assert.ok(await until(async () => await mark(p) === theirs), 'and the next visit has their own');
    await opens(link);
    await p.getByRole('button', { name: 'Take it over' }).click();
    assert.ok(await until(async () => await mark(p) === mine));
    const on = await press(p, mine + 2);
    await p.reload();
    assert.ok(await until(async () => await mark(p) === on));
    await p.locator('#controls').click();
    await p.getByText('Bring back my earlier progress').click();
    assert.ok(await until(async () => await mark(p) === theirs), 'the one from before is there again');
    assert.equal((await stored(p))[BEFORE], `mark=${on}`, 'and the other is not lost either');
    // no room to change them once more: it is said, and all is as it was
    await p.locator('#controls').click();
    const held = await stored(p);
    await p.evaluate(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await p.getByText('Bring back my earlier progress').click();
    assert.ok(await until(() => p.getByText('This browser has no room to change the two. All is as it was.').isVisible()));
    await p.evaluate(() => { Storage.prototype.setItem = window.setItem; });
    assert.equal((await stored(p))[KEY], held[KEY]);
    await p.getByText('Done', { exact: true }).click();

    // broken, cut off, from another game, or made so that the game stops on it
    const before = await stored(p), trap = await makeLink('square', 'trap', o.url);
    for (const bad of [link.slice(0, -3), `${o.url}#save=`, `${o.url}#save=<img src=x onerror=alert(1)>`, await makeLink('circle', 'mark=9', o.url), await makeLink('square', 'half', o.url), trap]) {
      await opens(bad);
      assert.match(await says(), /can’t be used/, bad.slice(0, 80));
      await p.getByRole('button', { name: 'Play my own game' }).click();
      assert.ok(await until(async () => await mark(p) === theirs), bad.slice(0, 80));
      assert.deepEqual(await stored(p), before);
    }
    assert.deepEqual(wrong, []);
    assert.ok(asked.length && asked.every((u) => !u.includes('save=')), 'no server ever hears of it');
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a real page: a game that doesn\'t offer links passes one over, and has no button for it', async () => {
  const g = saver(), browser = await launch(), o = await serve(g);
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.goto(await makeLink('square', 'mark=50', o.url));
    assert.ok(await until(async () => await mark(page) === 0));
    assert.equal(await page.getByText('Copy progress link').count(), 0);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('one export without the other, a save without exports and an odd name are each told', async () => {
  const half = saver(({ swap }) => swap('game/web.blood', '@export("orc_load")\n', '')), none = game(({ swap }) => swap('game/game.blood', '{"name": "Test square",', '{"name": "Test square", "saves": "square",'));
  const odd = saver(({ swap }) => swap('game/game.blood', '"saves": "square"', '"saves": "My Square"'));
  try {
    const module_ = async (g) => { const { bytes, problems } = await build(g.at); assert.ok(bytes, JSON.stringify(problems)); return new WebAssembly.Module(bytes); };
    assert.match(lacks(await module_(half))[0].what, /orc_save without orc_load/);
    const n = await module_(none), m = await module_(odd);
    assert.throws(() => new Game(n), (e) => /does not export orc_save/.test(e.message) && /web\.blood/.test(e.fix));
    assert.throws(() => new Game(m), (e) => /My Square/.test(e.message) && /small letters/.test(e.fix));
  } finally { for (const g of [half, none, odd]) g.end(); }
});

import { proveSave, written } from '../lib/prove-save.mjs';

const saved = 'orc-save 1 1\nlevel 2\ncoins 1\nend 2\n';
test('the game takes its own save and survives damaged ones in fresh instances', async () => {
  const tried = [], freed = [];
  const fresh = () => ({
    i: {}, load(text) { tried.push(text); return text === saved; }, save: () => ({ text: saved }),
    settle() {}, step() {}, problem() { return ''; }, free() { freed.push(this); },
  });
  assert.equal(await proveSave(saved, fresh), undefined);
  assert.equal(tried[0], saved);
  assert.ok(tried.includes(saved.slice(0, -1)) && tried.some((t) => t.includes('level -1')) && tried.some((t) => t.includes('coins word')));
  assert.equal(new Set(freed).size, tried.length);
  assert.equal(await proveSave('', () => assert.fail()), undefined);
  assert.throws(() => written({ save: () => ({ wrong: 'best is infinite' }) }), /best is infinite/);
  await assert.rejects(proveSave(saved, () => ({ ...fresh(), load: () => false })), /refused its own save/);
  assert.match(await proveSave(saved, () => ({ ...fresh(), save: () => ({ text: 'different' }) })), /different save/);
  await assert.rejects(proveSave(saved, () => ({
    ...fresh(), load(text) { this.bad = text.includes('level -1'); return true; },
    step() { if (this.bad) throw new GameError('trap'); },
  })), /level set to -1.*trap/);
});

test('orc play tries the save after a clean replay and tells a load that traps', async () => {
  for (const bad of [false, true]) {
    const g = saver(({ swap, write }) => {
      if (bad) swap('game/web.blood', 'text == "trap"', 'text == "mark=6"');
      write('plays/save.play', 'hold right 6\nexpect steps = 6\n');
    });
    try {
      const { json } = await g.orc('play', 'save', '--json');
      assert.equal(json.verdict, bad ? 'fail' : 'pass', JSON.stringify(json));
      if (bad) assert.match(json.problems[0].what, /orc_load/);
    } finally { g.end(); }
  }
});
