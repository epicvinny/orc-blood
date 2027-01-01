// The sounds of a game: what the measuring finds, how the page reads and places them, and that nothing there ever throws.
import assert from 'node:assert/strict';
import test from 'node:test';
import { judged, measure, picture, wav, whole } from '../lib/sound.mjs';
import { Game, makeSound, readSounds, soundWhere } from '../web/game.js';
import { CHANNELS, DUCK, MOST, NOTES, RATE, SoundLog, Sounds, clipSoundEvents, placed, readHeard, varied } from '../web/sound.js';

const tone = (hz, seconds, loud = 0.5, ends = 0.01) => Float32Array.from({ length: RATE * seconds }, (_, i) => Math.sin(2 * Math.PI * hz * i / RATE) * loud * Math.min(1, i / RATE / ends, (seconds - (i + 1) / RATE) / ends));
const faults = (x, loops) => judged('it', measure(x, loops), loops);

test('a measured tone is what it was made of', () => {
  const m = measure(tone(1000, 1));
  assert.equal(m.seconds, 1);
  assert.ok(Math.abs(m.peak - 0.5) < 0.005 && Math.abs(m.tones[0] - 1000) < 24 && m.middle > 98, JSON.stringify(m));
  assert.ok(Math.abs(m.loud - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.2, `${m.loud} dB`);
});
test('it tells what the small speakers of a laptop hardly play', () => {
  const deep = tone(70, 1), both = deep.map((v, i) => v * 0.7 + Math.sin(2 * Math.PI * 500 * i / RATE) * 0.3 * Math.min(1, i / 480, (RATE - 1 - i) / 480));
  assert.ok(measure(deep).carried < 5 && measure(tone(500, 1)).carried > 95, 'the share from 150 to 1500 Hz');
  assert.match(faults(deep).hints[0].what, /laptop/);
  assert.deepEqual(faults(both).hints, []);
});
test('it finds silence, clipping, ticks, bad seams, beeps and numbers that are none', () => {
  assert.match(faults(new Float32Array(9600)).problems[0].what, /nothing is to be heard/);
  assert.match(faults(tone(100, 0.5, 3).map((v) => Math.max(-1, Math.min(1, v)))).problems[0].what, /clipped/);
  assert.match(faults(tone(100, 0.5).subarray(0, 9000)).problems[0].what, /tick/);
  assert.match(faults(tone(1000, 1)).hints[0].what, /beep/);
  assert.match(faults(Float32Array.of(0, NaN, 0)).problems[0].what, /no number/);
  const whole = Float32Array.from({ length: RATE }, (_, i) => Math.sin(2 * Math.PI * 100 * i / RATE) * 0.5);
  assert.equal(faults(whole, true).problems.length, 0);
  assert.match(faults(whole.subarray(0, RATE - 120), true).problems[0].what, /doesn't fit/);
});
test('the files begin as such files do', () => {
  const x = tone(440, 0.2);
  assert.equal(wav(x).toString('latin1', 0, 4), 'RIFF');
  assert.equal(wav(x).length, 44 + x.length * 2);
  assert.equal(picture(x).readUInt32BE(0), 0x89504e47);
});

// The page's player, with a browser made of cardboard.
class Param { constructor() { this.value = 0; this.calls = []; } setTargetAtTime(v, t, s) { assert.ok([v, t, s].every(Number.isFinite)); this.to = v; this.calls.push(v); } cancelScheduledValues() {} }
class Node_ { constructor() { for (const k of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[k] = new Param(); } connect() {} disconnect() {} start() { this.started = true; } stop(t) { this.stops = t; } }
class Fake { constructor() { this.state = 'suspended'; this.currentTime = 1; this.made = []; } resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); }
  createGain() { return new Node_(); } createDynamicsCompressor() { return new Node_(); } createBiquadFilter() { return new Node_(); } createStereoPanner() { return new Node_(); } createBufferSource() { const n = new Node_(); this.made.push(n); return n; } createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } }
