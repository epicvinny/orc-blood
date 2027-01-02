// orc pose: how a figure stands and moves, from all sides at once, in a bare studio. The game plays without a picture (takes.mjs), and a small page of its own draws what came of it
// (../studio). So it takes seconds, and nothing of the game stands in the way.
import fs from 'node:fs';
import path from 'node:path';
import { STEPS } from '../web/game.js';
import { steps as readSteps } from '../web/play.js';
import { SIDES } from '../studio/scene.js';
import { CURVES, measured, reach, strange } from '../studio/measure.js';
import { COLUMNS } from '../studio/making.js';
import { opened as openedGlb } from '../studio/model.js';
import { Figure, packed } from '../studio/take.js';
import { launch, onCard } from './browser.mjs';
import { filmAsked, filmed } from './pose-film.mjs';
import { ledAt, ledIn, ledInWords, rowsOfLed } from './leading.mjs';
import { inLine } from './line.mjs';
import { asPlayed } from './marks.mjs';
import { badLines, loadPlay } from './play.mjs';
import { assetsOf, build, findGame, short } from './project.mjs';
import { noLink, options, stopped, tell } from './say.mjs';
import { listen, LONG, serving, where, workshop, wornBy } from './pose-page.mjs';
import { clipsOf, ofClip, ofPlay } from './takes.mjs';
import { keysIn, rowsOf, rowsOfKeys, verdictOf } from './trace.mjs';

const NAMES = Object.keys(SIDES);
export const help = `orc pose PLAY|MARK [--at TIME | --from TIME --to TIME [--every N]] [--who NAME] [--sides all] [--out FILE.png] [--json]
orc pose FILE.glb|FILE.bvh --clip NAME [--on FIGURE.glb]
orc pose [PLAY|MARK|FILE] --open [--port N]
  A figure from all sides in one picture, in a bare studio, with the height of its hips, its knees, its speed and its feet below it. The pose is the very last one: after choosing,
  blending, planting, leaning and reaching. It needs no graphics card to play and draws in seconds.
  --at TIME      one moment from ten sides. --at 2.1s, --at 126 (steps), in a mark --at -2s before the key. Without any time it takes the moment that looks worst
  --from, --to   a stretch of time: moments beside each other, sides below each other. --every 2: each second step (else ten moments)
  --who NAME     another figure: a part of its file's name, or its number in the list that orc pose gives
  --with METRES  also those who stand so near
  --beside WHAT  the same moments of something else in a row below: the folder of another version of the game, FILE.glb:CLIP, FILE.bvh, or a clip of this game. --over lays it on
                 the first. --shift TIME begins a clip so much later
  --sides LIST   front, front left, left, back left, back, back right, right, front right, above, low; or all
  --bones --axes --path --clip-too   lines of the bones, axes of the joints, ways of hips, hands and feet, and the pose of its clip alone in amber
  --ghosts N     its last N poses, 5 steps apart
  --plain        without its pictures, in clay. --no-skin: only the bones
  --near PART    close to hips, head, handL, handR, kneeL, footR, ..
  --film FILE    beside a film of somebody else (.mp4, .webm), both at the same moment, as a film that plays once as fast as it was and once slowly, and as a sheet of ten moments.
                 --at-ref SECOND of that film belongs to --at; --for 3s; --crop X,Y,W,H takes a part of it; --sides is the one side from which it shows him (right);
                 --slow 3, or 1 for not at all. With --beside the other version stands there, too
  --open         a page instead, with every play, mark, figure and movement of the game to choose from: all sides at once, forwards and backwards in any speed, turned freely.
                 What changes in the folder is taken anew by itself, and the version before the change can be laid beside it. It stays until Ctrl+C
  --as-played    a mark with the build that was played`;

const AIMS = { head: ['head', 5], neck: ['neck', 5], hips: ['hips', 3], handL: ['handL', 6], handR: ['handR', 6], elbowL: ['elbowL', 5], elbowR: ['elbowR', 5], kneeL: ['kneeL', 5], kneeR: ['kneeR', 5], footL: ['heelL', 5], footR: ['heelR', 5] };

