// orc sound: what a game's sounds are like, for somebody who can't hear them: numbers, a picture, and a .wav for a person.
// The samples come from the game's own module, so they are the very ones the page plays.
import fs from 'node:fs';
import path from 'node:path';
import { Instance, makeSound, readSounds } from '../web/game.js';
import { RATE, decoded, softened } from '../web/sound.js';
import { launch } from './browser.mjs';
import { SOUNDS, uncredited } from './credits.mjs';
import { inLine } from './line.mjs';
import { png } from './png.mjs';
import { build, filesIn, findGame, isGameError, reader, short } from './project.mjs';
import { noLink, options, stopped } from './say.mjs';

export const help = `orc sound [NAME...] [--json]
  Makes the game's sounds and measures them: length, loudest point, how loud it is where it is loudest, how much of it is
  low (below 250 Hz), middle and high (above 2000 Hz), how much a laptop's small speakers carry well (150 to 1500 Hz),
  and its strongest tones. It finds what is clipped, silent, ticks at
  an end, or beeps, and loops whose end doesn't fit their beginning.
  Files of the game's own (.sound_file, .loop_file, .loop_part in its about) are read by the browser and measured like the others, and
  CREDITS.md has to say whose each is before orc publish takes the game: - assets/rain.wav: WHO MADE IT, LICENCE
  With names it also writes, for each, .orc/sound/NAME.png (above the wave, below the tones over time, 20 Hz at the bottom
  and 20,000 Hz at the top, brighter is louder) and .orc/sound/NAME.wav to listen to.
  Which sounds a play asks for: orc play win --watch sound.pass, or in the play: expect sound.pass >= 3`;

const N = 2048, HOP = 1024, HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const hz = (k) => k * RATE / N;
const db = (power) => 10 * Math.log10(power + 1e-14);
const round = (x, n) => Number(x.toFixed(n));

/** A sound made of fewer numbers a second, with all 48,000, so that everything here measures and writes it like the others. What lies between two of its
 *  numbers comes from the 24 around it; a loop goes on at its beginning. */
export function whole(x, rate = RATE, loops = false) {
  if (rate === RATE || !x.length) return x;
  const n = x.length, out = new Float32Array(Math.round(n * RATE / rate)), at = (i) => (loops ? x[((i % n) + n) % n] : x[i] ?? 0);
  for (let i = 0; i < out.length; i++) {
    const where = i * rate / RATE, near = Math.floor(where);
    let sum = 0;
    for (let k = near - 11; k <= near + 12; k++) { const d = where - k; sum += at(k) * (Math.abs(d) < 1e-9 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d) * (0.5 + 0.5 * Math.cos(Math.PI * d / 12.5))); }
    out[i] = sum;
  }
  return out;
}

/** The power at each of N / 2 pitches in the N samples from `at` on. */
export function spectrum(x, at) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    re[j] = (x[at + i] ?? 0) * HANN[i];
    let b = N >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
  }
  for (let long = 2; long <= N; long <<= 1) for (let k = 0; k < long / 2; k++) {
    const a = -2 * Math.PI * k / long, c = Math.cos(a), s = Math.sin(a);
    for (let p = k; p < N; p += long) {
      const q = p + long / 2, r = re[q] * c - im[q] * s, t = re[q] * s + im[q] * c;
      re[q] = re[p] - r; im[q] = im[p] - t; re[p] += r; im[p] += t;
    }
  }
  return Float64Array.from({ length: N / 2 }, (_, k) => (re[k] ** 2 + im[k] ** 2) * 16 / (N * N));
}

