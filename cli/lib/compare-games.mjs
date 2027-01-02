// orc compare: two versions of a game side by side. The same places through the same cameras, and the same plays with the same keys. What changed most comes first, in numbers that a
// person understands, and where detail got lost it says so. What was drawn once for the very same files is not drawn again, so the last delivery costs nothing the second time.
import fs from 'node:fs';
import path from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import { FOLDER } from './builds.mjs';
import { launch, onCard } from './browser.mjs';
import { inLine } from './line.mjs';
import { changed, drifted, driftInWords, inWords, looked, melted, weightOf } from './looks.mjs';
import { move, removeFile } from './move.mjs';
import { gathered, movementsOf, movesApart, movesInWords } from './movements.mjs';
import { badLines, loadPlay } from './play.mjs';
import { pointsOf } from './png.mjs';
import { pose } from './pose.mjs';
import { assetsOf, build, filesIn, findGame } from './project.mjs';
import { beginnings, runAbout } from './run.mjs';
import { fits } from './room.mjs';
import { noLink, options, stopped, tell } from './say.mjs';
import { Stage } from './stage.mjs';
import { sumOf, sums } from './known.mjs';
import { lastVersion, versionOf } from './versions.mjs';

export const help = `orc compare [A [B]] [--places LIST|all|none] [--plays LIST|all|none] [--json]
  What is different between two versions of a game, and did anything get worse? The same places are drawn through the same cameras from three distances, and the same plays go with the
  same keys, and both are laid side by side. What changed most comes first, in words: how fine the edges are, which outlines are gone, how bright and of which hue it is, how high the hips are, whether
  standing feet slide. Where detail melted into lumps, or somebody crouches who stood, it says so loudly.
  A and B are commits, or folders with a game. With one it is compared with the game as it lies here, and with none the last commit is.
  --places LIST  other places than the first ten scenes that both have: --places wood,shore, or all, or none
  --plays LIST   other plays than all those kept in plays/: --plays win,start, or none
  --level LEVEL  low, medium (default), high or cinema
  --out FOLDER   else .orc/compare/
  --json         also names both pictures of each pair in full size
  What was drawn once for the same files is taken from before.`;

const LEVELS = { low: 0, medium: 1, high: 2, cinema: 3 }, SIZE = [1280, 720], MOST = 10;
/** So many steps after a scene begins it is looked at. */
const AFTER = 60;
/** The cameras of a place, as [from, to, lens]: the game's own, one low over the ground before the player, and one from above behind. `me`: where the player is, if the game says so. */
export function camerasOf({ camera: { eye, ahead, lens }, me }) {
  const long = Math.hypot(ahead[0], ahead[2]) || 1, [x, z] = [ahead[0] / long, ahead[2] / long], at = me ?? [eye[0] + ahead[0] * 4, eye[1] - 1.6, eye[2] + ahead[2] * 4], on = (far, up) => [at[0] + x * far, at[1] + up, at[2] + z * far];
  return { 'as played': [eye, eye.map((v, i) => v + ahead[i]), lens], near: [on(1.2, 1.0), on(6, 0.35), 45], far: [on(-14, 9), on(22, 0.5), 55] };
}
const VIEWS = ['as played', 'near', 'far'];