/** A take for the small page that draws pictures of it. */
const shown = ({ about, floats }, models, film) => listen(serving((name) => (name === 'film' ? file_(film) : name === 'take.json' ? JSON.stringify(about) : name === 'take.bin' ? Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength) : name.startsWith('model/') ? file_(models.get(name.slice(6))) : null)));
const file_ = (at) => (at === undefined || Buffer.isBuffer(at) ? at ?? null : fs.readFileSync(at));

/** Which moments and sides a picture shows. */
function plan(named, take, worst) {
  const last = take.frames - 1, frame = (step) => Math.max(0, Math.min(last, step - take.first));
  const sides = (given, or) => { if (!given) return or; if (given === 'all') return NAMES; return given.split(',').map((s) => { const k = s.trim().replace(/[-_]/g, ' '), full = NAMES.find((n) => n === k); if (!full) throw stopped(`there is no side "${s}"`, `There are: ${NAMES.join(', ')}; or all.`); return full; }); };
  if (named.spans) {
    const every = named.every ?? Math.max(1, Math.ceil(last / 9)), frames = [];
    for (let i = 0; i <= last; i += every) frames.push(i);
    return { frames, sides: sides(named.sides, ['left', 'front left', 'front', 'back', 'right']), from: 0, to: last };
  }
  const at = named.at === null ? worst : frame(named.at);
  return { frames: [at], sides: sides(named.sides, NAMES), from: Math.max(0, at - 90), to: Math.min(last, at + 90) };
}