/** What can be told of samples without hearing them. */
export function measure(x, loops = false) {
  const n = x.length;
  let peak = 0, clipped = 0, odd = 0, step = 0, row = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(x[i]);
    if (!Number.isFinite(a)) { odd += 1; continue; }
    if (a > peak) peak = a;
    // one may touch the top; three in a row are cut off
    row = a >= 0.999 ? row + 1 : 0;
    if (row >= 3) clipped += row === 3 ? 3 : 1;
    if (i) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
  }
  if (odd) x = x.map((v) => (Number.isFinite(v) ? v : 0));
  // Where it is loudest, over 0.2 seconds: the length of the silence after it says nothing.
  const wide = Math.min(n, Math.round(RATE * 0.2));
  let sum = 0, most = 0;
  for (let i = 0; i < n; i++) { sum += x[i] ** 2; if (i >= wide) sum -= x[i - wide] ** 2; most = Math.max(most, sum); }
  const mean = new Float64Array(N / 2);
  for (let at = 0; at < n; at += HOP) spectrum(x, at).forEach((p, k) => { mean[k] += p; });
  const share = [0, 0, 0];
  let all = 0, small = 0;
  for (let k = 1; k < N / 2; k++) { all += mean[k]; if (hz(k) >= 150 && hz(k) <= 1500) small += mean[k]; share[hz(k) < 250 ? 0 : hz(k) < 2000 ? 1 : 2] += mean[k]; }
  const tops = [...mean.keys()].filter((k) => k > 0 && mean[k] > mean[k - 1] && mean[k] >= (mean[k + 1] ?? 0)).sort((a, b) => mean[b] - mean[a]).slice(0, 4);
  const near = tops.length ? mean.slice(Math.max(1, tops[0] - 2), tops[0] + 3).reduce((s, p) => s + p, 0) : 0;
  return {
    samples: n, seconds: round(n / RATE, 2), peak: round(peak, 3), loud: round(db(most / Math.max(1, wide)), 1), clipped, odd,
    low: Math.round(share[0] / (all || 1) * 100), middle: Math.round(share[1] / (all || 1) * 100), high: Math.round(share[2] / (all || 1) * 100), carried: Math.round(small / (all || 1) * 100),
    tones: tops.map((k) => Math.round(hz(k))), one: Math.round(near / (all || 1) * 100),
    offset: round(Math.abs(x.reduce((s, v) => s + v, 0) / Math.max(1, n)), 4),
    begins: round(Math.abs(x[0] ?? 0), 4), ends: round(Math.abs(x[n - 1] ?? 0), 4),
    ...(loops && { seam: round(Math.abs((x[0] ?? 0) - (x[n - 1] ?? 0)), 4), step: round(step, 4) }),
  };
}

const OTHER = 'Play it with another pitch in `kit.How`, or take another file.';
/** { problems, hints } of one sound. Of a file less is a fault: whoever has a finished recording can't always mend it. */
export function judged(name, m, loops, file = null, part = false) {
  const problems = [], hints = [], wrong = (what, fix) => problems.push({ where: name, what, fix }), look = (what, fix) => hints.push({ where: name, what, fix });
  if (m.odd) wrong(`${m.odd} of its samples are infinite or no number`, 'Something is divided by 0 where it is made.');
  else if (!m.samples || m.peak < 0.01) wrong('nothing is to be heard of it', file ? 'The file is empty or almost silent. Take another one.' : 'Give it a `like` that makes a sound, or its recipe a layer, and look at their numbers.');
  else {
    if (m.clipped && file) look(`${m.clipped} samples are at the very top: it may be cut off there, and that crackles`, 'Many finished recordings touch the top, and most of them sound fine. If somebody hears it crackle, take one that is less loud.');
    else if (m.clipped) wrong(`${m.clipped} samples are at the very top: it is clipped, and that crackles`, 'Make it less loud. `kit.Tone` never does that; a sound of your own has to stay below 1.');
    if (!loops && (m.begins > 0.02 || m.ends > 0.02)) wrong(`it ${m.begins > 0.02 ? 'begins' : 'ends'} in the middle of a wave (${Math.max(m.begins, m.ends)}), and that is a tick`, 'Let it come and go within a few thousandths of a second.');
    if (loops && m.seam > m.step * 1.5 + 0.002) (file ? look : wrong)(`its end doesn't fit its beginning: a jump of ${m.seam}, and the biggest one inside is ${m.step}`, part ? 'Look at the two numbers in .loop_part: the part has to end just where it begins again. A thousandth of a second is heard.' : file && /\.mp3$/i.test(file) ? 'Make a .wav of it: an .mp3 often gets a short silence at its beginning.' : 'Lay what comes after the end softly over the beginning.');
    if (m.offset > 0.02) (file ? look : wrong)(`it lies ${m.offset} beside the middle, and that is a knock when it begins and ends`, `Take what is below 20 Hz out of it.${file ? ' With ffmpeg: -af highpass=f=20' : ''}`);
    if (m.one > 92 && m.tones[0] > 250) look(`${m.one} % of it is one tone of ${m.tones[0]} Hz: that is a beep`, file ? OTHER : 'Give it more body and more rough, or build it on another `like`; give a recipe another layer or more `rich`.');
    if (m.carried < 25 && m.low > 50) look(`only ${m.carried} % of it lies between 150 and 1500 Hz and ${m.low} % below 250 Hz: the small speakers of a laptop hardly play it`, file ? 'Play it with a higher pitch in `kit.How`, or take one with more in the middle.' : 'More rough or bright, less body, or a higher pitch.');
    if (file && loops && !part && /\.mp3$/i.test(file)) look('a loop from an .mp3 may have a gap where it begins again, and not in every browser', 'Take a .wav for loops, or for a long one .loop_part: see "Sound" in the kit\'s README.md.');
    if (m.seconds > 120) look(`it is ${Math.round(m.seconds / 60)} minutes long, and takes ${Math.round(m.samples * 4 * (m.channels ?? 1) / 1e6)} MB of the player's memory`, 'Make it shorter, if it can be.');
    if (m.high > 85) look(`${m.high} % of it lies above 2000 Hz: that is thin and sharp`, file ? OTHER : 'More body, less bright.');
  }
  return { problems, hints };
}