const cam = { eye: [0, 0, 0], ahead: [0, 0, -1], up: [0, 1, 0] }, list = [{ name: 'hit' }, { name: 'engine', loops: true }], make = async () => ({ samples: new Float32Array(100) });
const ready = async (o = {}) => { const s = new Sounds(list, make, { Context: Fake, page: { hidden: false }, store: null, ...o }); if (!o.cold) s.begins(new Set()); await new Promise((d) => setTimeout(d)); await new Promise((d) => setTimeout(d)); return s; };
test('places: right is right, far is faint and dull', () => { assert.ok(placed(cam, [10, 0, 0]).side > 0.5); assert.ok(placed(cam, [-10, 0, 0]).side < -0.5); assert.equal(placed(cam, [0, 0, -2]).loud, 1); assert.ok(Math.abs(placed(cam, [0, 0, -25]).loud - 0.1) < 1e-9 && placed(cam, [0, 0, -51]).loud === 0 && placed(cam, [0, 0, -51], 200).loud > 0.3); assert.ok(placed(cam, [0, 0, -600]).open < 2000); assert.equal(placed(cam, [0, 0, 0]).side, 0); });
test('lines: two loops of a name stay two; odd lines are passed over', () => { const r = readHeard('play hit 0.9 1\nhold engine 1 1\nhold engine 1 2 1 2 3 25\nwrong hit\nplay x\n'); assert.equal(r.length, 3); assert.equal(r[0].loud, 0.9); assert.deepEqual([r[1].key, r[2].key], ['engine 0', 'engine 1']); });
test('nothing before a key, then it plays; a loop that is not held any more ends', async () => { const s = await ready(); s.hear('play hit 1 1\n', 1, () => cam); assert.equal(s.ctx, null); s.wake(); s.hear('play hit 1 1\nhold engine 1 1\n', 2, () => cam); assert.equal(s.ctx.made.length, 2); assert.equal(s.held.size, 1); s.hear('hold engine 0.5 2\n', 3, () => cam); assert.equal(s.ctx.made.length, 2); const [v] = s.held.values(); assert.equal(v.gain.gain.to, 0.5); s.hear('', 4, () => cam); assert.equal(s.held.size, 0); assert.ok(v.source.stops > 1); });
test('never more than so many at once', async () => { const s = await ready(); s.wake(); for (let i = 0; i < 100; i++) s.hear('play hit 1 1\n', i, () => cam); assert.equal(s.voices.size, MOST); });
test('a broken browser, no browser, a camera that throws: silence', async () => { for (const Context of [undefined, class { constructor() { throw Error('no'); } }]) { const s = await ready({ Context: Context ?? null }); s.wake(); s.hear('play hit 1 1\n', 1, () => cam); s.mute(); s.sleep(true); s.close(); } const s = await ready(); s.wake(); s.hear('play hit 1 1 1 2 3 25\n', 1, () => { throw Error('x'); }); });
test('a game that is over gives the sound device and all its sounds back, and nothing opens it again', async () => {
  let ends = 0, opened = 0, late;
  class Device extends Fake { constructor() { super(); opened += 1; } close() { ends += 1; return Promise.resolve(); } }
  const s = await ready({ Context: Device }); s.wake(); s.hear('play hit 1 1\nhold engine 1 1\n', 1, () => cam);
  const [v] = s.voices; s.close();
  assert.ok(v.source.stops > 1 && ends === 0, 'what is still heard fades first');
  assert.deepEqual([s.buffers.size, s.ready.size, s.ctx], [0, 0, null]);
  s.wake(); s.mute(); s.sleep(false); s.hear('play hit 1 1\n', 2, () => cam);
  await new Promise((d) => setTimeout(d, 300)); assert.deepEqual([ends, opened], [1, 1]);
  const t = new Sounds(list, () => new Promise((d) => { late = d; }), { Context: Device, page: { hidden: false }, store: null });
  const comes = t.load(0); await new Promise((d) => setTimeout(d)); t.close(); late({ samples: new Float32Array(9) });
  assert.equal(await comes, false); assert.equal(t.ready.size, 0, 'one that comes late is not kept');
});
test('mute is kept, and a hidden page sleeps', async () => { const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; const s = await ready({ store }); s.wake(); assert.equal(s.mute(), true); assert.equal((await ready({ store })).off, true); s.sleep(true); assert.equal(s.ctx.state, 'suspended'); });
test('a preloaded sound and its device wait for a gesture even if the page comes back', async () => {
  const user = { hasBeenActive: false }, calls = [];
  class Device extends Fake {
    constructor() { super(); this.state = 'running'; calls.push('open'); }
    suspend() { calls.push('suspend'); return super.suspend(); }
    resume() { calls.push('resume'); return super.resume(); }
    createBuffer(...args) { calls.push('buffer'); return super.createBuffer(...args); }
  }
  const s = new Sounds([{ name: 'hit', preload: true }], make, { Context: Device, user });
  const loading = s.preload();
  s.prepare();
  s.prepare();
  await Promise.all(loading);
  s.sleep(true); s.sleep(false); s.wake();
  assert.deepEqual(calls, ['open', 'suspend', 'buffer']);
  assert.equal(s.used, false);
  assert.equal(s.ctx, null);
  user.hasBeenActive = true;
  s.wake();
  s.hear('play hit 1 1', 1);
  assert.deepEqual(calls, ['open', 'suspend', 'buffer', 'resume']);
  assert.equal(s.report().started, 1);
});
test('a refused device can open on the key, and a spare is closed even without a key', async () => {
  let opens = 0, closes = 0;
  class Device extends Fake {
    constructor() { super(); if (++opens === 1) throw Error('needs a key'); }
    close() { closes++; return Promise.resolve(); }
  }
  const start = () => new Sounds([{ name: 'hit', preload: true }], make, { Context: Device });
  const lazy = new Sounds(list, make, { Context: Device });
  lazy.prepare();
  assert.equal(opens, 0);
  const s = start();
  s.prepare();
  assert.equal(opens, 1);
  s.wake();
  assert.equal(s.ctx.state, 'running');
  const other = start();
  other.prepare(); other.close(); other.wake();
  assert.deepEqual([opens, closes], [3, 1]);
});
test('a browser that will not suspend gives back the device before the next key', async () => {
  let closed = 0;
  class Device extends Fake {
    suspend() { return Promise.reject(Error('denied')); }
    close() { closed++; return Promise.resolve(); }
  }
  const s = new Sounds([{ name: 'hit', preload: true }], make, { Context: Device });
  s.prepare();
  await Promise.resolve();
  assert.equal(closed, 1);
  s.wake();
  assert.equal(s.ctx.state, 'running');
});
test('the same step varies the same', () => { assert.equal(varied(7), varied(7)); for (let i = 0; i < 999; i++) assert.ok(Math.abs(varied(i) - 1) <= 0.03 + 1e-9); });

test('twice in a step is once, the louder as it is heard from here', async () => {
  const s = await ready(); s.wake();
  s.hear('play hit 0.5 1\nplay hit 0.9 1\n', 1, () => cam);
  assert.equal(s.ctx.made.length, 1); assert.equal([...s.voices][0].level, 0.9);
  s.hear('play hit 0.9 1 0 0 -40 25\nplay hit 0.8 1 0 0 -2 25\n', 2, () => cam);
  assert.equal(s.ctx.made.length, 2); assert.equal([...s.voices][1].level, 0.8);
});
test('what goes wrong with one sound leaves the others alone, and loops still end', async () => {
  const many = [{ name: 'none' }, { name: 'bad' }, ...list], s = await ready();
  const t = new Sounds(many, async (i) => ({ samples: new Float32Array(many[i].name === 'none' ? 0 : 100) }), { Context: Fake, page: { hidden: false }, store: null });
  t.begins(new Set()); await new Promise((d) => setTimeout(d)); t.wake(); let tries = 0; const make = t.ctx.createBuffer; t.ctx.createBuffer = (c, n, r) => { if (tries++ === 1) throw Error('no'); return make(c, n, r); };
  t.hear('hold engine 1 1\n', 1, () => cam); assert.equal(t.held.size, 1);
  t.hear('play none 1 1\nplay bad 1 1\nplay hit 1 1\n', 2, () => cam);
  assert.equal(t.voices.size, 1); assert.equal(t.held.size, 0); t.hear('play bad 1 1\n', 3, () => cam); assert.equal(tries, 3);
  s.wake(); s.hear('hold engine 1 1\n', 1); s.hear('play hit 1 1 1 2 3 0\n', 2, () => { throw Error('x'); }); assert.equal(s.held.size, 0); assert.equal(s.voices.size, 1);
  s.camera = cam; s.hear('play hit NaN 1 1 2 3 0\n', 3, () => cam); for (const v of s.voices) assert.ok(Number.isFinite(v.level));
});
test('the camera is asked once a picture, and only when sounds have places', async () => {
  const s = await ready(); let asked = 0; const camera = () => { asked += 1; return cam; };
  s.wake(); s.hear('play hit 1 1\n', 1, camera); s.look(camera); assert.equal(asked, 0);
  for (let i = 0; i < 6; i++) s.hear('play hit 1 1 1 2 3 25\n', i, camera); assert.equal(asked, 1); s.look(camera); assert.equal(asked, 2);
});
test('Escape opens nothing, a broken start is tried again, and who can\'t unmute isn\'t muted', async () => {
  const user = { hasBeenActive: false }, s = await ready({ user }); s.wake(); assert.equal(s.ctx, null); user.hasBeenActive = true; s.wake(); assert.ok(s.ctx);
  let first = true; const t = await ready({ Context: class extends Fake { createGain() { if (first) { first = false; throw Error('no'); } return super.createGain(); } } }); t.wake(); assert.equal(t.ctx, null); t.wake(); assert.ok(t.ctx && t.out);
  const store = { getItem: () => 'off', setItem() {} }; assert.equal((await ready({ store })).off, true); assert.equal((await ready({ store, keep: false })).off, false);
});