/** `folder`: the game's, where that isn't the current one. */
/** `shared`, for several sheets in a row: { browser, begin(folder, module) } with the world of each game, which is most of the work. */
export async function pose(argv, { json = false, folder = '.', shared = null } = {}) {
  const { named, plain } = options(argv, { at: true, from: true, to: true, every: true, who: true, with: true, beside: true, over: false, shift: true, sides: true, out: true, clip: true, on: true, tall: true, bones: false, axes: false, path: false, 'clip-too': false, ghosts: true, plain: false, 'no-skin': false, near: true, open: false, port: true, 'as-played': false, film: true, 'at-ref': true, for: true, crop: true, slow: true });
  if (plain.length > 1 || !plain.length && !named.open) throw stopped(plain.length ? 'orc pose looks at one thing at a time' : 'it does not say what to look at', 'Name a play, a mark or a file: orc pose win --at 2s, orc pose mark-3, orc pose assets/man.glb --clip Run');
  const began = performance.now(), took = {}, lap = (name, from) => { took[name] = Math.round(performance.now() - from); }, [what] = plain, isFile = /\.(glb|bvh)$/i.test(what ?? '');
  const time = (k) => { const w = named[k]; if (w === undefined) return null; if (/^0+(\.0+)?s?$/.test(w)) return 0; const n = readSteps(w.replace(/^-/, '')); if (!n || (w.startsWith('-') && k === 'every')) throw stopped(`--${k} ${w} is no time`, 'Write steps, such as 126, or seconds, such as 2.1s.'); return w.startsWith('-') ? -n : n; };
  if (!named.open && named.at !== undefined && (named.from !== undefined || named.to !== undefined)) throw stopped('--at is one moment, and --from with --to a stretch of time', 'Take one of them.');
  const [at, from, to, every] = ['at', 'from', 'to', 'every'].map(time), spans = named.from !== undefined || named.to !== undefined || named.every !== undefined, ghosts = named.ghosts === undefined ? 0 : Number(named.ghosts);
  if (!(Number.isInteger(ghosts) && ghosts >= 0 && ghosts <= 12)) throw stopped('--ghosts is a number from 0 to 12', 'For example: --ghosts 5');
  if (named.near !== undefined && !AIMS[named.near]) throw stopped(`orc pose knows no part "${named.near}"`, `There are: ${Object.keys(AIMS).join(', ')}.`);
  for (const k of ['at-ref', 'for', 'crop', 'slow']) if (named[k] !== undefined && named.film === undefined) throw stopped(`--${k} goes with --film`, 'For example: orc pose win --film other.mp4 --at-ref 1.0 --at 1s --for 3s');
  const asked = named.film === undefined ? null : filmAsked(named);
  if (asked && named.open) throw stopped('--film and --open don\'t go together', 'Take one of them.');
  let game = null;
  try { game = findGame(folder); } catch (e) { if (e.name !== 'Stopped' || !isFile) throw e; }
  if (named.open) return stays(game, what, named, { at, from, to, spans, json });
  // the browser takes a moment to begin, and the game does, too: both at once
  const starts = performance.now(), browser = shared?.browser ?? launch({ card: onCard() }).then((b) => { lap('browser', starts); return b; });
  browser.catch(() => {});
  try {
    // a film needs a little more on both sides, for its camera follows him softly
    const begins = asked && (at !== null && at < 0 && !isFile ? (loadPlay(game, what).mark?.step ?? 0) + at : at ?? 0);
    const t = await takeOf(game, what, named, asked ? { from: Math.max(0, begins - 20), to: begins + Math.round(asked.long * STEPS) + 20, spans: true, lap, shared } : { at, from, to, spans, lap, shared });
    if (t.wrong) return { verdict: 'fail', problems: t.wrong, lines: t.lines };
    const { taken, models, title, notes } = t;
    if (named.beside !== undefined) { const t = performance.now(); await besides(named, { taken, models, game, play: isFile ? null : loadPlay(game, what), shift: time('shift') ?? 0, shown: isFile ? path.resolve(named.on ?? what) : null, shared }); lap('beside', t); } else if (named.over) throw stopped('--over goes with --beside', 'For example: orc pose win --beside ../before --over');
    // a skeleton without a skin is drawn by its bones
    for (const { about, steps } of taken.all) for (const x of steps) if (x) x.held = x.held.filter((h) => models.has(h.file));
    const making = makingOf(taken);
    const pack = packed({ title, first: taken.first, said: [...rowsOfKeys(taken), ...rowsOfLed(taken.all[0].steps), ...rowsOf(taken.words ?? [])], ...(making && { making }) }, taken.all), figure = new Figure({ ...pack.about.figures[0], frames: pack.about.frames }, pack.floats), m = measured(figure), odd = figure.person ? strange(figure, m) : [];
    const bare = named['no-skin'] || !figure.file, server = await shown(pack, models, asked?.file);
    const show = { bones: !!named.bones || bare, axes: !!named.axes, path: !!named.path, clip: !!named['clip-too'], ghosts, skin: !bare, held: true, lines: figure.person, feet: true };
    for (const f of pack.about.figures) if (named.plain) f.plain = true;
    try {
      if (asked) {
        const from = performance.now();
        if (!figure.there(begins - taken.first)) throw stopped(`there is no ${figure.label} at step ${begins}`, 'Choose another moment with --at.');
        const f = await filmed(await browser, server, { game, named, asked, at: begins - taken.first, frames: pack.about.frames, title, first: taken.first }), led = ledIn(taken.all[0].steps, taken.first), say = (at) => (game ? short(game, at) : at);
        lap('film', from);
        took.all = Math.round(performance.now() - began);
        return { verdict: 'pass', figure: figure.label, ...f, film: say(f.film), sheet: say(f.sheet), ...(led && { led }), took, lines: [
          `${say(f.film)} (${f.width} x ${f.height}): ${(f.pictures / STEPS).toFixed(2)} s, ${f.of.file} from ${f.of.from.toFixed(2)} s on beside ${title} from step ${f.steps[0]} on${asked.slow > 1 ? `, and then once more ${asked.slow} times as slow` : ''}`,
          `${say(f.sheet)}: moments of it, the film above`, ...[keysIn(taken.keys ?? [], f.steps[0], f.steps[1])].filter(Boolean), ...(f.of.long - f.of.from < asked.long && named.for !== undefined ? [`The film ends ${(f.of.long - f.of.from).toFixed(2)} s after that.`] : []), ...(led ? ledInWords(led, { most: 4 }) : []), ...notes, `in ${(took.all / 1000).toFixed(1)} s: ${Object.entries(took).filter(([k]) => k !== 'all').map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(', ')}`] };
      }
      const p = plan({ ...named, at: t.at, spans, every }, pack.about, odd.find((o) => o.key === 'hips')?.frame ?? Math.floor((pack.about.frames - 1) / 2));
      const files = await draw(await browser, server, { game, named, p, show, pack, figure, title, lap });
      const lines = [], tellOf = (i) => wordsOf(figure, m, i, taken.first);
      const its = taken.all[0].steps, led = ledIn(its, taken.first);
      if (p.frames.length === 1) lines.push(tellOf(p.frames[0]), ...(its[p.frames[0]]?.lead ? ledAt(its[p.frames[0]]) : []));
      else if (led) lines.push(...ledInWords(led, { most: 4 }));
      if (making?.steps[at_(p, odd)]) lines.push(`why, at step ${at_(p, odd) + taken.first}: ${making.steps[at_(p, odd)].says}`);
      if (figure.person) {
        const all = m.hips.filter((v) => v !== null).sort((a, b) => a - b), low = odd.find((o) => o.key === 'hips'), knee = odd.find((o) => o.key === 'knee'), jump = odd.find((o) => o.key === 'jump');
        lines.push(`${figure.label}, steps ${taken.first} to ${taken.first + pack.about.frames - 1}: hips ${Math.round(all[0])} to ${Math.round(all.at(-1))}% of standing (${figure.stands.toFixed(2)} m), mostly ${Math.round(all[all.length >> 1])}%; lowest at step ${low.frame + taken.first}${knee ? `; deepest standing knee ${Math.round(knee.value)}° at step ${knee.frame + taken.first}` : ''}${jump ? `; largest jump of the hips ${(jump.value / 100 * figure.stands * 100).toFixed(1)} cm at step ${jump.frame + taken.first}` : ''}`);
      } else lines.push(`${figure.label} is not built like a person, or its joints have other names: no heights and no angles.`);
      if (taken.there?.length > 1) lines.push(`also there: ${taken.there.filter((t) => !t.lead).map((t) => `${t.number} ${t.file} (${t.steps} steps)`).join(', ')}. --who takes another one`);
      for (const n of notes) lines.push(n);
      took.all = Math.round(performance.now() - began);
      return { verdict: 'pass', pictures: files.map((f) => f.short), figure: figure.label, ...(led && { led }), standing: figure.stands, first: taken.first, frames: pack.about.frames, shown: p.frames.map((i) => i + taken.first), sides: p.sides, strange: odd.map((o) => ({ ...o, step: o.frame + taken.first })), curves: Object.fromEntries([...CURVES.map((c) => c.key), 'low'].map((k) => [k, m[k].map((v) => (v === null ? null : Math.round(v * 100) / 100))])), down: m.down, there: taken.there, took, lines: [...files.map((f) => `${f.short}: ${f.width} x ${f.height}`), ...lines, `in ${(took.all / 1000).toFixed(1)} s`], problems: files.flatMap((f) => f.wrong).slice(0, 3).map((w) => ({ what: w, fix: 'The studio of orc pose draws wrongly. Please report it with this line.' })) };
    } finally { server.close(); server.closeAllConnections(); }
  } finally { if (!shared) await (await browser.catch(() => null))?.close().catch(() => {}); }
}