/** Longer than this no file may be, in seconds: whole and unpacked, five minutes in stereo are 115 MB. */
const LONGEST = 300;
/** Whether a file is inside what its ending says: this browser also reads others under a wrong name, and another one may not. */
export const isWavOrMp3 = (b) => { const word = (at, n) => String.fromCharCode(...b.subarray(at, at + n)); return (word(0, 4) === 'RIFF' && word(8, 4) === 'WAVE') || word(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0); };      // without a layer it is AAC
/** Sound files as the page would play them, from { key: { bytes, once } }: { key: { channels: [samples] } or { wrong } }. */
async function unpack(files) {
  const out = {}, browser = await launch();
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: `const RATE = ${RATE}; let reader = null, last; ${softened} ${decoded}` });
    for (const [name, { bytes, once }] of Object.entries(files)) {
      const r = await page.evaluate(async ([b64, once]) => { try { last = await decoded(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), once); return { long: last.duration, channels: last.numberOfChannels }; } catch { return null; } }, [Buffer.from(bytes).toString('base64'), once]);
      if (!r) out[name] = { wrong: { what: 'it can\'t be read as a sound', fix: 'Save it again as a .wav with 16 bits or as an .mp3. Another ending doesn\'t make another file of it.' } };
      else if (r.long > LONGEST) out[name] = { wrong: { what: `it is ${(r.long / 60).toFixed(1)} minutes long`, fix: `At most ${LONGEST / 60} minutes: it lies whole in the player's memory.` } };
      else {
        out[name] = { channels: [] };
        // One channel at a time and not as a list of numbers: two minutes of those are 60 MB of text.
        for (let c = 0; c < r.channels; c++) {
          const b = Buffer.from(await page.evaluate((c) => { const raw = new Uint8Array(last.getChannelData(c).slice().buffer); let text = ''; for (let i = 0; i < raw.length; i += 32766) text += btoa(String.fromCharCode(...raw.subarray(i, i + 32766))); return text; }, c), 'base64'), x = new Float32Array(b.length / 4);
          new Uint8Array(x.buffer).set(b);
          out[name].channels.push(x);
        }
        await page.evaluate(() => { last = null; });      // one whole file in memory at a time
      }
    }
  } finally { await browser.close(); }
  return out;
}
/** A sound with several channels: its tones and loudness are those of the loudest one, and what is wrong in any of them counts. */
export function measureAll(channels, loops) {
  const all = channels.map((x) => measure(x, loops)), loudest = all.reduce((a, m) => (m.loud > a.loud ? m : a)), most = (k) => Math.max(...all.map((m) => m[k]));
  const seam = all.reduce((a, m) => (m.seam - m.step * 1.5 > a.seam - a.step * 1.5 ? m : a));
  return { x: channels[all.indexOf(loudest)], m: { ...loudest, ...Object.fromEntries(['peak', 'clipped', 'odd', 'offset', 'begins', 'ends'].map((k) => [k, most(k)])), ...(loops && { seam: seam.seam, step: seam.step }), channels: channels.length } };
}

