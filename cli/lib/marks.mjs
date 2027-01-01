// orc marks: moments that somebody kept with F8 on the page of `orc open` with ?stats. Each is a play that does the same again to the bit, with a picture, a word
// about it and what the game was like then. Any command that takes a play takes a mark by its name.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { BEFORE, FORM, Same, readInputs, readOutside } from '../web/diary.js';
import { STEPS, readNumbers } from '../web/game.js';
import { LEVELS, readPlay, writePlay } from '../web/play.js';
import { inLine } from './line.mjs';
import { remove } from './move.mjs';
import { assetsOf, build, findGame, newGame, reader, short, sum } from './project.mjs';
import { inOneLine, mayWrite, noLink, options, stopped } from './say.mjs';

export const help = `orc marks [NAME] [--json]
orc marks --take FILE.orcmark
orc marks --forget NAME...
  On the page of orc open or orc serve with ?stats, F8 keeps the last ${BEFORE} seconds of play, and F8 again writes a word about it. Without a name this lists
  them, the newest first. With one it plays that mark again and says whether the game in this folder still does the same.
  A mark lies in .orc/marks/ of the game's folder, or in the folder that ORC_MARKS names: NAME.play with every input since the game began,
  NAME.json and NAME.jpg. Every command that takes a play takes a mark: orc see mark-3, orc play mark-3.
  --as-played   play it with the build that was played, which is kept beside it, and not with the game as it is now
  --take FILE   a mark that a page elsewhere saved among the downloads
  --forget      deletes marks`;

/** So many bytes a mark may have when it comes: some hours of play with others. */
export const MOST_MARK = 256e6;
const NAME = /^mark-\d+$/;

/** Where a game's marks are. ORC_MARKS: one folder for several copies of a game. */
export const marksOf = (game, env = process.env) => (env.ORC_MARKS ? path.resolve(env.ORC_MARKS) : path.join(game, '.orc/marks'));
const buildAt = (folder, wasm) => path.join(folder, 'builds', `${wasm.slice(0, 16)}.wasm.gz`);

/** The parts of what the page sends: how long its head is, the head, the inputs, what came from outside, and a picture. */
export function unpack(bytes) {
  const no = (why) => { throw Error(`this is no mark: ${why}`); };
  if (bytes.length < 8) no('it is cut off');
  const long = bytes.readUInt32LE(0);
  if (long > bytes.length - 4) no('it is cut off');
  let head;
  try { head = JSON.parse(bytes.subarray(4, 4 + long).toString()); } catch { no('its head is no JSON'); }
  if (head?.mark !== FORM) no(`it is written in the form ${head?.mark}, and this orc reads ${FORM}`);
  const whole = (x) => Number.isInteger(x) && x >= 0, { parts, ...about } = head;
  if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(whole) || 4 + long + parts.reduce((a, b) => a + b, 0) !== bytes.length) no('its parts don\'t fit');
  if (!whole(about.step) || !whole(about.from) || !/^\d+$/.test(about.seed ?? '') || !(about.level in LEVELS) || typeof about.game !== 'string' || !Array.isArray(about.sums) || !Array.isArray(about.seconds)) no('something is missing in its head');
  const at = [4 + long, 4 + long + parts[0], 4 + long + parts[0] + parts[1]], part = (k) => bytes.subarray(at[k], at[k] + parts[k]);
  return { about, inputs: readInputs(new Uint8Array(part(0))), outside: new Uint8Array(part(1)), picture: part(2) };
}