/** What is looked at, as plain numbers: { taken, models, title, notes, at }, or { wrong, lines } when the game or the play is at fault. */
async function takeOf(game, what, named, { at = null, from = null, to = null, spans = false, lap = () => {}, says = () => {}, shared = null } = {}) {
  const models = new Map(), notes = [];
  if (/\.(glb|bvh)$/i.test(what)) {
    let bytes, taken;
    try { bytes = fs.readFileSync(path.resolve(what)); } catch (e) { throw stopped(`${what} can't be read (${e.code})`, 'Name a .glb or .bvh on this computer.'); }
    const clips = clipsOf(bytes);
    if (/\.glb$/i.test(what) && (clips.length !== 1 && named.clip === undefined || named.clip !== undefined && !clips.includes(named.clip))) throw stopped(named.clip === undefined ? 'it does not say which clip' : `${what} has no clip ${named.clip}`, clips.length ? `It has: ${clips.join(', ')}. For example: --clip ${clips[0]}` : 'It has no clips at all.');
    // movements without a skin are seen on the figure of this game that they fit, or as bones
    const json = /\.glb$/i.test(what) && !/\.bvh$/i.test(named.on ?? '') ? openedGlb(bytes).json : null, bones = json && named.on === undefined && !json.meshes?.length, worn = bones && game ? wornBy(game, json) : null;
    const wears = named.on ?? worn, on = wears ? fs.readFileSync(path.resolve(wears)) : null, body = path.resolve(wears ?? what), key = path.basename(body);
    if (bones) notes.push(worn ? `${path.basename(what)} holds movements without a skin: they are seen on ${short(game, worn)}. --on FIGURE.glb takes another one.` : `${path.basename(what)} holds movements without a skin, so these are its bones. --on FIGURE.glb shows them on a figure.`);
    try { taken = ofClip(bytes, { clip: named.clip ?? clips[0] ?? null, name: path.resolve(what), file: /\.glb$/i.test(body) && (!bones || worn) ? key : null, on, tall: Number(named.tall ?? 0), from: from ?? 0, to: to ?? Infinity }); } catch (e) { if (e.name === 'Stopped') throw e; throw stopped(`this clip can't be posed: ${e.message}`, 'orc model says more about the file.', what); }
    if (!bones || worn) models.set(key, body);
    return { taken, models, notes, at, title: `${path.basename(what)}${named.clip ? ` ${named.clip}` : ''}` };
  }
  const play = { ...loadPlay(game, what), ...(shared && { level: shared.level }) }, { mark } = play;
  if (play.wrong.length) return { wrong: badLines(play), lines: [] };
  if (named['as-played'] && !mark) throw stopped('--as-played goes with a mark', 'For example: orc pose mark-3 --as-played');
  const back = (n) => (n === null || n >= 0 ? n : mark ? Math.max(0, mark.step + n) : (() => { throw stopped('a time below 0 counts back from the key in a mark', 'Else say the time from the beginning.'); })());
  says('builds');
  const t = performance.now(), made = named['as-played'] ? asPlayed(mark) : await inLine(game, 'orc pose', () => build(game, { quick: true }));
  lap('build', t);
  if (!made.module) return { wrong: made.problems, lines: ['The game doesn\'t build, so nobody can be posed.'] };
  says('plays');
  // a single moment is seen with a little of what is round it
  const first = spans ? back(from) ?? mark?.from ?? 0 : at !== null ? Math.max(0, back(at) - 90) : mark?.from ?? 0, last = spans ? back(to) ?? Infinity : at !== null ? back(at) + 90 : Infinity, s = performance.now();
  const taken = await ofPlay(game, made.module, play, { from: first, to: last, who: named.who ?? null, others: Number(named.with ?? 0), makes: true, hears: tell, begin: shared?.begin(game, made.module) ?? null });
  lap('play', s);
  if (taken.parts) notes.push(`This is not quite what was played: from step ${taken.parts.step} on the game goes another way${taken.parts.name ? ` (${taken.parts.name} is ${taken.parts.now}, and it was ${taken.parts.was})` : ''}. ${named['as-played'] ? '' : '--as-played shows it as it was.'}`);
  const assets = assetsOf(game);
  for (const { about, steps } of taken.all) for (const f of [about.file, ...steps.flatMap((x) => x?.held.map((h) => h.file) ?? [])]) if (f && assets.has(f)) models.set(f, assets.get(f));
  return { taken, models, notes, at: at === null ? null : back(at), title: `${play.name.replace(/^.*\//, '').replace(/\.play$/, '')}${mark?.note ? `: ${mark.note}` : ''}` };
}
/** What each part of its making did to the hips of the first figure, in centimetres, and the sentence for each step. */
function makingOf({ all: [{ about, makes }] }) {
  if (!makes) return null;
  const known = makes.map((m, step) => m && { step, ...m }).filter(Boolean);
  return { names: COLUMNS, steps: Array.from({ length: makes.length }, (_, i) => makes[i] && { by: Object.fromEntries(makes[i].heights.filter((h) => Math.abs(h.by) >= 0.001).map((h) => [h.name, Math.round(h.by * 1000) / 10])), says: verdictOf({ step: i, ...makes[i] }, about.stands, known) }) };
}
/** The step that the reason is told of: the one that is shown, or of many the one with the lowest hips. */
const at_ = (p, odd) => (p.frames.length === 1 ? p.frames[0] : odd.find((o) => o.key === 'hips')?.frame ?? p.frames[0]);
function wordsOf(f, m, i, first) {
  const c = f.clip(i), n = (v, d = 0) => (v === null || v === undefined ? '-' : v.toFixed(d));
  return `step ${i + first} (${((i + first) / STEPS).toFixed(2)} s): ${c ? `${c.name} at ${c.second.toFixed(2)} s${c.share < 0.995 ? `, ${Math.round(c.share * 100)}% of it` : ''}; ` : ''}hips ${n(m.hips[i])}% of standing, in the clip alone ${n(m.clipHips[i])}%; knees ${n(m.kneeL[i])} and ${n(m.kneeR[i])} degrees, the lowest ${n(m.low[i], 2)} m up; trunk ${n(m.lean[i])} degrees ahead, in the clip alone ${n(m.clipLean[i])}; ${n(m.speed[i], 1)} m/s; ${m.down.L[i] ? 'left' : ''}${m.down.L[i] && m.down.R[i] ? ' and ' : ''}${m.down.R[i] ? 'right' : ''}${m.down.L[i] || m.down.R[i] ? ' foot down' : 'no foot down'}`;
}