/** Pictures by what they were made from, beside the builds. */
const SHOTS = path.join(FOLDER, 'shots'), ROOM = 250e6;
function kept(key, name) { try { const at = path.join(SHOTS, `${key}.${name}`), bytes = fs.readFileSync(at), now = new Date(); try { fs.utimesSync(at, now, now); } catch { /* then it only goes sooner */ } return bytes; } catch { return null; } }
const isKept = (key, name) => fs.existsSync(path.join(SHOTS, `${key}.${name}`));
function keep(key, name, bytes) {
  const at = path.join(SHOTS, `${key}.${name}`), next = `${at}.${process.pid}`;
  try { fs.mkdirSync(SHOTS, { recursive: true }); try { fs.writeFileSync(next, bytes); move(next, at); } finally { removeFile(next); } } catch { /* a full disk, or nobody may write there: then it is drawn again next time */ }
}
function makeRoom() {
  try {
    const all = fs.readdirSync(SHOTS).flatMap((f) => { const s = fs.statSync(path.join(SHOTS, f), { throwIfNoEntry: false }); return s ? [{ f, size: s.size, used: s.mtimeMs }] : []; }).sort((a, b) => a.used - b.used);
    let left = all.reduce((n, f) => n + f.size, 0);
    for (const f of all) { if (left <= ROOM) break; fs.rmSync(path.join(SHOTS, f.f), { force: true }); left -= f.size; }
  } catch { /* nothing was ever kept */ }
}

/** One version: how it stands in each place and what is seen there. */
class Side {
  constructor({ folder, label, short }, made, level) {
    Object.assign(this, { folder, label, short, bytes: made.bytes, level, stage: null, at: null, drawn: 0, spent: {} });
    const names = assetsOf(folder), s = sums(names);
    this.assets = s.all([...names.keys()]);
    // whoever draws it is a part of it, too: another host or card gives another picture
    this.sum = sumOf(JSON.stringify([sumOf(made.bytes), this.assets, drawer(), onCard() ? 'card' : 'plain', SIZE, level]));
  }
  /** What its figures do in a play depends on these alone, and not on who draws. */
  moves(play) { return sumOf(JSON.stringify([sumOf(this.bytes), this.assets, play.name, play.text, player()])); }
  /** Counts how long a kind of work takes, for --json: where the time goes is the first question when this gets slow. */
  async lap(name, work) { const from = performance.now(); try { return await work; } finally { this.spent[name] = Math.round((this.spent[name] ?? 0) + performance.now() - from); } }
  key(...what) { return sumOf(JSON.stringify([this.sum, ...what])); }
  async stands(place) {
    if (this.at === place.name) return;
    const play = { seed: '1', level: LEVELS[this.level], ...(place.scene && { scene: place.scene }) };
    if (!this.stage) this.stage = await this.lap('opening', Stage.open(this.folder, this.bytes, { width: SIZE[0], height: SIZE[1], seed: 1n, level: this.level, scene: place.scene ?? null, anyEngine: true })); else if (!await this.lap('scenes', this.stage.reset(play))) return this.fails(place);
    if (!this.stage.stands || !await this.lap('steps', this.stage.do('go', AFTER))) return this.fails(place);
    this.at = place.name;
  }
  async fails(place) { const [p] = await this.stage.problems(); this.at = null; throw stopped(`${this.label} can't be drawn in ${place.name}: ${p?.what ?? 'it gave no reason'}`, p?.fix ?? `Look at it with orc see --scene "${place.scene}".`, p?.where); }
  /** Where its own camera and its player are there. */
  async state(place) {
    const key = this.key('state', place.scene), had = kept(key, 'json');
    if (had) return JSON.parse(had);
    await this.stands(place);
    const s = await this.stage.do('place');
    if (!s) return this.fails(place);
    keep(key, 'json', JSON.stringify(s));
    return s;
  }
  pictureKey(place, [from, to, lens]) { return this.key('picture', place.scene, [...from, ...to, lens].map((v) => Math.round(v * 1e4))); }
  async picture(place, camera) {
    const [from, to, lens] = camera, key = this.pictureKey(place, camera), had = kept(key, 'png');
    if (had) return had;
    await this.stands(place);
    if (!await this.stage.do('look', from, to, lens) || !await this.lap('drawing', this.stage.do('draw'))) return this.fails(place);
    const png = await this.lap('pictures', this.stage.bare());
    this.drawn += 1;
    keep(key, 'png', png);
    return png;
  }
  async close() { await this.stage?.close(); }
}
let own = null;
let mover = null;
const player = () => (mover ??= sumOf(['movements.mjs', 'takes.mjs', '../studio/measure.js', '../web/poses.js'].map((f) => sumOf(fs.readFileSync(path.join(import.meta.dirname, f)))).join()));
let posing = null;
const poser = () => (posing ??= sumOf(['pose.mjs', 'trace.mjs', 'takes.mjs', ...fs.readdirSync(path.join(import.meta.dirname, '../studio')).sort().map((f) => `../studio/${f}`)].map((f) => sumOf(fs.readFileSync(path.join(import.meta.dirname, f)))).join()));
const drawer = () => (own ??= sumOf(['host.js', 'main.js', 'game.js'].map((f) => sumOf(fs.readFileSync(path.join(import.meta.dirname, '../web', f)))).join()));