/** So much more of the same a file needs on both sides of the part that goes round, in seconds: some browsers move an .mp3 by up to 0.05. */
const SPARE = 0.1;
const MAKE = (long) => `From a loop of ${long} s ffmpeg makes such a file: ffmpeg -stream_loop 2 -i loop.wav -ss ${round(long - 0.12, 6)} -t ${round(long + 0.24, 6)} -c:a libmp3lame -q:a 2 music.mp3, and its part is 0.12, ${long}.`;
/** The part of a file that goes round: { channels, hints } or { wrong }. */
export function partOf(channels, { from, long }) {
  const at = Math.round(from * RATE), n = Math.round(long * RATE), spare = Math.round(SPARE * RATE), has = channels[0].length, hints = [], s = (v) => round(v, 3);
  if (at + n > has) return { wrong: { what: `its part begins at ${s(from)} s and is ${s(long)} s long, and the file ends at ${s(has / RATE)} s`, fix: 'Look at the two numbers in .loop_part. While they don\'t fit, the page lets the whole file go round.' } };
  // 2 ms less are no fault: an encoder counts in blocks
  const short = [at < spare - 96 && 'before', has - at - n < spare - 96 && 'behind'].filter(Boolean);
  if (short.length) hints.push({ what: `it has less than ${SPARE} s more ${short.join(' and ')} the part that goes round, and some browsers move an .mp3 by half of that`, fix: 'Put what the part ends with before it, and what it begins with behind it, a tenth of a second each. ' + MAKE(round(long, 6)) });
  // By the loudness of the difference, for the packing changes a little everywhere. Two pieces that have nothing in common give 1.
  const differs = (a, b, m) => { let off = 0, all = 0; for (const x of channels) for (let i = 0; i < m; i++) { off += (x[a + i] - x[b + i]) ** 2; all += x[a + i] ** 2 + x[b + i] ** 2; } return all > 1e-9 && off / all > 0.5; };
  const before = Math.min(spare, at), behind = Math.min(spare, has - at - n), other = [differs(at - before, at + n - before, before) && 'before it isn\'t what it ends with', differs(at, at + n, behind) && 'behind it isn\'t what it begins with'].filter(Boolean);
  if (other.length) hints.push({ what: `what lies ${other.join(', and what lies ')}, so one may hear where the part begins again`, fix: `Look at its two numbers: from ${s(from)} s on, ${s(long)} s long. ${MAKE(round(long, 6))}` });
  return { channels: channels.map((x) => x.subarray(at, at + n)), hints };
}

/** Gentle LOOK limits for `.preload(..)` cues held behind the loading page. */
export const PRELOAD_CUES = 8;
export const PRELOAD_BYTES = 10e6;
/** LOOK hint when a game preloads more than 8 cues or more than 10 MB of sound files behind the loading page. */
export function preloadHints(list, fileBytes = new Map()) {
  const preloaded = list.filter((s) => s.preload), seen = new Set();
  let bytes = 0;
  for (const s of preloaded) {
    if (!s.file || seen.has(s.file)) continue;
    seen.add(s.file);
    bytes += fileBytes.get(s.file) ?? 0;
  }
  const reasons = [];
  if (preloaded.length > PRELOAD_CUES) reasons.push(`${preloaded.length} cues`);
  if (bytes > PRELOAD_BYTES) reasons.push(`${(bytes / 1e6).toFixed(1)} MB of sound files`);
  if (!reasons.length) return [];
  return [{
    where: 'the sounds',
    what: `the game preloads ${reasons.join(' and ')} behind the loading page, which slows down startup`,
    fix: `Keep \`.preload(..)\` for critical cues (at most ${PRELOAD_CUES} cues and ${PRELOAD_BYTES / 1e6} MB); let the rest load in the background.`,
  }];
}