async function draw(browser, server, { game, named, p, show, pack, figure, title, lap }) {
  const from = performance.now(), page = await browser.newPage(), one = p.frames.length === 1, out = named.out ? path.resolve(named.out) : path.join(game ?? process.cwd(), game ? '.orc/pose/pose.png' : 'pose.png');
  await page.goto(where(server, `?sheet${onCard() ? '' : '&software'}`));
  await page.waitForFunction(() => window.sheet);
  // not more on one picture than one can still see
  const wide = one ? 5 : p.frames.length, tile = one ? [310, 400] : [Math.max(112, Math.min(230, Math.floor(1560 / wide))), 0], most = one ? 10 : 5, files = [];
  // as wide as the stride needs it, and no emptier
  if (!one) tile[1] = Math.round(tile[0] / Math.max(0.62, Math.min(1.25, (reach([figure], p.frames) + figure.tall * 0.10) / (figure.tall * 0.60))));
  const near = named.near && figure.person ? AIMS[named.near] : null, per = one ? 1 : Math.max(1, Math.floor(1600 / (tile[0] + 2)));
  for (let c = 0; c < p.frames.length; c += per) for (let s = 0; s < p.sides.length; s += most) {
    const frames = p.frames.slice(c, c + per), sides = p.sides.slice(s, s + most), part = near ? figure.roles[near[0]] : undefined, aim = part === undefined ? undefined : (figure.joint(frames[0], part)[1] - figure.feet(frames[0])[1]) / figure.tall;
    const r = await page.evaluate((spec) => window.sheet(spec), { frames, sides, tile, title, note: figure.label, show, from: p.from, to: p.to, lanes: pack.about.making ? 250 : 190, over: !!named.over, ...(near && { zoom: near[1], aim, part }) });
    const many = Math.ceil(p.frames.length / per) * Math.ceil(p.sides.length / most), { dir, name, ext } = path.parse(out), file = many > 1 ? path.join(dir, `${name}-${files.length + 1}${ext || '.png'}`) : out;
    if (game) noLink(game, file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.png, 'base64'));
    files.push({ short: game ? short(game, file) : file, width: r.width, height: r.height, wrong: r.wrong });
  }
  lap('draw', from);
  return files;
}