/** What is not the same among the files: { game, engine, others, assets: [names] }. */
function filesApart(a, b) {
  const text = (folder) => new Map(filesIn(folder).filter((f) => !/^(assets|\.orc|\.git|publish|node_modules)\//.test(f) && /\.(blood|wgsl|play)$/.test(f)).map((f) => [f, sumOf(fs.readFileSync(path.join(folder, f)))]));
  const [x, y] = [text(a.folder), text(b.folder)], code = [...new Set([...x.keys(), ...y.keys()])].filter((f) => x.get(f) !== y.get(f)), names = [...new Set([...Object.keys(a.assets), ...Object.keys(b.assets)])].filter((f) => a.assets[f] !== b.assets[f]);
  return { engine: code.filter((f) => f.startsWith('engine/')).length, plays: code.filter((f) => f.startsWith('plays/')).length, code: code.filter((f) => !/^(engine|plays)\//.test(f)), assets: names };
}

export async function compare(argv, { json = false } = {}) {
  const { named, plain } = options(argv, { places: true, plays: true, level: true, out: true }), began = performance.now(), took = {}, lap = (name, t) => { took[name] = Math.round(performance.now() - t); };
  if (plain.length > 2) throw stopped('orc compare takes two versions', 'For example: orc compare HEAD~1, or orc compare ../yesterday ../today');
  if (named.level !== undefined && !Object.hasOwn(LEVELS, named.level)) throw stopped(`there is no level ${named.level}`, `There are: ${Object.keys(LEVELS).join(', ')}.`);
  const game = findGame(), level = named.level ?? 'medium', here = { folder: game, label: 'the game as it lies here', short: 'now' };
  const versions = plain.length ? [versionOf(game, plain[0]), plain[1] === undefined ? here : versionOf(game, plain[1])] : [lastVersion(game), here];
  const out = named.out ? path.resolve(named.out) : path.join(game, '.orc/compare');
  noLink(game, out);
  // no sheet of another comparison stays among these
  for (const f of fs.existsSync(out) ? fs.readdirSync(out) : []) if (/^(places|moves)-\d+\.png$/.test(f)) removeFile(path.join(out, f));
  fs.mkdirSync(out, { recursive: true });
  const t = performance.now(), made = [];
  for (const v of versions) {
    const m = await inLine(v.folder, 'orc compare', () => build(v.folder, { quick: true }));
    if (!m.module) return { verdict: 'fail', problems: m.problems, lines: [`${v.label} doesn't build, so there is nothing to compare.`] };
    made.push(m);
  }
  lap('builds', t);
  const [a, b] = versions.map((v, i) => new Side(v, made[i], level)), apart = filesApart(a, b), lines = [`A  ${a.label}`, `B  ${b.label}`];
  if (a.sum === b.sum) return { verdict: 'pass', same: true, lines: [...lines, 'Both are the same game with the same files, to the bit.'] };
  lines.push(`Not the same: ${[apart.code.length && `${apart.code.length} files of the game (${some(apart.code)})`, apart.engine && `${apart.engine} of the engine`, apart.assets.length && `${apart.assets.length} in assets/ (${some(apart.assets)})`].filter(Boolean).join(', ') || 'only what is built from them'}`);
  const abouts = await Promise.all(made.map((m) => runAbout(m.module))), both = (abouts[0].about?.scenes ?? []).filter((s) => abouts[1].about?.scenes?.includes(s));
  const chosen = named.places === undefined ? both.slice(0, MOST) : named.places === 'all' ? both : named.places === 'none' ? [] : named.places.split(',').map((s) => s.trim()).map((s) => { if (!both.includes(s)) throw stopped(`not both versions have a scene ${s}`, both.length ? `Both have: ${both.join(', ')}.` : 'They have no scenes in common.'); return s; });
  const places = chosen.length ? chosen.map((s) => ({ name: s, scene: s })) : named.places === 'none' ? [] : [{ name: 'the beginning', scene: null }], pairs = [], wrong = [], more = [];
  const p = performance.now(), plays = playsOf(a.folder, b.folder, named.plays), enough = new AbortController(), silent = [];
  // what the figures of a version did in a play is kept like its pictures
  const movesOf = async (v, i) => {
    const mute = v.key('mute'), out = plays.map((play) => { try { return deserialize(kept(v.moves(play), 'moves')); } catch { return null; } }), left = plays.filter((_, k) => !out[k]);
    if (!left.length) return out;
    const r = kept(mute, 'json') ? null : await movementsOf(v.folder, made[i].module, left, { signal: enough.signal, hears: (n) => tell(`${n.replace(/^plays\//, '')} in ${'AB'[i]}`) });
    if (!r) { if (!enough.signal.aborted) { silent.push('AB'[i]); enough.abort(); keep(mute, 'json', 'true'); } return null; }
    left.forEach((play, k) => { out[plays.indexOf(play)] = r[k]; if (!r[k].wrong) keep(v.moves(play), 'moves', serialize(r[k])); });
    v.played = left.length;
    return out;
  };
  // the sheets of those that differ most are made beside the pictures, too: that takes as long
  const moving = plays.length ? Promise.all([a, b].map(movesOf)).then(async (went) => {
    lap('movements', p);
    if (!went.every(Boolean)) return null;
    const moves = plays.flatMap((play, i) => went[1][i].figures.map((f, k) => { const g = went[0][i].figures[k]; return g && f.person && g.person && { play: path.basename(play.name, '.play'), who: f.label, lead: k === 0, number: k + 1, ...movesApart(g, f) }; }).filter((m) => m?.both)).sort((x, y) => y.weight - x.weight);
    const other = moves.filter((m) => movesInWords(m) !== 'the same'), q = performance.now(), drawn = await movesSheets(other.slice(0, 3), { a, b, out, game, plays });
    lap('sheets', q);
    return { went, moves, other, drawn };
  }) : Promise.resolve(null);
  moving.catch(() => {});
  try {
    const states = new Map(places.map((x) => [x.name, Promise.withResolvers()]));
    for (const w of states.values()) w.promise.catch(() => {});
    const work = async (side, mine, its) => {
      for (const place of its) {
        try {
          if (mine === 0) states.get(place.name).resolve(await side.state(place));
          const cameras = camerasOf(await states.get(place.name).promise);
          for (const view of VIEWS) await half(place.name, view, mine, await side.picture(place, cameras[view]), path.join(SHOTS, `${side.pictureKey(place, cameras[view])}.png`));
        } catch (e) { states.get(place.name).reject(e); if (e.name !== 'Stopped') throw e; if (!wrong.some((w) => w.what === e.message)) wrong.push({ where: e.where ?? place.name, what: e.message, fix: e.fix }); }
      }
    };
    const halves = new Map(), half = async (place, view, mine, png, file) => {
      const key = `${place}\n${view}`, had = halves.get(key) ?? halves.set(key, []).get(key), from = performance.now();
      had[mine] = { png, file, seen: looked(pointsOf(png)) };
      took.judging = Math.round((took.judging ?? 0) + performance.now() - from);
      if (!had[0] || !had[1]) return;
      halves.delete(key);
      const c = changed(had[0].seen, had[1].seen), { fields, ...numbers } = c;
      pairs.push({ place, view, ...numbers, melted: melted(c), weight: weightOf(c), words: inWords(c), files: had.map((h) => h.file), png: had.map((h) => h.png) });
      tell(`${pairs.length} of ${places.length * VIEWS.length} views`);
    };
    // the cameras stand where the older version's are, so what is known of the newer one is known only with those
    const knows = (side) => places.every((x) => { const had = kept(a.key('state', x.scene), 'json'); return had && Object.values(camerasOf(JSON.parse(had))).every((c) => isKept(side.pictureKey(x, c), 'png')); });
    // while one version is only looked up, two browsers draw the other
    const known = [a, b].map(knows), lanes = [a, b].flatMap((side, i) => {
      if (known[i] || !known[1 - i] || places.length < 2 || fits(game, 4) < 4) return [[side, i, places]];
      const second = new Side(versions[i], made[i], level);
      more.push(second);
      return [[side, i, places.filter((_, k) => k % 2 === 0)], [second, i, places.filter((_, k) => k % 2)]];
    });
    await Promise.all(lanes.map((l) => work(...l)));
    for (const s of more) { const first = s.folder === a.folder ? a : b; first.drawn += s.drawn; for (const [k, v] of Object.entries(s.spent)) first.spent[k] = (first.spent[k] ?? 0) + v; }
    lap('pictures', p);
    pairs.sort((x, y) => y.weight - x.weight);
    const seen = pairs.filter((x) => x.words !== 'the same'), files = await sheets(b.stage ?? a.stage, seen, { out, game, names: [a.short, b.short] });
    if (seen.length) lines.push('What changed most in the places:', ...seen.slice(0, 14).map((x, i) => `  ${String(i + 1).padStart(2)}  ${`${x.place}, ${x.view}`.padEnd(26)} ${x.words}`), ...(seen.length > 14 ? [`  and ${seen.length - 14} more, each less`] : []));
    const same = pairs.filter((x) => x.words === 'the same');
    if (same.length) lines.push(`  the same: ${[...new Set(same.map((x) => x.place))].map((n) => { const v = same.filter((x) => x.place === n); return v.length === VIEWS.length ? n : `${n} (${v.map((x) => x.view).join(', ')})`; }).join(', ')}`);
    const { went = null, moves = [], other = [], drawn = [] } = await moving ?? {};
    for (const r of went?.flat() ?? []) if (r.wrong && !wrong.some((w) => w.what === r.wrong)) wrong.push({ where: r.name, what: r.wrong, fix: 'Run orc play on it there.' });
    if (silent.length) lines.push(`The movements aren't compared: the engine of ${silent[0]} doesn't tell yet how its figures stand`);
    if (moves.length) lines.push('What changed most in the movements, hips in points of 100 for standing upright:', ...(other.length ? other.slice(0, 10).map((m, i) => `  ${String(i + 1).padStart(2)}  ${`${m.play}, ${m.who}`.padEnd(26)} ${movesInWords(m)}`) : ['  nothing: all figures move as before']), ...(other.length > 10 ? [`  and ${other.length - 10} more, each less`] : []));
    files.push(...drawn);
    const lost = pairs.filter((x) => x.melted), hints = lost.length ? [{ where: `${lost[0].place}, ${lost[0].view}`, what: `detail got lost ${lost[0].words.replace(/^DETAIL LOST /, '')}${lost.length > 1 ? `. And less in ${lost.length - 1} more of ${pairs.length} views: ${[...new Set(lost.slice(1).map((x) => x.place))].slice(0, 6).join(', ')}` : ''}`, fix: `Look at the first rows of ${files[0]}. If it isn't meant so, look at what changed in assets/ and in the shaders.` }] : [];
    const drift = drifted(pairs);
    if (drift.length) hints.push({ what: driftInWords(drift, pairs.length), fix: 'Several changes that are right by themselves add up here. Look at places-1.png, and lay a scene beside a picture of what it is meant to be: orc see SCENE --at 1s --match FILE.' });
    hints.push(...gathered(moves));
    Object.assign(took, { all: Math.round(performance.now() - began), a: a.spent, b: b.spent });
    lines.push(`in ${(took.all / 1000).toFixed(0)} s: builds ${(took.builds / 1000).toFixed(1)}, pictures ${(took.pictures / 1000).toFixed(1)} (${a.drawn + b.drawn} drawn, ${pairs.length * 2 - a.drawn - b.drawn} from before)${went ? `, movements ${(took.movements / 1000).toFixed(1)} beside them (${plays.length} plays in both, ${(a.played ?? 0) + (b.played ?? 0)} played anew)` : ''}`);
    makeRoom();
    return { verdict: wrong.length ? 'fail' : 'pass', pictures: files, problems: wrong, ...(hints.length && { hints }), a: a.label, b: b.label, apart, places: pairs.map(({ png, ...x }) => x), movements: moves, anew: { pictures: a.drawn + b.drawn, plays: (a.played ?? 0) + (b.played ?? 0) }, took, lines };
  } finally { await Promise.all([a, b, ...more].map((s) => s.close())); }
}
/** The plays that both versions have, in the newer one's words. */
function playsOf(a, b, asked) {
  if (asked === 'none') return [];
  const list = (folder) => { const at = path.join(folder, 'plays'); return fs.existsSync(at) ? fs.readdirSync(at).filter((f) => f.endsWith('.play')).map((f) => f.slice(0, -5)) : []; }, here = list(b), both = here.filter((p) => list(a).includes(p));
  const names = asked === undefined || asked === 'all' ? both : asked.split(',').map((s) => s.trim());
  return names.map((n) => { if (!here.includes(n)) throw stopped(`there is no play ${n} in the newer version`, `There are: ${here.join(', ') || 'none'}.`); const play = loadPlay(b, n); if (play.wrong.length) throw stopped(`${play.name} can't be read: ${badLines(play)[0].what}`, badLines(play)[0].fix); return play; });
}
/** The figures of both at the steps round the one that differs most, from two sides. They are made in a thread of their own: a play goes on for seconds without a pause, and nobody else waits for it. */
async function movesSheets(all, { a, b, out, game, plays }) {
  const jobs = all.map((m, i) => {
    const play = plays.find((p) => path.basename(p.name, '.play') === m.play), from = Math.max(0, m.step - 24), file = path.join(out, `moves-${i + 1}.png`);
    return { file, play: m.play, key: sumOf(JSON.stringify([a.moves(play), b.moves(play), poser(), m.who, m.lead, from])), argv: [m.play, '--from', String(from), '--to', String(from + 48), '--every', '6', '--sides', 'left,front left', '--beside', a.folder, '--out', file, ...(m.lead ? [] : ['--who', m.who])] };
  });
  const left = jobs.filter((j) => { const had = kept(j.key, 'png'); if (had) fs.writeFileSync(j.file, had); return !had; });
  if (left.length) await new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: { sheets: { folder: b.folder, jobs: left.map(({ play, argv }) => ({ play, argv })) } } }); w.on('error', fail); w.on('exit', done); });
  for (const j of left) if (fs.existsSync(j.file)) keep(j.key, 'png', fs.readFileSync(j.file));
  return jobs.filter((j) => fs.existsSync(j.file)).map((j) => path.relative(game, j.file).split(path.sep).join('/'));
}
/** What that thread does. All sheets share a browser and the world of each version: to make those is most of the work. */
async function drawSheets({ folder, jobs }) {
  const worlds = new Map(), browser = launch({ card: onCard() });
  browser.catch(() => {});
  const shared = { browser, level: 1, begin: (at, module) => { const its = path.resolve(at); return worlds.get(its) ?? worlds.set(its, beginnings(module, { pictures: false })).get(its); } };
  try {
    for (const { play, argv } of jobs) try { await pose(argv, { folder, shared }); } catch (e) { if (e.name !== 'Stopped') throw e; tell(`${play} can't be drawn: ${e.message}`); }
  } finally { await (await browser.catch(() => null))?.close().catch(() => {}); }
}
const some = (all, n = 4) => `${all.slice(0, n).map((f) => path.basename(f)).join(', ')}${all.length > n ? ', ..' : ''}`;