/** The engine in a game, by its own record. */
const engineIn = (game) => { try { return JSON.parse(fs.readFileSync(path.join(game, 'engine/sums.json'), 'utf8')); } catch { return {}; } };
const line = (word, most = 300) => inOneLine(String(word ?? '')).trim().slice(0, most);
/** Writes a mark down: { name, line }. `wasm`: the build that the page was given. */
export function takeMark(game, bytes, { wasm } = {}) {
  const { about, inputs, outside, picture } = unpack(bytes), folder = marksOf(game), { version, commit } = engineIn(game);
  noLink(game, folder);
  mayWrite(folder);
  const taken = fs.readdirSync(folder).map((f) => Number(/^mark-(\d+)\./.exec(f)?.[1] ?? 0));
  let n = Math.max(0, ...taken), name;
  // two pages may press at once
  for (;;) { name = `mark-${(n += 1)}`; try { fs.writeFileSync(path.join(folder, `${name}.json`), '{}', { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; } }
  const assets = assetsOf(game), steps = inputs.reduce((a, i) => a + i.n, 0), actions = { about: { actions: about.actions ?? [] } };
  const head = {
    ...about, name, steps, note: line(about.note), ...(about.fell && { fell: line(about.fell, 1000) }),
    build: { ...(wasm && { wasm: sum(wasm) }), ...(version && { engine: version }), ...(commit && { commit }) },
    files: Object.fromEntries((about.files ?? []).filter((f) => assets.has(f)).map((f) => [f, sum(fs.readFileSync(assets.get(f))).slice(0, 16)])),
    ...(picture.length && { picture: `${name}.jpg` }), ...(outside.length && { outside: `${name}.told` }),
  };
  const text = writePlay(actions, inputs, { seed: about.seed, level: LEVELS[about.level], scene: about.scene, title: titleOf(head), last: [], exact: true });
  if (wasm) { const to = buildAt(folder, head.build.wasm); if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, zlib.gzipSync(wasm, { level: 4 })); } }
  if (picture.length) fs.writeFileSync(path.join(folder, `${name}.jpg`), picture);
  if (outside.length) fs.writeFileSync(path.join(folder, `${name}.told`), outside);
  fs.writeFileSync(path.join(folder, `${name}.play`), text);
  fs.writeFileSync(path.join(folder, `${name}.json`), `${JSON.stringify(head, null, 1)}\n`);
  return { name, line: `${name}: ${head.fell ? `the game fell, ${head.fell}` : `marked after ${clock(head.step)}`}. Look at it with: orc marks ${name}` };
}
/** A word about a mark that is there. */
export function noteMark(game, { name, note }) {
  if (!NAME.test(name ?? '') || typeof note !== 'string') throw Error('this names no mark');
  const folder = marksOf(game), at = path.join(folder, `${name}.json`), play = path.join(folder, `${name}.play`);
  noLink(game, folder);
  const head = { ...JSON.parse(fs.readFileSync(at, 'utf8')), note: line(note) };
  fs.writeFileSync(at, `${JSON.stringify(head, null, 1)}\n`);
  fs.writeFileSync(play, fs.readFileSync(play, 'utf8').replace(/^#.*$/m, () => `# ${titleOf(head)}`));
  return { name, line: `${name}: ${head.note}` };
}
const titleOf = (head) => `${head.name}, kept with F8 on ${head.at.slice(0, 16).replace('T', ' ')} UTC${head.note ? `: ${head.note}` : ''}. The last seconds begin at step ${head.from} of ${head.step}.`;

/** All marks of a game, the newest first. */
export function marks(game) {
  const folder = marksOf(game);
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter((f) => /^mark-\d+\.json$/.test(f)).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')); } catch { return null; } }).filter((m) => m?.name).sort((a, b) => Number(b.name.slice(5)) - Number(a.name.slice(5)));
}
/** What `loadPlay` adds to a play that is a mark: where its seconds begin, the save and the words from outside, and what the game was like. `file`: its .play. */
export function markOf(file) {
  const base = file.replace(/\.play$/, ''), at = `${base}.json`;
  if (base === file || !fs.existsSync(at)) return null;
  let head;
  try { head = JSON.parse(fs.readFileSync(at, 'utf8')); } catch { return null; }
  if (head.mark !== FORM) return null;
  return { ...head, folder: path.dirname(file), told: head.outside ? readOutside(new Uint8Array(fs.readFileSync(path.join(path.dirname(file), head.outside)))) : [] };
}
/** The build that was played: { module, bytes }. */
export function asPlayed(mark) {
  const at = mark.build?.wasm && buildAt(mark.folder, mark.build.wasm);
  if (!at || !fs.existsSync(at)) throw stopped(`the build that ${mark.name} was played on isn't kept`, 'Leave --as-played away: then the game plays it as it is now.');
  const bytes = zlib.gunzipSync(fs.readFileSync(at));
  return { bytes, module: new WebAssembly.Module(bytes), problems: [] };
}
/** Files that are others than when it was played. */
const changed = (game, mark) => { const assets = assetsOf(game); return Object.entries(mark.files ?? {}).filter(([f, was]) => !assets.has(f) || sum(fs.readFileSync(assets.get(f))).slice(0, 16) !== was).map(([f]) => f); };

/** Plays a mark again without a picture: { steps, parts, held, fell }. */
export async function again(game, module, play) {
  const files = reader(game), g = newGame(module, play), same = new Same(play.mark), { Player } = await import('../web/play.js');
  g.drops = true;
  // nothing is painted here, so nobody waits for what workers would unpack
  g.job = () => null;
  const p = new Player(g, play);
  let fell = null;
  try {
    for (;;) {
      await g.settle((f) => files.read(f));
      const input = p.input();
      if (!input) break;
      g.step(input);
      if (same.look(g)) break;
    }
  } catch (e) { if (e.name !== 'GameError') throw e; fell = e.message; }
  return { steps: g.steps, parts: same.parts, held: same.held, fell };
}

const clock = (n) => { const s = n / STEPS, m = Math.floor(s / 60); return m ? `${m} min ${(s - m * 60).toFixed(1)} s` : `${s.toFixed(1)} s`; };
const when = (at, now = Date.now()) => { const min = Math.round((now - Date.parse(at)) / 60000); return min < 1 ? 'just now' : min < 90 ? `${min} min ago` : min < 2880 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} days ago`; };
const about = (m) => `${m.name.padEnd(8)} ${when(m.at).padEnd(11)} ${m.fell ? 'FELL  ' : ''}${m.note ? `“${m.note}”  ` : ''}${m.scene ? `scene ${m.scene}, ` : ''}${m.level}, after ${clock(m.step)}`;

/** One mark in words, and whether the game as it is still does the same. */
async function one(game, file, named) {
  const { loadPlay } = await import('./play.mjs'), play = loadPlay(game, file), m = play.mark;
  if (!m) throw stopped(`${file} is no mark`, 'orc marks lists them.');
  const at = (name) => short(game, path.join(m.folder, name)), lines = [about(m)], problems = [], hints = [];
  if (m.picture) lines.push(`  picture: ${at(m.picture)}`);
  lines.push(`  play:    ${at(`${m.name}.play`)}, ${m.steps} steps since the game began, and the last seconds are ${clock(m.from)} to ${clock(m.step)} (steps ${m.from} to ${m.step})`);
  const p = m.pictures;
  if (p?.many) lines.push(`  pace:    ${p.many} pictures, mostly ${p.median} ms${p.slow.length ? `; slow ones: ${p.slow.slice(0, 5).map(([s, ms]) => `${ms} ms at step ${s}`).join(', ')}` : ', none much slower'}`);
  if (m.numbers) lines.push(`  numbers: ${Object.entries(m.numbers).filter(([k]) => !k.startsWith('sound.')).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const made = named['as-played'] ? asPlayed(m) : await inLine(game, 'orc marks', () => build(game, { quick: true }));
  if (!made.module) return { verdict: 'fail', problems: made.problems, mark: m, lines: [...lines, 'The game doesn\'t build, so the mark was not played again.'] };
  const own = sum(made.bytes) === m.build?.wasm, others = changed(game, m), r = await again(game, made.module, play), here = named['as-played'] ? 'the build that was played' : own ? 'this very build' : 'the game as it is now';
  if (others.length) hints.push({ where: m.name, what: `${others.length === 1 ? 'a file is' : `${others.length} files are`} no longer as played: ${others.slice(0, 6).join(', ')}${others.length > 6 ? ', ..' : ''}`, fix: 'What is seen may look otherwise now. The rules of a game never depend on them.' });
  if (r.fell && m.fell) lines.push(`  again:   ${here} falls at the same step, ${r.steps}: ${r.fell}`);
  else if (r.fell) problems.push({ where: `${m.name}, step ${r.steps}`, what: `played again, ${here} falls: ${r.fell}`, fix: 'Look at what it does then: orc play names more.' });
  else if (m.fell) lines.push(`  again:   ${here} no longer falls there`);
  else if (!r.parts) lines.push(`  again:   ${here} does the very same, ${r.held} of ${m.sums.length} seconds compared`);
  if (r.parts) {
    const { step, name, was, now } = r.parts, where = name ? `: ${name} is ${now}, and it was ${was}` : '', what = `${here} goes another way from step ${step} (${clock(step)}) on${where}`;
    if (own || named['as-played']) problems.push({ where: m.name, what, fix: 'The same build and the same input have to give the same game: look for a clock, a file that comes late, or chance without the seed.' });
    else { lines.push(`  again:   ${what}`); hints.push({ where: m.name, what: step > m.from ? 'the game parts from what was played inside the marked seconds' : 'the game parts from what was played before the marked seconds, so this may not show what was meant', fix: m.build?.wasm && fs.existsSync(buildAt(m.folder, m.build.wasm)) ? `The build that was played is kept: add --as-played.` : 'The build that was played isn\'t kept.' }); }
  }
  const { sums, seconds, ...brief } = m;
  return { verdict: problems.length ? 'fail' : 'pass', problems, hints, mark: brief, again: { ...r, build: own || named['as-played'] ? 'as played' : 'now' }, lines };
}

export async function listMarks(argv) {
  const { named, plain } = options(argv, { take: true, forget: false, 'as-played': false }), game = findGame(), folder = marksOf(game);
  if (named.take) {
    let bytes;
    try { bytes = fs.readFileSync(path.resolve(named.take)); } catch (e) { throw stopped(`${named.take} can't be read (${e.code})`, 'Name the file that the browser saved: orc marks --take ~/Downloads/mark-1.orcmark'); }
    let taken;
    try { taken = takeMark(game, bytes); } catch (e) { throw stopped(e.message, 'Take a file that F8 saved on a page with ?stats.', named.take); }
    return { verdict: 'pass', name: taken.name, lines: [taken.line] };
  }
  if (named.forget) {
    if (!plain.length) throw stopped('it does not say which mark to forget', 'For example: orc marks --forget mark-3');
    const gone = plain.map((n) => n.replace(/\.play$/, ''));
    for (const n of gone) if (!NAME.test(n) || !fs.existsSync(path.join(folder, `${n}.json`))) throw stopped(`there is no mark ${n}`, 'orc marks lists them.');
    noLink(game, folder);
    for (const n of gone) for (const e of ['json', 'play', 'jpg', 'told']) remove(path.join(folder, `${n}.${e}`));
    const used = new Set(marks(game).map((m) => m.build?.wasm?.slice(0, 16))), builds = path.join(folder, 'builds');
    if (fs.existsSync(builds)) for (const f of fs.readdirSync(builds)) if (!used.has(f.split('.')[0])) remove(path.join(builds, f));
    return { verdict: 'pass', forgotten: gone, lines: [`forgotten: ${gone.join(', ')}`] };
  }
  if (plain.length > 1) throw stopped('it plays one mark at a time', 'Name one, or none for the list.');
  if (plain.length) return one(game, plain[0], named);
  const all = marks(game);
  return { verdict: 'pass', folder: short(game, folder), marks: all.map(({ sums, seconds, ...m }) => m), lines: all.length ? all.map(about) : ['no marks yet. Play with: orc open, put ?stats behind the address, and press F8 when something is wrong.'] };
}
