// orc speed --against and --passes: how long the card works on one picture, by its own clock, pass by pass. Two versions stand still at the same moment and are drawn in turns, A B B A and
// then B A A B, so whatever else this computer does meets both alike. A difference is told with the span in which it surely lies, and what can't be told apart is called so.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { STEPS } from '../web/game.js';
import { LEVELS } from '../web/play.js';
import { company, inWords, pagesOf } from './company.mjs';
import { inLine } from './line.mjs';
import { build, filesIn, onPage } from './project.mjs';
import { stopped, tell } from './say.mjs';
import { Stage } from './stage.mjs';
import { versionOf } from './versions.mjs';

/** Rounds of four turns, pictures in a turn, and how often more rounds are made while nothing can be told. */
const ROUNDS = 10, PICTURES = 6, AGAIN = 2;
/** What is less than this is nothing that anybody would notice: milliseconds, or that part of the whole. */
const LITTLE = [0.05, 0.01];

const sorted = (all) => [...all].sort((x, y) => x - y), mean = (all) => all.reduce((n, x) => n + x, 0) / all.length;
export function median(all) { const s = sorted(all), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
/** What it takes when nobody gets in the way: a quarter of the times are shorter. */
export const undisturbed = (all) => sorted(all)[Math.floor((all.length - 1) / 4)];
/** The span in which the middle of such numbers surely lies, 19 times of 20, whatever they look like: from the k-th smallest to the k-th largest. Null for fewer than six. */
export function surely(all) {
  const n = all.length, s = sorted(all);
  let k = 0, below = 0.5 ** n, next = below;
  for (; 2 * below <= 0.05; k++) { next = next * (n - k) / (k + 1); below += next; }
  return k ? [s[k - 1], s[n - k]] : null;
}
/** What the differences of all rounds say: { kind: slower | quicker | same | unknown, ms, from, to }. `whole`: what it took before. */
export function told(deltas, whole) {
  const span = surely(deltas), ms = median(deltas), little = Math.max(LITTLE[0], whole * LITTLE[1]);
  if (!span) return { kind: 'unknown', ms, from: Math.min(...deltas), to: Math.max(...deltas) };
  const [from, to] = span, kind = Math.max(Math.abs(from), Math.abs(to)) <= 2 * little ? 'same' : from > 0 ? 'slower' : to < 0 ? 'quicker' : 'unknown';
  return { kind: kind !== 'unknown' && Math.abs(ms) <= little ? 'same' : kind, ms, from, to };
}
const ms = (x) => Math.abs(x).toFixed(2);
/** In words: "0.42 ms slower (surely 0.31 to 0.55)". */
export function toldInWords({ kind, ms: much, from, to }) {
  if (kind === 'same') return `the same, to ${Math.max(0.01, Math.max(Math.abs(from), Math.abs(to))).toFixed(2)} ms`;
  if (kind === 'unknown') return `can't tell, anywhere from ${ms(from)} ms ${from < 0 ? 'quicker' : 'slower'} to ${ms(to)} ms ${to < 0 ? 'quicker' : 'slower'}`;
  const [near, far] = sorted([Math.abs(from), Math.abs(to)]);
  return `${ms(much)} ms ${kind} (surely ${near.toFixed(2)} to ${far.toFixed(2)})`;
}

/** Where each line of a game's sources stands, for finding the shader of a pass: Map of the line to file. */
function placesOf(game) {
  const out = new Map();
  for (const folder of ['game', 'engine']) for (const f of filesIn(path.join(game, folder)).filter((n) => /\.(wgsl|blood)$/.test(n))) for (const l of fs.readFileSync(path.join(game, folder, f), 'utf8').split('\n')) { const t = l.trim(); if (t.length > 24 && !out.has(t)) out.set(t, `${folder}/${f}`); }
  return out;
}
const KINDS = { dispatch: 'reckoned in', depth: 'depth of', view: 'view with', flat: 'painted in', screen: 'the screen in' };
/** The passes of a picture with the files of their shaders, the one that draws most first: [{ kind, onto, files }]. */
export const filed = (passes, places) => passes.map(({ kind, onto, shaders }) => ({ kind, onto: onto.join(), files: [...new Set(shaders.map((lines) => lines.map((l) => places.get(l)).find(Boolean)).filter(Boolean))].map((f) => path.posix.basename(f)) }));
/** Gives the passes of two versions the same number where they are the same: both draw onto the same, with the most shaders in common. Passes that only write depth, as the maps of the sun's
 *  shadow, count as one. Gives { a: [number of each pass], b: [..], names: [of each number], times: [how many passes it is] }. */
export function paired(a, b) {
  const names = [], times = [], numbers = { a: a.map(() => -1), b: b.map(() => -1) };
  const title = (p) => `${KINDS[p.kind]} ${p.files[0] ?? 'a shader that nobody knows'}${p.files.length > 1 ? ` and ${p.files.length - 1} ${p.files.length === 2 ? 'other' : 'others'}` : ''}`;
  const like = (x, y) => { const both = x.files.filter((f) => y.files.includes(f)).length, all = new Set([...x.files, ...y.files]).size; return all ? both / all : 1; };
  const first = new Map();
  for (const [k, p] of b.entries()) {
    const key = `${p.kind} ${p.onto}`;
    if (p.kind === 'depth' && first.has(key)) { const n = first.get(key); numbers.b[k] = n; times[n] += 1; continue; }
    const n = names.push(title(p)) - 1;
    times.push(1);
    numbers.b[k] = n;
    first.set(key, n);
  }
  // the most alike are taken first, and of equals those that come earliest in both
  const pairs = a.flatMap((x, i) => b.map((y, k) => ({ i, k, much: x.kind === y.kind && x.onto === y.onto ? like(x, y) : 0 }))).filter((p) => p.much > 0 || (a[p.i].kind === 'depth' && b[p.k].kind === 'depth' && a[p.i].onto === b[p.k].onto)).sort((x, y) => y.much - x.much || Math.abs(x.i - x.k) - Math.abs(y.i - y.k) || x.i - y.i), taken = new Set();
  for (const { i, k } of pairs) if (numbers.a[i] < 0 && (b[k].kind === 'depth' || !taken.has(k))) { numbers.a[i] = numbers.b[k]; taken.add(k); }
  for (const [i, p] of a.entries()) if (numbers.a[i] < 0) { const same = p.kind === 'depth' ? a.findIndex((x, n) => n < i && x.kind === 'depth' && x.onto === p.onto) : -1; if (same >= 0) { numbers.a[i] = numbers.a[same]; continue; } numbers.a[i] = names.push(title(p)) - 1; times.push(1); }
  return { ...numbers, names, times };
}
/** One turn of a version: { whole, own, parts: Map of a pass's number to ms }, each undisturbed. */
async function turn(side) {
  const r = await side.stage.do('priceRun', { reps: PICTURES, timed: true, each: true });
  if (!r) return null;
  const good = r.samples.filter((s) => s.valid && s.each);
  if (!good.length) throw stopped(`the card gave no times: ${r.samples[0]?.reason ?? 'no reason given'}`, 'Run it again. If it stays so, the driver has no timestamps for this browser.');
  const parts = new Map();
  for (const number of new Set(side.numbers)) parts.set(number, undisturbed(good.map((s) => s.each.reduce((n, x, i) => n + (side.numbers[i] === number ? x : 0), 0))));
  const own = await side.stage.do('ownWork', PICTURES);
  return own && { whole: undisturbed(good.map((s) => s.span)), own: undisturbed(own), parts };
}
/** So many rounds of both, as [{ a: [turn, turn], b: [turn, turn] }], or of one alone. */
async function roundsOf(a, b, count, from = 0) {
  const out = [];
  for (let k = from; k < from + count; k++) {
    if (!b) { const one = [await turn(a), await turn(a)]; if (one.includes(null)) return null; out.push({ a: one, b: one }); continue; }
    const order = k % 2 ? [b, a, a, b] : [a, b, b, a], got = [];
    for (const side of order) { const t = await turn(side); if (!t) return null; got.push([side, t]); }
    out.push({ a: got.filter(([s]) => s === a).map(([, t]) => t), b: got.filter(([s]) => s === b).map(([, t]) => t) });
  }
  return out;
}
/** What the rounds say of one number of a turn. */
export function compared(rounds, of) {
  const a = rounds.map((r) => mean(r.a.map(of))), b = rounds.map((r) => mean(r.b.map(of)));
  return { a: median(a), b: median(b), ...told(b.map((x, i) => x - a[i]), median(a)) };
}

const card = (stage) => stage.do('card');
/** Megabytes of the card: { all, used }, or null where nobody tells. */
const memory = () => new Promise((done) => { execFile('nvidia-smi', ['--query-gpu=memory.total,memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 8000, windowsHide: true }, (e, out) => { const [all, used] = (out ?? '').split('\n')[0].split(',').map(Number); done(e || !(all > 0) ? null : { all, used }); }); });
/** More of the card's memory than this is never taken: then its driver begins to move things out, and every time is wrong. */
const FULL = 0.875;

/** One version at a moment of a scene or a play, standing still. */
async function standsAt(side, { play, scene, moment, seed, level }) {
  const { stage } = side, failed = async () => { const [p] = await stage.problems(); throw stopped(`${side.label} can't be drawn${scene ? ` in ${scene}` : ''}: ${p?.what ?? 'it gave no reason'}`, p?.fix ?? 'Look at it with orc see.', p?.where); };
  // it was opened at the first place, and stands there before its first step
  if (!stage.stands || (!side.fresh && !await stage.do('again', play ? onPage(play, scene) : { seed: String(seed), level: LEVELS[level], ...(scene && { scene }) }))) return failed();
  side.fresh = false;
  for (let left = moment; left > 0;) { const r = await stage.do('go', Math.min(600, left)); if (!r) return failed(); left -= r.gone; if (r.over) break; }
  if (!await stage.do('draw') || !await stage.do('freeze')) return failed();
  const passes = await stage.do('passes');
  if (!passes) return failed();
  side.passes = filed(passes, side.places ??= placesOf(side.folder));
}
const perSecond = (x) => Math.floor(1000 / x);

/** `other`: the version to lay beside it, or null for this one alone. Scenes that only one of them has are left out, and it says so. */
export async function against(game, other, { play = null, scenes = [], moment = STEPS, level = 'medium', size: [width, height], seed = 1n }) {
  const here = { folder: game, label: 'the game as it lies here', short: 'now' }, sides = other === null ? [here] : [versionOf(game, other), here], began = performance.now();
  try {
    for (const side of sides) {
      const made = await inLine(side.folder, 'orc speed', () => build(side.folder));
      if (!made.module) return { verdict: 'fail', problems: made.problems, lines: [`${side.label} doesn't build, so there is nothing to measure.`] };
      side.bytes = made.bytes;
    }
    for (const side of sides) {
      tell(`opening ${side.label}`);
      const before = await memory();
      side.stage = await Stage.open(side.folder, side.bytes, { width, height, seed, level, scene: play?.scene ?? scenes[0] ?? null, card: true, prices: true, anyEngine: side !== here });
      const c = side.stage.stands && await card(side.stage);
      if (!c) { const [p] = await side.stage.problems(); return { verdict: 'fail', problems: [p], lines: [] }; }
      if (c.fallback || /swiftshader|llvmpipe/i.test(c.name)) throw stopped('the browser got no real graphics card here, only one worked out in software', 'Run it on a computer with a graphics card, outside of a sandbox or a virtual machine.', 'the graphics card');
      if (!c.timestamps) throw stopped('this card and browser give no times of its passes', 'Leave away --against and --passes: then pictures a second are counted.', 'the graphics card');
      // the page of a play begins without it, so a play has to begin anew
      Object.assign(side, { card: c.name, fresh: !play });
      const after = await memory(), rest = sides.length - 1 - sides.indexOf(side);
      if (before && after && rest && after.used + (after.used - before.used) * rest > after.all * FULL) throw stopped(`two versions don't fit on the graphics card: one takes ${Math.round(after.used - before.used)} MB, and only ${Math.round(after.all * FULL - after.used)} are free`, 'Take a lower --level or a smaller --size, or close other programs.', 'the graphics card');
    }
    const b = sides.at(-1), a = sides.length > 1 ? sides[0] : b, two = a !== b, found = [], lines = [...(two ? [`A  ${a.label}`, `B  ${b.label}`] : []), `${b.card}, ${width}x${height}, level ${level}${two ? ', drawn in turns' : ''}`];
    const known = (scene) => !scene || sides.every((s) => s.stage.about?.scenes?.includes(scene) ?? true), missing = scenes.filter((s) => !known(s));
    const places = play ? [play.scene ?? null] : scenes.length ? scenes.filter(known) : [null];
    for (const scene of places) {
      const name = play ? play.name.replace(/^plays\/|\.play$/g, '') : scene ?? 'the beginning', meanwhile = await company(async () => (await Promise.all(sides.map((s) => pagesOf(s.stage.browser)))).flat());
      for (const side of sides) await standsAt(side, { play, scene, moment, seed, level });
      const pairs = paired(a.passes, b.passes);
      Object.assign(a, { numbers: pairs.a });
      Object.assign(b, { numbers: pairs.b });
      tell(`measuring ${name}`);
      // the card's clock goes up under work, so the first turns say nothing
      for (const side of sides) if (!await turn(side)) throw stopped(`${side.label} can't be drawn`, 'Look at it with orc see.');
      let rounds = [], whole;
      for (let k = 0; k <= AGAIN; k++) {
        const more = await roundsOf(a, two ? b : null, ROUNDS, rounds.length);
        if (!more) { const [p] = [...await a.stage.problems(), ...await b.stage.problems()]; return { verdict: 'fail', problems: [p], lines }; }
        rounds = [...rounds, ...more];
        whole = compared(rounds, (t) => t.whole);
        if (!two || whole.kind !== 'unknown') break;
      }
      const parts = pairs.names.map((name, n) => ({ name, times: pairs.times[n], ...compared(rounds, (t) => t.parts.get(n) ?? 0) })), others = await meanwhile.end();
      const own = compared(rounds, (t) => t.own), at = moment / STEPS;
      found.push({ place: name, scene, at, whole, own, parts, rounds: rounds.length, others });
      const many = (p) => (p.times > 1 ? `, ${p.times} passes` : '');
      if (two) {
        const apart = parts.filter((p) => p.kind === 'slower' || p.kind === 'quicker').sort((x, y) => Math.abs(y.ms) - Math.abs(x.ms));
        lines.push(`${name} at ${at.toFixed(1)} s: ${toldInWords(whole).replace(/^([\d.]+ ms) (slower|quicker)/, (_, n, k) => `${k.toUpperCase()} by ${n}`)}. The card works ${whole.b.toFixed(2)} ms on a picture, it was ${whole.a.toFixed(2)}: at most ${perSecond(whole.b)} a second, it was ${perSecond(whole.a)}`);
        for (const p of apart.slice(0, 5)) lines.push(`    ${p.ms > 0 ? '+' : '-'}${ms(p.ms)}  ${p.name}${many(p)}: ${p.b.toFixed(2)} ms, it was ${p.a.toFixed(2)}`);
        lines.push(`    the game's own work on it ${own.b.toFixed(2)} ms, it was ${own.a.toFixed(2)}: ${toldInWords(own)}`);
      } else {
        const some = [...parts].sort((x, y) => y.b - x.b), rest = some.slice(8).reduce((n, p) => n + p.b, 0);
        lines.push(`${name} at ${at.toFixed(1)} s: the card works ${whole.b.toFixed(2)} ms on a picture, at most ${perSecond(whole.b)} a second; the game itself ${own.b.toFixed(2)} ms`);
        for (const p of some.slice(0, 8)) lines.push(`    ${p.b.toFixed(2).padStart(5)}  ${p.name}${many(p)}`);
        if (rest > 0.005) lines.push(`    ${rest.toFixed(2).padStart(5)}  ${some.length - 8} more`);
      }
      lines.push(`    ${inWords(others)}`);
    }
    const problems = [], hints = [];
    for (const s of missing) problems.push({ where: `--scene ${s}`, what: 'not both versions have it', fix: 'Name one that both have.' });
    for (const f of found) if (two && f.whole.kind === 'slower') hints.push({ where: f.place, what: `it takes the card ${ms(f.whole.ms)} ms longer than before`, fix: `Most of it is in ${[...f.parts].sort((x, y) => y.ms - x.ms)[0].name}.` });
    lines.push(`in ${((performance.now() - began) / 1000).toFixed(0)} s`);
    return { verdict: problems.length ? 'fail' : 'pass', card: b.card, size: `${width}x${height}`, level, ...(two && { a: a.label, b: b.label }), places: found, problems, ...(hints.length && { hints }), unchecked: ['other computers, and how warm this one gets after a longer time', 'the step before the picture, loading, and the first picture after a change of place: orc speed PLAY --walk times those'], lines };
  } finally { await Promise.all(sides.map((s) => s.stage?.close())); }
}