/** Something else in step with what was taken: its figures come behind the others, as the second version. */
async function besides(named, { taken, models, game, play, shift, shown, shared = null }) {
  const what = named.beside, frames = Math.max(...taken.all.map((f) => f.steps.length)), last = taken.first + frames - 1, second = (r, name) => taken.all.push(...r.all.map(({ about, steps }) => ({ about: { ...about, set: 1, label: name }, steps })));
  const folder = fs.statSync(path.resolve(what), { throwIfNoEntry: false })?.isDirectory();
  if (folder) {
    if (!play) throw stopped('the folder of a game goes beside a play or a mark', 'Beside a clip put another clip: --beside FILE.glb:CLIP');
    const its = findGame(path.resolve(what)), made = await inLine(its, 'orc pose', () => build(its, { quick: true })), assets = assetsOf(its);
    if (!made.module) throw stopped(`the game in ${what} doesn't build: ${made.problems[0]?.what}`, 'Run orc check there.');
    const r = await ofPlay(its, made.module, { ...play, mark: undefined, ...(shared && { level: shared.level }) }, { from: taken.first, to: last, who: named.who ?? null, hears: tell, begin: shared?.begin(its, made.module) ?? null });
    // both may have a file of the same name
    for (const { about, steps } of r.all) { const mine = (f) => { if (!f || !assets.has(f)) return f; models.set(`2/${f}`, assets.get(f)); return `2/${f}`; }; about.file = mine(about.file); for (const s of steps) if (s) s.held = s.held.map((h) => ({ ...h, file: mine(h.file) })); }
    return second(r, path.basename(its));
  }
  const [, file, clip] = /^(.+\.(?:glb|bvh))(?::(.+))?$/i.exec(what) ?? [], names = game ? assetsOf(game) : new Map(), at = file ? path.resolve(file) : [...names].find(([f, at]) => /\.glb$/i.test(f) && clipsOf(fs.readFileSync(at)).includes(what))?.[1];
  if (!at || !fs.existsSync(at)) throw stopped(`there is no ${what} to put beside it`, 'Name the folder of a game, FILE.glb:CLIP, FILE.bvh, or a clip of this game.');
  const bytes = fs.readFileSync(at), clips = clipsOf(bytes), its = file ? clip ?? (clips.length === 1 ? clips[0] : null) : what;
  if (clips.length && !clips.includes(its)) throw stopped(its ? `${file} has no clip ${its}` : `it does not say which clip of ${file}`, `It has: ${clips.join(', ')}. For example: --beside ${file}:${clips[0]}`);
  // on the same figure where the joints have the same names, else as its bones alone
  const lead = taken.all[0].about, body = lead.file ? models.get(lead.file) ?? shown : null, on = body && ofClip.fits(bytes, fs.readFileSync(body)) ? fs.readFileSync(body) : null;
  // a clip that the figure itself plays begins where the figure has it
  const same = taken.all[0].steps.findIndex((s) => s?.clip?.name === its), late = named.shift === undefined && same >= 0 ? same - Math.round(taken.all[0].steps[same].clip.second * STEPS) : shift;
  second(ofClip(bytes, { clip: its, name: at, file: on ? lead.file : null, on, tall: on ? 0 : lead.tall, from: -late, to: frames - 1 - late, loop: true }), its ?? path.basename(at));
}