/** All of a game's sounds, made or read, and measured: { list, problems, hints, unchecked }, and `each(sound, samples, measured)` on the way. */
export async function heardOf(game, module, only = [], each = () => {}) {
  let instance = new Instance(module);
  const list = readSounds(instance), asked = list.filter((s) => !only.length || only.includes(s.name)), of = (name) => list.find((s) => s.name === name), hints = [], unchecked = [];
  const problems = list.odd.filter((s) => !only.length || only.includes(s.name)).map(({ name, wrong }) => ({ where: name, ...(wrong === 'own'
    ? { what: '`about` retunes a sound of the game\'s own, and that does nothing', fix: of(name)?.file ? 'It is a file: change the file, or its loudness and pitch in `kit.How`.' : 'Write the numbers into its `.sound(..)`.' }
    : wrong === 'like' ? { what: 'its `like` is one of the game\'s own sounds, and it is made from a click instead', fix: 'Take one of the kit\'s own as `like`: .Pass, .Hit, .Engine, ...' }
    : wrong === 'preload' ? { what: '`about` asks to preload it, and there is no such sound', fix: 'Name one of the kit\'s sounds (hit, pass, ...) or one added with `.sound(..)`, `.sound_file(..)`, `.loop_file(..)` or `.loop_part(..)`.' }
    : wrong === 'priority' ? { what: '`about` asks for priority on a sound that is missing or loops', fix: 'Use .priority(..) with a one-shot sound. Loops have their own places.' }
    : wrong === 'channel' ? { what: '`about` sets a channel on it, and there is no such sound', fix: 'Name one of the kit\'s sounds (hit, pass, wind, ...) or one added with `.sound(..)`, `.sound_file(..)`, `.loop_file(..)` or `.loop_part(..)`.' }
    : { what: '`about` retunes it with a `like` that ' + (of(name)?.loops ? 'sounds once, and this one is a loop' : 'is a loop, and this one sounds once') + ': it stays as the kit made it', fix: 'Take a `like` of the same kind, or add a sound of your own with `.sound(..)`.' }) }));
  const from = reader(game), there = {}, key = (s) => `${s.loops ? 'loop' : 'once'} ${s.file}`, fileBytes = new Map();
  let files = {};
  for (const s of asked) if (s.file) { const bytes = from.read(s.file); if (bytes) { there[key(s)] = { bytes, once: !s.loops }; fileBytes.set(s.file, bytes.length); } }
  problems.push(...from.problems());
  if (!only.length) hints.push(...preloadHints(list, fileBytes));
  // Without the browser everything else can still be told.
  if (Object.keys(there).length) try { files = await unpack(there); } catch (e) { if (e.name !== 'Stopped') throw e; unchecked.push(`the sound files ${[...new Set(asked.filter((s) => there[key(s)]).map((s) => `assets/${s.file}`))].join(', ')}: ${e.message}. ${e.fix}`); }
  for (const f of new Set(asked.filter((s) => there[key(s)] && !files[key(s)]?.wrong && !isWavOrMp3(there[key(s)].bytes)).map((s) => s.file))) hints.push({ where: `assets/${f}`, what: 'inside it is neither a .wav nor an .mp3, whatever its name says, and not every browser may read it', fix: 'Save it again as one of the two. Another ending doesn\'t make another file of it.' });
  const wrong = new Set();
  for (const s of asked) {
    const one = s.file && files[key(s)];
    let x, m;
    if (s.file) {
      if (one?.wrong && !wrong.has(s.file)) { wrong.add(s.file); problems.push({ where: `assets/${s.file}`, ...one.wrong }); }
      if (!one?.channels) continue;
      const part = s.long ? partOf(one.channels, s) : one;
      if (part.wrong) { problems.push({ where: s.name, ...part.wrong }); continue; }
      for (const h of part.hints ?? []) hints.push({ where: s.name, ...h });
      ({ x, m } = measureAll(part.channels, s.loops));
    // After a trap nothing works in that instance any more, and the other sounds are still to be judged.
    } else try { x = whole(makeSound(instance, list.indexOf(s)), s.rate, s.loops); } catch (e) { if (!isGameError(e)) throw e; problems.push({ where: s.name, what: e.message, fix: e.fix }); instance = new Instance(module); continue; }
    m ??= measure(x, s.loops);
    const j = judged(s.name, m, s.loops, s.file, Boolean(s.long));
    problems.push(...j.problems);
    hints.push(...j.hints);
    each(s, x, m);
  }
  return { list, problems, hints, unchecked };
}