/** Pairs below each other, eight on a sheet: both whole, and the part that changed most of both, larger. */
async function sheets(stage, pairs, { out, game, names }) {
  const files = [], own = stage ? null : await Stage.paper();
  try {
    for (let i = 0; i < Math.min(pairs.length, 24); i += 8) {
      const rows = pairs.slice(i, i + 8).map((x, k) => ({ name: `${i + k + 1}  ${x.place}, ${x.view}`, words: x.words, melted: x.melted, at: x.at, png: x.png.map((b) => b.toString('base64')) })), file = path.join(out, `places-${i / 8 + 1}.png`);
      const b64 = await (await (stage ?? own).desk()).evaluate(async ({ rows, names }) => {
        const [text, w, h, c] = [210, 420, 236, 274], high = h + 6, paper = new OffscreenCanvas(text + 2 * w + 2 * c + 12, 26 + rows.length * high), g = paper.getContext('2d');
        g.fillStyle = '#12151b';
        g.fillRect(0, 0, paper.width, paper.height);
        g.textBaseline = 'top';
        g.imageSmoothingQuality = 'high';
        g.font = '600 14px system-ui, "Segoe UI", sans-serif';
        g.fillStyle = '#ffd166';
        names.forEach((n, k) => { g.fillText(`${'AB'[k]}  ${n}`, text + k * (w + 4) + 4, 6); g.fillText(`${'AB'[k]}, closer`, text + 2 * (w + 4) + k * (c + 4) + 4, 6); });
        for (const [k, r] of rows.entries()) {
          const y = 26 + k * high, [x0, y0, bw, bh] = r.at;
          g.fillStyle = '#fff';
          g.font = '600 14px system-ui, "Segoe UI", sans-serif';
          g.fillText(r.name, 8, y + 6, text - 14);
          g.font = '13px system-ui, "Segoe UI", sans-serif';
          let line = y + 30;
          for (const part of r.words.split(', ')) {
            g.fillStyle = part.startsWith('DETAIL') ? '#ff6b6b' : '#c9d1de';
            let said = '';
            for (const word of `${part}`.split(' ')) { if (g.measureText(`${said} ${word}`).width > text - 18) { g.fillText(said, 8, line); line += 17; said = word; } else said = said ? `${said} ${word}` : word; }
            g.fillText(said, 8, line);
            line += 20;
          }
          for (const [n, b] of r.png.entries()) {
            const image = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))])), x = text + n * (w + 4), s = Math.min(c / bw, h / bh);
            g.drawImage(image, x, y, w, h);
            g.strokeStyle = r.melted ? '#ff6b6b' : '#ffffffb0';
            g.lineWidth = 1.5;
            g.strokeRect(x + x0 / image.width * w, y + y0 / image.height * h, bw / image.width * w, bh / image.height * h);
            g.drawImage(image, x0, y0, c / s, h / s, text + 2 * (w + 4) + n * (c + 4), y, c, h);
            image.close();
          }
        }
        const bytes = new Uint8Array(await (await paper.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return btoa(s);
      }, { rows, names });
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(file, Buffer.from(b64, 'base64'));
      files.push(path.relative(game, file).split(path.sep).join('/'));
    }
  } finally { await own?.close(); }
  return files;
}

if (!isMainThread && workerData?.sheets) await drawSheets(workerData.sheets);