/** The page, until somebody ends it. What is named comes first, and everything else of the game can be chosen there. */
async function stays(game, what, named, { at, from, to, spans, json }) {
  const isFile = /\.(glb|bvh)$/i.test(what ?? ''), port = named.port === undefined ? 0 : Number(named.port), extra = [], assets = game ? assetsOf(game) : new Map();
  if (!(Number.isInteger(port) && port >= 0 && port < 65536)) throw stopped('--port is a number below 65536', 'For example: --port 4175');
  let first = null;
  if (isFile) {
    const full = path.resolve(what), ours = [...assets].find(([, f]) => f === full)?.[0], file = ours ?? path.basename(full);
    if (!fs.existsSync(full)) throw stopped(`${what} can't be read (ENOENT)`, 'Name a .glb or .bvh on this computer.');
    const clips = clipsOf(fs.readFileSync(full));
    if (!ours) extra.push({ file, at: full, clips: clips.length ? clips : [''] });
    if (named.on !== undefined) extra.push({ file: path.basename(named.on), at: path.resolve(named.on), clips: [] });
    first = new URLSearchParams({ clip: `${file}:${named.clip ?? clips[0] ?? ''}`, ...(named.on !== undefined && { on: path.basename(named.on) }) }).toString();
  } else if (what) {
    const { mark, name } = loadPlay(game, what);
    first = new URLSearchParams({ [mark ? 'mark' : 'play']: path.basename(name, '.play'), ...(named.who && { who: named.who }) }).toString();
  }
  const files = new Map([...assets, ...extra.map((x) => [x.file, x.at])]);
  const take = async (id, says) => {
    const isFirst = id.toString() === first, clip = id.get('clip'), start = Number(id.get('from') ?? 0) || 0;
    let t, its = null;
    if (clip !== null) {
      const [, file, name] = /^(.*\.(?:glb|bvh)):(.*)$/i.exec(clip) ?? [], on = id.get('on');
      if (!files.has(file) || on && !files.has(on)) throw stopped(`there is no ${file && files.has(file) ? on : clip}`, 'Choose from the list.');
      its = files.get(file);
      t = await takeOf(game, its, { ...(name && { clip: name }), ...(on && on !== file && { on: files.get(on) }), ...(isFirst && { tall: named.tall }) }, isFirst ? { at, from, to, spans } : {});
      t.title = `${file}${name ? ` ${name}` : ''}`;
    } else {
      const name = id.get('play') ?? id.get('mark');
      if (!/^[^\\/]+$/.test(name)) throw stopped(`there is no play ${name}`, 'Choose from the list.');
      const span = isFirst && (spans || at !== null) ? { at, from, to, spans } : id.has('mark') ? {} : { from: start, to: start + LONG, spans: true };
      t = await takeOf(game, name, { ...(isFirst && { ...named, at: undefined }), ...(id.get('who') && { who: id.get('who') }) }, { ...span, says });
    }
    if (t.wrong) return { wrong: t.wrong[0] };
    const folder = named.beside !== undefined && fs.statSync(path.resolve(named.beside), { throwIfNoEntry: false })?.isDirectory();
    if (named.beside !== undefined && (isFirst || folder && !clip)) await besides(named, { ...t, game, play: clip ? null : loadPlay(game, id.get('play') ?? id.get('mark')), shift: named.shift === undefined ? 0 : readSteps(named.shift) ?? 0, shown: clip ? named.on ?? its : null });
    return { ...t, making: makingOf(t.taken) };
  };
  const { server, end } = await workshop({ game, take, first, extra: extra.filter((x) => x.clips.length || x.at), port });
  const url = where(server, `?${[at === null ? '' : `at=${at}`, named.over ? 'over' : ''].filter(Boolean).join('&')}`);
  if (json) console.log(JSON.stringify({ command: 'pose', verdict: 'pass', url, title: what ?? 'all figures and movements' }, null, 1)); else console.log(`${what ?? 'All figures and movements'}: ${url}\n  Choose a play or a movement on the left. What changes in the folder is taken anew by itself. Space plays, , and . change the speed, the arrows go a step. Ctrl+C ends it.`);
  await new Promise((done) => { for (const e of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(e, done); });
  end();
  return { plain: 0 };
}