// What the tools make of a module's words, with a module made of cardboard.
const module_ = (sounds) => ({ has: (n) => n !== 'orc_took', text: () => JSON.stringify(sounds) });
test('a wrong name is told by its name', () => {
  const s = (name) => ({ name, loops: false });
  assert.throws(() => readSounds(module_([s('hit'), s('hit')])), (e) => /two sounds are called hit/.test(e.message) && /retune/.test(e.fix));
  assert.throws(() => readSounds(module_([s('Gate')])), /"Gate"/);
  const list = readSounds(module_([s('hit'), { name: 'hit', wrong: 'loop' }])); assert.equal(list.length, 1); assert.deepEqual(list.odd, [{ name: 'hit', wrong: 'loop' }]);
});
test('sounds are counted as they are heard, and every line that can\'t be is told', () => {
  let says = ''; const g = Object.assign(Object.create(Game.prototype), { sounds: [{ name: 'hit', loops: false }, { name: 'engine', loops: true }], begun: { hit: 0, engine: 0 }, heard: '', unheard: new Map(), steps: 1, i: { text: () => says } });
  const step = (text) => { says = text; g.listen(); };
  step('play hit 1 1\nplay hit 0.5 1\n'); assert.equal(g.begun.hit, 1);
  step('hold engine 1 1\n'); step('hold engine 1 1\nhold engine 0.5 2\n'); assert.equal(g.begun.engine, 2); step('hold engine 1 1\n'); step(''); step('hold engine 1 1\n'); assert.equal(g.begun.engine, 3);
  assert.equal(g.unheard.size, 0);
  for (const [line, why] of [['plya hit 1 1', 'form'], ['play hit', 'form'], ['play hit NaN 1', 'number'], ['play engine 1 1', 'play'], ['hold hit 1 1', 'hold'], ['play moo 1 1', 'unknown'], ['wrong own.3 none', 'none']]) { g.unheard.clear(); step(`${line}\n`); assert.equal([...g.unheard.values()][0]?.why, why, line); }
  assert.equal(g.begun.hit, 1);
});
test('a number called sound.on is a game\'s own when it has no sounds', () => {
  const g = (sounds) => Object.assign(Object.create(Game.prototype), { sounds, begun: {}, numbers: () => ({ 'sound.on': 1 }) });
  assert.deepEqual(g([]).told(), { 'sound.on': 1 }); assert.throws(() => g([{ name: 'hit' }]).told(), /sound\.on/);
});
test('short, odd and nearly seamless sounds are judged fairly', () => {
  assert.deepEqual(faults(tone(1000, 0.004, 0.5, 0.001)).problems, []);
  const one = tone(300, 0.5); one[9000] = 1; assert.deepEqual(faults(one).problems, []);
  const none = tone(300, 0.5); none[50] = NaN; none[60] = Infinity; const m = measure(none); assert.equal(m.odd, 2); assert.ok([m.loud, m.offset, m.low, m.one].every(Number.isFinite), JSON.stringify(m));
  const wave = Float32Array.from({ length: RATE }, (_, i) => Math.sin(2 * Math.PI * 50 * i / RATE) * 0.5); assert.deepEqual(faults(wave, true).problems, []);
  assert.match(faults(wave.subarray(0, RATE - 200), true).problems[0].what, /doesn't fit/);
});
test('a game that asks for no sound is left alone, and the first one asked for is made first and still heard', async () => {
  const asked = [], told = []; let give; const s = new Sounds(list, (i) => { asked.push(list[i].name); return new Promise((d) => { if (list[i].name === 'engine') give = d; else d({ samples: new Float32Array(9) }); }); }, { Context: Fake, page: { hidden: false }, store: null, used: () => told.push(1) });
  s.wake(); s.hear('', 1, () => cam); s.hear('wrong hit hold\n', 2, () => cam); await new Promise((d) => setTimeout(d)); assert.deepEqual([asked, told, s.used], [[], [], false]);
  s.hear('hold engine 1 1\n', 3, () => cam); await new Promise((d) => setTimeout(d)); assert.deepEqual([asked, told], [['engine', 'hit'], [1]]);
  give({ samples: new Float32Array(9) }); await new Promise((d) => setTimeout(d)); s.hear('hold engine 1 1\n', 4, () => cam); assert.equal(s.held.size, 1); assert.equal(told.length, 1);
  for (const [after, voices] of [[0.1, 1], [0.6, 0]]) { const t = await ready({ cold: true }), before = t.voices.size; t.wake(); t.hear('play hit 1 1\n', 1, () => cam); assert.equal(t.voices.size, before); t.ctx.currentTime += after; await new Promise((d) => setTimeout(d)); assert.equal(t.voices.size, voices, `${after} s late`); }
});
test('a sound that gets longer each time doesn\'t go on for ever', () => {
  let n = 1 << 20; assert.throws(() => makeSound({ alloc: () => 0, call: (name) => (name === 'orc_sound' ? (n += 9) : 0), e: { memory: { buffer: new ArrayBuffer(8) } } }, 0), /longer each time/);
});

test('late one-shot drops at 250 ms are counted, and preloaded cues play on the step requested', async () => {
  // Controlled-delay repro: 100 ms & 249 ms start once; 250 ms & 350 ms drop and are counted.
  for (const [delay, started, droppedLate] of [[0.1, 1, 0], [0.249, 1, 0], [0.25, 0, 1], [0.35, 0, 1]]) {
    let give;
    const s = new Sounds([{ name: 'radio' }], () => new Promise((d) => { give = d; }), { Context: Fake, page: { hidden: false }, store: null });
    s.wake();
    s.hear('play radio 1 1\n', 1, () => cam);
    await Promise.resolve();
    s.ctx.currentTime += delay;
    give({ buffer: { length: 100, duration: 1 } });
    await new Promise((d) => setTimeout(d));
    const r = s.report();
    assert.deepEqual([s.ctx.made.length, r.requested, r.started, r.droppedLate, r.unavailable], [started, 1, started, droppedLate, 0], `delay ${delay}s`);
    if (droppedLate) {
      assert.equal(r.byName.radio.droppedLate, 1);
      assert.equal(r.recentDrops.at(-1)?.name, 'radio');
      assert.equal(r.recentDrops.at(-1)?.reason, 'late');
      assert.ok(r.recentDrops.at(-1)?.waitMs >= 250);
    }
  }

  // Preloaded cue with slow decoder: primed before hear() without triggering `used`, fetched once, starts synchronously.
  const calls = [], told = [];
  let giveRadio;
  const both = [{ name: 'radio', preload: true }, { name: 'hit' }];
  const p = new Sounds(both, (i) => {
    calls.push(both[i].name);
    if (both[i].name === 'radio') return new Promise((d) => { giveRadio = d; });
    return Promise.resolve({ samples: new Float32Array(100) });
  }, { Context: Fake, page: { hidden: false }, store: null, used: () => told.push(1) });
  const waiting = p.preload();
  assert.equal(waiting.length, 1);
  await Promise.resolve();
  assert.deepEqual([p.used, told.length, calls], [false, 0, ['radio']]);
  giveRadio({ buffer: { length: 100, duration: 1 } });
  await Promise.all(waiting);
  assert.deepEqual([p.used, told.length], [false, 0]);
  p.wake();
  p.hear('play radio 1 1\n', 5, () => cam);
  await Promise.resolve();
  assert.deepEqual([p.ctx.made.length, p.used, told.length, calls], [1, true, 1, ['radio', 'hit']]);
  assert.deepEqual([p.report().requested, p.report().started, p.report().droppedLate, p.report().unavailable], [1, 1, 0, 0]);
});

test('hidden tab, overwritten late cues, missing files and locked first click are counted and never fire stale', async () => {
  // Hidden tab clears pending late cues so frozen ctx.currentTime never replays stale speech later.
  let give;
  const hidden = new Sounds([{ name: 'radio' }], () => new Promise((d) => { give = d; }), { Context: Fake, page: { hidden: false }, store: null });
  hidden.wake();
  hidden.hear('play radio 1 1\n', 1, () => cam);
  await Promise.resolve();
  hidden.sleep(true);
  assert.equal(hidden.report().droppedLate, 1);
  assert.equal(hidden.report().recentDrops[0].reason, 'hidden');
  hidden.sleep(false);
  give({ buffer: { length: 100, duration: 1 } });
  await new Promise((d) => setTimeout(d));
  assert.equal(hidden.ctx.made.length, 0);
  assert.equal(hidden.report().started, 0);

  // Overwritten late cue: second request while first is still loading counts the first as dropped.
  let giveTwo;
  const over = new Sounds([{ name: 'radio' }], () => new Promise((d) => { giveTwo = d; }), { Context: Fake, page: { hidden: false }, store: null });
  over.wake();
  over.hear('play radio 1 1\n', 1, () => cam);
  await Promise.resolve();
  over.ctx.currentTime += 0.05;
  over.hear('play radio 1 1\n', 4, () => cam);
  assert.equal(over.report().droppedLate, 1);
  assert.equal(over.report().recentDrops[0].reason, 'replaced');
  giveTwo({ buffer: { length: 100, duration: 1 } });
  await new Promise((d) => setTimeout(d));
  assert.deepEqual([over.ctx.made.length, over.report().requested, over.report().started, over.report().droppedLate], [1, 2, 1, 1]);

  // Missing / failed file: waiting cue is counted as unavailable, and subsequent calls do not stay in `late`.
  let giveNone;
  const miss = new Sounds([{ name: 'radio' }], () => new Promise((d) => { giveNone = d; }), { Context: Fake, page: { hidden: false }, store: null });
  miss.wake();
  miss.hear('play radio 1 1\n', 1, () => cam);
  await Promise.resolve();
  giveNone(null);
  await new Promise((d) => setTimeout(d));
  assert.deepEqual([miss.late.size, miss.report().unavailable], [0, 1]);
  assert.equal(miss.report().recentDrops[0].reason, 'unavailable');
  miss.hear('play radio 1 1\n', 2, () => cam);
  assert.deepEqual([miss.late.size, miss.report().unavailable], [0, 2]);

  // Async resume on first click: context is still suspended at the step; counted as unavailable and never fires late.
  let finishResume;
  class SlowResume extends Fake { resume() { return new Promise((d) => { finishResume = () => { this.state = 'running'; d(); }; }); } }
  const firstClick = new Sounds([{ name: 'radio', preload: true }], async () => ({ buffer: { length: 100, duration: 1 } }), { Context: SlowResume, page: { hidden: false }, store: null });
  await Promise.all(firstClick.preload());
  firstClick.wake();
  assert.equal(firstClick.ctx.state, 'suspended');
  firstClick.hear('play radio 1 1\n', 1, () => cam);
  assert.deepEqual([firstClick.ctx.made.length, firstClick.report().requested, firstClick.report().started, firstClick.report().unavailable], [0, 1, 0, 1]);
  assert.equal(firstClick.report().recentDrops[0].reason, 'locked');
  finishResume();
  await new Promise((d) => setTimeout(d));
  firstClick.hear('', 2, () => cam);
  assert.equal(firstClick.ctx.made.length, 0, 'no stale speech after leaving the moment');
});

test('readSounds checks optional preload and one-shot priority', () => {
  assert.equal(readSounds(module_([{ name: 'radio', loops: false, preload: true }]))[0].preload, true);
  assert.equal(readSounds(module_([{ name: 'hit', loops: false, preload: false }]))[0].preload, false);
  assert.equal(readSounds(module_([{ name: 'hit', loops: false }]))[0].preload, undefined);
  for (const priority of [-1, 0.5, 256, '1']) assert.throws(() => readSounds(module_([{ name: 'bell', loops: false, priority }])), /priority/);
  assert.throws(() => readSounds(module_([{ name: 'wind', loops: true, priority: 1 }])), /priority/);
  for (const preload of ['yes', 1, null]) assert.throws(() => readSounds(module_([{ name: 'radio', loops: false, preload }])), /preload/);
});

test('a one-time throw in a late strike does not silence later calls, and a locked loop counts once when it starts', async () => {
  // Bug 1: one transient throw on the late strike must not poison `failed` for later strikes.
  let breaks = 1;
  class Flaky extends Fake {
    createBufferSource() { if (breaks-- > 0) throw Error('once'); return super.createBufferSource(); }
  }
  const flaky = new Sounds([{ name: 'radio' }], async () => ({ buffer: { length: 100, duration: 1 } }), { Context: Flaky, page: { hidden: false }, store: null });
  flaky.wake();
  flaky.hear('play radio 1 1\n', 1, () => cam);
  await new Promise((d) => setTimeout(d));
  for (let i = 2; i < 5; i++) flaky.hear('play radio 1 1\n', i, () => cam);
  assert.equal(flaky.ctx.made.length, 3);
  assert.deepEqual(flaky.report().byName.radio, { requested: 4, started: 3, droppedLate: 0, unavailable: 1 });

  // Bug 2: a loop held before the first key is waiting, not unavailable, and sums cleanly when it starts.
  const loop = new Sounds([{ name: 'music', loops: true }], async () => ({ buffer: { length: 100, duration: 1 } }), { Context: Fake, page: { hidden: false }, store: null });
  for (let i = 1; i < 3; i++) { loop.hear('hold music 1 1\n', i, () => cam); await new Promise((d) => setTimeout(d)); }
  assert.deepEqual(loop.report().byName.music, { requested: 1, started: 0, droppedLate: 0, unavailable: 0 });
  loop.wake();
  loop.hear('hold music 1 1\n', 3, () => cam);
  assert.equal(loop.ctx.made.length, 1);
  assert.deepEqual(loop.report().byName.music, { requested: 1, started: 1, droppedLate: 0, unavailable: 0 });

  // A loop released while still locked (never heard) counts as unavailable once it is no longer waiting.
  const gone = new Sounds([{ name: 'music', loops: true }], async () => ({ buffer: { length: 100, duration: 1 } }), { Context: Fake, page: { hidden: false }, store: null });
  gone.hear('hold music 1 1\n', 1, () => cam);
  assert.deepEqual(gone.report().byName.music, { requested: 1, started: 0, droppedLate: 0, unavailable: 0 });
  gone.hear('', 2, () => cam);
  assert.deepEqual(gone.report().byName.music, { requested: 1, started: 0, droppedLate: 0, unavailable: 1 });
});

test('readSounds and Game.listen validate mixer channels and mix lines without affecting sound.NAME counts', () => {
  for (const ch of CHANNELS) assert.equal(readSounds(module_([{ name: 'a', loops: false, channel: ch }]))[0].channel, ch);
  assert.equal(readSounds(module_([{ name: 'a', loops: false }]))[0].channel, undefined);
  for (const ch of ['voice', '', 1, null]) assert.throws(() => readSounds(module_([{ name: 'a', loops: false, channel: ch }])), /on channel/);
  const withOdd = readSounds(module_([{ name: 'a', loops: false }, { name: 'missing', wrong: 'channel' }]));
  assert.deepEqual(withOdd.odd, [{ name: 'missing', wrong: 'channel' }]);

  const r = readHeard('mix music 0.6\nmix music 0.3\nmix ambient 2\nmix bad 0.5\nplay hit 1 1\n');
  assert.equal(r.length, 1);
  assert.deepEqual(r.mixes, [{ channel: 'music', loud: 0.3 }, { channel: 'ambient', loud: 1 }]);

  const cut = readHeard('muffle sfx 1000\nmuffle sfx -5\nmuffle music 99999\nmuffle bass 800\nmuffle ambient NaN\nmuffle dialogue 20 extra\n');
  assert.deepEqual(cut.muffles, [{ channel: 'sfx', hz: 200 }, { channel: 'music', hz: 20000 }]);

  let says = '';
  const g = Object.assign(Object.create(Game.prototype), { sounds: [{ name: 'hit', loops: false }], begun: { hit: 0 }, heard: '', unheard: new Map(), steps: 1, i: { text: () => says } });
  const step = (text) => { says = text; g.listen(); };
  step('mix music 0.4\nmix dialogue 0\nmuffle ambient 625.5\nmuffle music 20000\n');
  assert.deepEqual([g.begun.hit, g.unheard.size], [0, 0]);
  for (const [line, why] of [['mix music', 'form'], ['mix music 0.4 extra', 'form'], ['mix bass 0.4', 'channel'], ['mix music NaN', 'number'], ['mix music -0.1', 'number'], ['mix music 1.5', 'number'], [`mix music ${'9'.repeat(400)}`, 'number'], ['wrong mix.music number', 'number'],
    ['muffle sfx', 'form'], ['muffle music 500 extra', 'form'], ['muffle bass 300', 'channel'], ['muffle music NaN', 'number'],
    ['muffle music 199', 'number'], ['muffle sfx 20001', 'number']]) {
    g.unheard.clear(); step(`${line}\n`); assert.equal([...g.unheard.values()][0]?.why, why, line);
  }
  g.unheard.clear(); step('wrong muffle.sfx number\n');
  const [[name, { why }]] = g.unheard;
  assert.equal(why, 'number');
  assert.equal(soundWhere(name, why), 'the channel sfx');
});

test('channel mix and muffle hold before the first key without waking sound and reset on restart', async () => {
  const mixList = [{ name: 'music', loops: true, channel: 'music' }, { name: 'hit', loops: false }];
  const told = [], asked = [];
  const s = new Sounds(mixList, async (i) => { asked.push(mixList[i].name); return { samples: new Float32Array(100) }; }, { Context: Fake, page: { hidden: false }, store: null, used: () => told.push(1) });
  // Setting the channels alone never starts sound loading or sets `used` (so M does not enable), and resets on an empty step.
  s.hear('mix music 0.3\nmuffle sfx 650\n', 1, () => cam);
  assert.equal(s.muffleHz.sfx, 650);
  assert.equal(s.ctx, null);
  await new Promise((d) => setTimeout(d));
  assert.deepEqual([s.used, told.length, asked.length, s.mixLevels.music], [false, 0, 0, 0.3]);
  s.hear('', 2, () => cam);
  assert.equal(s.mixLevels.music, 1);
  assert.equal(s.muffleHz.sfx, 20000);
  // Settings before the first key hold when sound wakes.
  s.hear('mix music 0.25\nmuffle ambient 500\n', 3, () => cam);
  s.wake();
  assert.equal(s.filters.ambient.type, 'lowpass');
  assert.equal(s.filters.ambient.frequency.value, 500);
  assert.equal(s.filters.music, undefined);
  assert.equal(s.buses.music.gain.value, 0.25);
  assert.equal(s.buses.sfx.gain.value, 1);
  // Playing on a channel routes through its bus; omitting mix next step (as on restart) returns to full music.
  s.hear('hold music 1 1\nmix music 0.25\n', 4, () => cam);
  await new Promise((d) => setTimeout(d));
  s.hear('hold music 1 1\nmix music 0.25\n', 5, () => cam);
  assert.equal(s.held.size, 1);
  assert.equal(s.filters.ambient.frequency.to, 20000);
  s.hear('hold music 1 1\nmuffle sfx 600\n', 6, () => cam);
  assert.equal(s.filters.sfx.frequency.to, 600);
  assert.equal(s.mixLevels.music, 1);
  assert.equal(s.buses.music.gain.to, 1);
  // Visible interrupted/suspended context: mix change while suspended syncs on wake() even if next step keeps the same mix.
  s.ctx.state = 'interrupted';
  s.ctx.sampleRate = 16000;
  s.hear('hold music 1 1\nmix music 0.2\n', 7, () => cam);
  assert.equal(s.filters.sfx.frequency.to, 600);
  assert.equal(s.mixLevels.music, 0.2);
  assert.equal(s.buses.music.gain.to, 1, 'gain not written while interrupted');
  s.wake();
  assert.equal(s.ctx.state, 'running');
  assert.equal(s.buses.music.gain.to, 0.2, 'wake() syncs pending mix change onto resumed bus');
  assert.equal(s.filters.sfx.frequency.to, 7840, 'the channel reopens within the headset’s range');
  s.hear('hold music 1 1\nmix music 0.2\n', 8, () => cam);
  assert.equal(s.buses.music.gain.to, 0.2);
});

test('dialogue priority protects speech at the 24-voice cap and counts rejected sounds as capped', async () => {
  const capList = [{ name: 'hit', loops: false }, { name: 'bell', loops: false, priority: 255 }, { name: 'radio', loops: false, channel: 'dialogue' }];
  const mk = async () => {
    const s = new Sounds(capList, async () => ({ samples: new Float32Array(100) }), { Context: Fake, page: { hidden: false }, store: null });
    s.begins(new Set()); await new Promise((d) => setTimeout(d)); s.wake(); return s;
  };
  // 1. Quiet dialogue survives 30 loud SFX.
  const a = await mk();
  a.hear('play radio 0.2 1\n', 1, () => cam);
  const [speech] = [...a.voices];
  for (let i = 2; i < 32; i++) a.hear('play hit 1 1\n', i, () => cam);
  assert.equal(a.voices.size, MOST);
  assert.ok(a.voices.has(speech), 'dialogue must not be evicted by 30 loud SFX');
  assert.equal(speech.source.stops, undefined);

  // A quiet signal displaces a loud effect and survives the next one, alongside speech.
  a.hear('play bell 0.05 1\n', 32, () => cam);
  a.hear('play hit 1 1\n', 33, () => cam);
  assert.equal(a.voices.size, MOST);
  assert.ok([...a.voices].some((v) => v.one.name === 'bell'));
  assert.ok(a.voices.has(speech));

  // A signal beyond earshot must not crowd out nearby sounds.
  const near = await mk();
  for (let i = 1; i <= MOST; i++) near.hear('play hit 1 1\n', i, () => cam);
  for (let i = 1; i <= MOST; i++) near.hear('play bell 1 1 0 0 -500 25\n', MOST + i, () => cam);
  near.hear('play hit 1 1\n', MOST * 2 + 1, () => cam);
  assert.equal(near.report().byName.bell.started, 0);
  assert.equal(near.report().byName.hit.started, MOST + 1);

  // 2. Quiet dialogue evicts a louder SFX when all 24 slots hold SFX.
  const b = await mk();
  for (let i = 1; i <= MOST; i++) b.hear('play hit 1 1\n', i, () => cam);
  b.hear('play radio 0.15 1\n', 30, () => cam);
  assert.equal(b.voices.size, MOST);
  assert.ok([...b.voices].some((v) => v.channel === 'dialogue'), 'dialogue evicts non-dialogue even when fainter');

  // 3. When all 24 slots hold dialogue, incoming SFX is not started and counts as dropped with reason `capped`.
  const c = await mk();
  for (let i = 1; i <= MOST; i++) c.hear('play radio 0.2 1\n', i, () => cam);
  const madeBefore = c.ctx.made.length;
  c.hear('play hit 1 1\n', 30, () => cam);
  assert.equal(c.ctx.made.length, madeBefore, 'rejected SFX must not start a BufferSource');
  assert.equal(c.report().byName.hit.started, 0);
  assert.equal(c.report().byName.hit.unavailable, 1);
  assert.equal(c.report().recentDrops.at(-1)?.reason, 'capped');
  c.hear('play bell 1 1\n', 30, () => cam);
  assert.equal(c.ctx.made.length, madeBefore);
  assert.equal(c.report().recentDrops.at(-1)?.reason, 'capped');
  // Among 24 dialogue voices, a louder dialogue evicts the faintest dialogue; a fainter one is capped.
  c.hear('play radio 0.8 1\n', 31, () => cam);
  assert.equal(c.ctx.made.length, madeBefore + 1);
  assert.equal(c.voices.size, MOST);
  for (let i = 32; i < 32 + MOST; i++) c.hear('play radio 0.9 1\n', i, () => cam);
  const beforeQuiet = c.ctx.made.length;
  c.hear('play radio 0.1 1\n', 70, () => cam);
  assert.equal(c.ctx.made.length, beforeQuiet);
  assert.equal(c.report().recentDrops.at(-1)?.reason, 'capped');
});

test('ducking tracks audible dialogue, ignores far or muted speech, stays independent of mix, and recovers after hidden page', async () => {
  const duckList = [
    { name: 'music', loops: true, channel: 'music' },
    { name: 'rain', loops: true, channel: 'ambient' },
    { name: 'radio', loops: false, channel: 'dialogue' },
    { name: 'comm', loops: true, channel: 'dialogue' },
  ];
  const s = new Sounds(duckList, async () => ({ samples: new Float32Array(100) }), { Context: Fake, page: { hidden: false }, store: null });
  s.begins(new Set()); await new Promise((d) => setTimeout(d)); s.wake();

  // Far dialogue (beyond 2x reach -> level 0) must not duck music.
  s.hear('hold music 1 1\nplay radio 1 1 0 0 -60 25\n', 1, () => cam);
  assert.equal(s.ducked, false);
  assert.equal(s.ducks.music.gain.to, undefined);
  for (const v of [...s.voices]) v.source.onended();

  // Dialogue with mix dialogue 0 must not duck music.
  s.hear('hold music 1 1\nplay radio 1 1\nmix dialogue 0\n', 2, () => cam);
  assert.equal(s.ducked, false);
  // Turning dialogue mix back up while that voice is still playing ducks immediately.
  s.hear('hold music 1 1\nmix music 0.5\n', 3, () => cam);
  assert.equal(s.ducked, true);
  assert.equal(s.ducks.music.gain.to, DUCK.music);
  assert.equal(s.ducks.ambient.gain.to, DUCK.ambient);
  assert.equal(s.buses.music.gain.to, 0.5, 'channel mix stays independent of duck node');

  // Overlapping second dialogue keeps ducking when the first ends; releases only when all end.
  const [first] = [...s.voices];
  s.hear('hold music 1 1\nplay radio 1 1\nmix music 0.5\n', 4, () => cam);
  const second = [...s.voices].find((v) => v !== first);
  first.source.onended();
  assert.equal(s.ducked, true);
  // Hidden page while speech goes on, then back, then speech ends -> music comes back up.
  s.sleep(true);
  assert.equal(s.ctx.state, 'suspended');
  s.sleep(false);
  assert.equal(s.ctx.state, 'running');
  second.source.onended();
  assert.equal(s.ducked, false);
  assert.equal(s.ducks.music.gain.to, 1);
  assert.equal(s.ducks.ambient.gain.to, 1);
  assert.equal(s.buses.music.gain.to, 0.5);

  // Held dialogue moving into and out of hearing range ducks and releases cleanly.
  s.hear('hold music 1 1\nhold comm 1 1 0 0 -60 25\n', 5, () => cam);
  assert.equal(s.ducked, false);
  s.hear('hold music 1 1\nhold comm 1 1 0 0 -2 25\n', 6, () => cam);
  assert.equal(s.ducked, true);
  s.hear('hold music 1 1\nhold comm 1 1 0 0 -60 25\n', 7, () => cam);
  assert.equal(s.ducked, false);
  assert.equal(s.ducks.music.gain.to, 1);
});

test('SoundLog and clipSoundEvents record per-step mix transitions and fold initial mix into mid-clip starts', () => {
  const log = new SoundLog([{ name: 'music', loops: true, channel: 'music' }], 60);
  log.record('hold music 1 1\nmix music 0.4\nmuffle ambient 500\n', 1);
  log.record('hold music 1 1\nmix music 0.4\nmuffle ambient 500\n', 2);
  log.record('hold music 1 1\nmix music 0.4\nmuffle ambient 500\n', 60);
  log.record('hold music 1 1\n', 90);
  const mixEvents = log.events.filter((e) => e.kind === 'mix');
  assert.deepEqual(mixEvents.map((e) => [e.step, e.channel, e.loud]), [[1, 'music', 0.4], [90, 'music', 1]]);
  const mid = clipSoundEvents(log.events, { begin: 60, duration: 2, stepRate: 60 });
  assert.deepEqual(log.events.filter((e) => e.kind === 'muffle').map((e) => [e.step, e.hz]), [[1, 500], [90, 20000]]);
  assert.equal(mid.initMuffle.ambient, 500);
  assert.deepEqual(mid.muffles, [{ clipTime: 0.5, channel: 'ambient', hz: 20000 }]);
  assert.equal(mid.initMix.music, 0.4);
  assert.deepEqual(mid.mixes, [{ clipTime: 0.5, channel: 'music', loud: 1 }]);
});

test('a loop released while the device sleeps starts afresh on the next hold', async () => {
  const s = await ready();
  s.wake();
  s.hear('hold engine 1 1\n', 1);
  s.sleep(true);
  s.hear('', 2);
  s.sleep(false);
  s.hear('hold engine 1 1\n', 3);
  assert.deepEqual(s.report().byName.engine, { requested: 2, started: 2, droppedLate: 0, unavailable: 0 });
  assert.ok(s.ctx.made[0].stops > 1);
});

test('a loop the device cannot buffer counts as unavailable once per hold', async () => {
  const s = await ready();
  s.wake();
  s.ctx.createBuffer = () => { throw Error('no room'); };
  s.hear('hold engine 1 1\n', 1);
  s.hear('hold engine 1 1\n', 2);
  s.hear('', 3);
  assert.deepEqual(s.report().byName.engine, { requested: 1, started: 0, droppedLate: 0, unavailable: 1 });
});

test('stopping the game accounts for sounds still waiting to start', async () => {
  const s = await ready({ cold: true });
  s.wake();
  const { made } = s.ctx;
  s.hear('play hit 1 1\nhold engine 1 1\n', 7);
  s.close();
  await new Promise((done) => setTimeout(done));
  const r = s.report();
  assert.deepEqual([r.requested, r.started, r.unavailable, made.length], [2, 0, 2, 0]);
  assert.deepEqual(r.recentDrops.map((d) => [d.name, d.step]).sort(), [['engine', 7], ['hit', 7]]);
});

test('what stands behind the numbers of a line is read, kept in bounds, and a line with something odd is passed over', () => {
  const [a, b] = readHeard('play hit 0.5 1 late=0.004 below=99999 side=-3\nhold engine 1 1 1 2 3 25 ring=400 narrow=8 who=2\nplay hit 1 1 loud=2\nplay hit 1 1 late=x\nplay hit 1 1 late=\nplay hit 1 late=0.1\nplay hit 1 1 constructor=1\n');
  assert.deepEqual([a.late, a.below, a.side, b.ring, b.narrow, b.key, b.at], [0.004, 20000, -1, 400, 8, 'engine#2', [1, 2, 3]]);
  assert.equal(readHeard('play hit 1 1 loud=2\nplay hit 1 late=0.1\n').length, 0);
  assert.deepEqual(readHeard('play hit 0.9 1\n')[0], { hold: false, name: 'hit', loud: 0.9, pitch: 1, at: null, reach: undefined }, 'a line without any is what it always was');
});
test('two loops with a number each stay whose they are, whatever their order', async () => {
  const s = await ready();
  s.wake();
  s.hear('hold engine 0.5 1 who=1\nhold engine 0.5 3 who=2\n', 1, () => cam);
  const [one, two] = s.ctx.made;
  s.hear('hold engine 0.5 3 who=2\nhold engine 0.5 1 who=1\n', 2, () => cam);
  assert.deepEqual([one.playbackRate.to, two.playbackRate.to, s.ctx.made.length], [1, 3, 2]);
  s.hear('hold engine 0.5 3 who=2\n', 3, () => cam);
  assert.ok(one.stops && !two.stops, 'the one that is not held any more goes, and not the last');
});
test('hush ends only earlier plays by its owner, including ones still loading', async () => {
  const s = await ready({ cold: true });
  s.hear('play hit 1 1 who=0\nhush 0\n', 1);
  assert.equal(s.used, false, 'nothing left to start');
  s.wake();
  s.hear('play hit 1 1 who=0\nplay hit 1 1 who=2\n', 2);
  assert.equal(s.late.size, 2);
  s.hear('hush 0\nhush 0\n', 3);
  await Promise.all(s.loading.values());
  assert.deepEqual([...s.voices].map((v) => v.one.who), [2]);
  s.hear('play hit 1 1 who=0\nhold engine 1 1 who=0\nplay hit 1 1 who=2\nplay hit 1 1 who=2\n', 4);
  const ended = [...s.voices].find((v) => v.one.who === 0);
  assert.equal(s.voices.size, 3);
  s.ctx.currentTime += 0.1;
  s.hear('hush 0\nhold engine 1 1 who=0\n', 5);
  assert.equal(s.held.size, 1);
  assert.equal(ended.gain.gain.to, 0);
  assert.ok(ended.source.stops > s.ctx.currentTime);
  assert.deepEqual([...s.voices].map((v) => v.one.who), [2, 2]);
  s.hear('hush 2\nplay hit 1 1 who=2 late=0.1\n', 6);
  const [next] = s.voices;
  assert.equal(s.voices.size, 1);
  s.hear('hush 2\n', 7);
  assert.ok(next.source.stops < next.from);
  assert.equal(s.voices.size, 0);
});

test('a hushed sound with a high priority frees its place while its channel is muffled', async () => {
  const list = [{ name: 'hit', loops: false }, { name: 'bell', loops: false, priority: 255 }], muffle = 'muffle sfx 500\n';
  const s = new Sounds(list, async () => ({ samples: new Float32Array(100) }), { Context: Fake, page: { hidden: false }, store: null });
  s.begins(new Set()); await new Promise((d) => setTimeout(d)); s.wake();
  const steps = [muffle + Array.from({ length: MOST }, (_, i) => `play bell 0.1 1 who=${i}\n`).join(''), `${muffle}play hit 1 1 who=99\n`, `${muffle}hush 3\nplay hit 1 1 who=99\n`];
  const owners = () => [...s.voices].map((v) => v.one.who), log = new SoundLog(list, 60);
  steps.forEach((text, i) => log.record(text, i + 1));
  s.hear(steps[0], 1, () => cam);
  s.hear(steps[1], 2, () => cam);
  assert.equal(s.voices.size, MOST);
  assert.ok(!owners().includes(99), 'bells hold every place');
  s.hear(steps[2], 3, () => cam);
  assert.equal(s.voices.size, MOST);
  assert.ok(owners().includes(99) && !owners().includes(3));
  assert.equal(s.muffleHz.sfx, 500);
  // A film is told the same three things.
  const clip = clipSoundEvents(log.events, { begin: 0, duration: 1, stepRate: 60 });
  assert.deepEqual(clip.plays.filter((p) => p.hushAt !== undefined).map((p) => [p.name, p.who, p.hushAt]), [['bell', 3, 3 / 60]]);
  assert.deepEqual(clip.muffles, [{ clipTime: 1 / 60, channel: 'sfx', hz: 500 }]);
});

test('a ring above what the device can carry begins and stays at its top', async () => {
  const writes = async (rate, first) => {
    class Device extends Fake { sampleRate = rate; createBufferSource() { return Object.assign(super.createBufferSource(), { context: this }); } }
    const s = await ready({ Context: Device });
    s.wake();
    const make = s.ctx.createBiquadFilter.bind(s.ctx);
    s.ctx.createBiquadFilter = () => {
      const n = make(), f = n.frequency; let is = 0;
      n.wrote = [];
      Object.defineProperty(f, 'value', { get: () => is, set: (v) => { is = v; n.wrote.push(v); } });
      const glide = f.setTargetAtTime.bind(f); f.setTargetAtTime = (v, ...more) => { n.wrote.push(v); glide(v, ...more); };
      return n;
    };
    s.hear(`hold engine 1 1${first}\n`, 1, () => cam);
    for (const step of [2, 3]) s.hear('hold engine 1 1 ring=12000 narrow=8\n', step, () => cam);
    const [v] = s.held.values();
    return v.peak.wrote;
  };
  for (const [rate, top] of [[16000, 7840], [48000, 12000], [undefined, 12000]]) for (const first of [' ring=12000 narrow=8', '']) {
    const all = await writes(rate, first);
    assert.ok(all.length > 1 && all.every((hz) => hz === top), `${rate} a second, ${first ? 'from the start' : 'added later'}: ${all}`);
  }
});
test('each note is heard, as high as it says, and never takes the place of a blow', async () => {
  const s = await ready();
  s.wake();
  s.hear('note hit 0.5 1\nnote hit 0.5 1.5\nnote hit 0.5 2\nplay hit 0.5 1\nplay hit 0.4 1\n', 1, () => cam);
  assert.deepEqual([s.ctx.made.length, s.notes.size, s.voices.size], [4, 3, 1]);
  assert.deepEqual(s.ctx.made.slice(1).map((n) => n.playbackRate.value), [1, 1.5, 2]);
  for (let k = 2; k < 60; k++) s.hear('note hit 1 1\nnote hit 1 1\n', k, () => cam);
  assert.deepEqual([s.notes.size, s.voices.size], [NOTES, 1]);
});
test('an iPhone hears that a game plays something only while it does', async () => {
  const session = { type: 'auto' }, page = { hidden: false }, s = await ready({ session, page, cold: true });
  s.wake();
  assert.equal(session.type, 'auto', 'a game that asked for no sound yet leaves other music alone');
  s.hear('play hit 1 1\n', 1, () => cam);
  assert.equal(session.type, 'playback');
  s.mute(true); assert.equal(session.type, 'auto');
  s.mute(false); assert.equal(session.type, 'playback');
  page.hidden = true; s.sleep(true); assert.equal(session.type, 'auto');
  page.hidden = false; s.sleep(false); assert.equal(session.type, 'playback');
  s.close(); assert.equal(session.type, 'auto');
  s.sleep(false); s.mute(true); s.mute(false); assert.equal(session.type, 'auto', 'a game that is over leaves the phone alone');
  const odd = await ready({ session: { get type() { throw Error('no'); } } });
  odd.wake(); odd.hear('play hit 1 1\n', 1, () => cam);
});
test('plays count each note, loops by whose they are, and tell what is wrong with a line', () => {
  let heard = '';
  const game = Object.create(Game.prototype);
  Object.assign(game, { h: 1, steps: 1, unheard: new Map(), sounds: [{ name: 'hit', loops: false }, { name: 'engine', loops: true }], begun: { hit: 0, engine: 0 }, i: { text: () => heard } });
  const step = (text) => { heard = text; game.listen(); game.steps += 1; };
  step('note hit 1 1 late=0.01\nnote hit 1 1.5\nplay hit 1 1\nplay hit 1 1\nhold engine 1 1 who=1\n');
  assert.deepEqual(game.begun, { hit: 3, engine: 1 });
  step('hold engine 1 1 who=2\n');
  assert.equal(game.begun.engine, 2, 'another one, although there are as many as before');
  step('play hit 1 1 who=0\nplay hit 1 1 who=1\nhush 1\nplay hit 1 1 who=2\nplay hit 1 1 who=2\n');
  assert.equal(game.begun.hit, 5);
  assert.equal(game.unheard.size, 0);
  step('hush -1\nhush 4294967296\nhush 2.5\nhush 2 3\nplay hit 1 1 who=0.5\n');
  assert.deepEqual([...game.unheard.values()].map((u) => u.why), Array(5).fill('form'));
  game.unheard.clear();
  step('note engine 1 1\nplay hit 1 1 lat=1\n');
  assert.deepEqual([...game.unheard.values()].map((u) => u.why), ['note', 'form']);
});
test('a sound with fewer numbers a second is measured as what it is', () => {
  const low = Float32Array.from({ length: 12000 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / 12000) * 0.5), x = whole(low, 12000, true), m = measure(x, true);
  assert.equal(m.seconds, 1);
  assert.ok(Math.abs(m.tones[0] - 440) < 24 && Math.abs(m.peak - 0.5) < 0.01 && m.seam <= m.step * 1.5, JSON.stringify(m));
  assert.equal(whole(low), low);
  const of = (more) => readSounds({ has: () => true, text: () => JSON.stringify([{ name: 'hum', loops: true, ...more }]) });
  assert.equal(of({ rate: 12000 })[0].rate, 12000);
  for (const rate of [0, 4000, 96000, 12000.5, 'x']) assert.throws(() => of({ rate }), /numbers a second/);
});