export function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v || 0)) * 32767), 44 + i * 2));
  return b;
}
/** The wave above, its tones over time below. */
export function picture(x) {
  const [W, H, S] = [960, 160, 320], pic = new Uint8Array(W * (H + S)).fill(18);
  for (let px = 0; px < W; px++) {
    let lo = 0, hi = 0;
    for (let i = Math.floor(px / W * x.length); i < Math.max(Math.floor(px / W * x.length) + 1, Math.floor((px + 1) / W * x.length)); i++) { lo = Math.min(lo, x[i] ?? 0); hi = Math.max(hi, x[i] ?? 0); }
    for (let y = 0; y < H; y++) { const v = 1 - 2 * (y + 0.5) / H; if ((v >= lo && v <= hi) || y === H / 2) pic[y * W + px] = 210; }
    const s = spectrum(x, Math.floor(px / W * x.length) - N / 2);
    for (let y = 2; y < S; y++) { const k = Math.max(1, Math.min(N / 2 - 1, Math.round(20 * 1000 ** (1 - y / S) * N / RATE))); pic[(H + y) * W + px] = Math.max(0, Math.min(255, (db(s[k]) + 90) * 3.2)); }
  }
  return png(W, H + S, (px, y) => pic[y * W + px]);
}

export async function sound(argv) {
  const { plain } = options(argv, {}), game = findGame();
  return inLine(game, 'orc sound', async () => {
    const { module, problems } = await build(game, { quick: true });
    if (!module) return { verdict: 'fail', problems, lines: ['The game doesn\'t build, so no sound was made.'] };
    try {
      const list = readSounds(new Instance(module)), out = path.join(game, '.orc/sound');
      if (!list.length) throw stopped('this game has no sounds', 'Its engine is older than they are. Compare game/web.blood with that of a game that `orc new` just made.');
      const none = plain.find((p) => !list.some((s) => s.name === p));
      if (none) throw stopped(`there is no sound ${none}`, `There are: ${list.map((s) => s.name).join(', ')}.`);
      const lines = ['  name        length  peak   loud     low mid high  laptop  strongest tones'], sounds = [];
      const { problems: wrong, hints, unchecked } = await heardOf(game, module, plain, (s, x, m) => {
        const files = {};
        if (plain.length) {
          noLink(game, out);
          fs.mkdirSync(out, { recursive: true });
          // a file is there to listen to already
          for (const [kind, make] of [['png', picture], ...(s.file ? [] : [['wav', wav]])]) { const f = path.join(out, `${s.name}.${kind}`); noLink(game, f); fs.writeFileSync(f, make(x)); files[kind] = short(game, f); }
        }
        sounds.push({ name: s.name, loops: s.loops, ...(s.channel && s.channel !== 'sfx' && { channel: s.channel }), ...(s.priority && { priority: s.priority }), ...(s.file && { file: `assets/${s.file}` }), ...(s.rate && { rate: s.rate }), ...m, ...files });
        lines.push(`  ${s.name.padEnd(10)} ${m.seconds.toFixed(2).padStart(5)}s  ${m.peak.toFixed(2)}  ${m.loud.toFixed(1).padStart(5)} dB  ${[m.low, m.middle, m.high].map((v) => String(v).padStart(3)).join(' ')}  ${String(m.carried).padStart(4)} %  ${m.tones.map((t) => `${t} Hz`).join(', ')}${s.loops ? '  (loop)' : ''}${s.channel && s.channel !== 'sfx' ? `  (${s.channel})` : ''}${s.priority ? `  (priority ${s.priority})` : ''}${s.file ? `  (assets/${s.file})` : ''}${files.png ? `\n             ${[files.png, files.wav].filter(Boolean).join(', ')}` : ''}`);
      });
      if (!plain.length) hints.push(...uncredited(game, SOUNDS));
      return { verdict: wrong.length ? 'fail' : 'pass', problems: wrong, hints, sounds, lines, unchecked: [...unchecked, 'whether it is beautiful and fits the game: somebody has to listen', 'how all of them sound together', 'whether the game asks for them at the right moment: orc play FILE --watch sound.NAME'] };
    } catch (e) {
      if (!isGameError(e)) throw e;
      return { verdict: 'fail', problems: [{ where: 'the sounds', what: e.message, fix: e.fix }], lines: [] };
    }
  });
}
