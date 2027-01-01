// A game's folder: where it is, what lies in it, and its module.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Game, lacks } from '../web/game.js';
import { wholeGame } from './aside.mjs';
import { keep, once, taken } from './builds.mjs';
import { inLine } from './line.mjs';
import { move, removeFile } from './move.mjs';
import { stopped, tell } from './say.mjs';
import { BLOOD, HOME, MINE, NO_GIT, bloodEnv, bringsGit, folderOf, haveBlood, runBlood, stampOf, systemGit } from './tools.mjs';
import { VERSION } from './version.mjs';

/** The game that the current folder belongs to, or the one in `from`. Not one whose upgrade was killed halfway, unless
 *  `halfway` says that this is what one came for. */
export function findGame(from = '.', { halfway = false } = {}) {
  const start = path.resolve(from);
  if (!fs.existsSync(start)) throw stopped(`there is no folder ${from}`, 'Name a game\'s folder, or run orc inside one.');
  for (let at = start; ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, 'game/package.blood')) && fs.existsSync(path.join(at, 'workspace.blood'))) {
      if (!halfway) wholeGame(at);
      return at;
    }
    if (at === path.dirname(at)) throw stopped('here is no game: no folder with workspace.blood and game/package.blood', 'Go into the game\'s folder, or begin one with: orc new NAME');
  }
}
/** A path as people read it: from the game's folder. */
export const short = (game, file) => path.relative(game, path.resolve(game, file)).split(path.sep).join('/');
export const built = (game) => path.join(game, '.orc/game.wasm');

/** All files below a folder, sorted, as paths from it with / between them. Links are left out, to files and to folders:
 *  what they lead to is not the game's, and must neither be served nor published. Names that begin with a dot, too. */
export function filesIn(folder) {
  const out = [], walk = (at, name) => {
    let all;
    try { all = fs.readdirSync(at, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of all) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(path.join(at, e.name), `${name}${e.name}/`); else if (e.isFile()) out.push(name + e.name);
    }
  };
  if (!fs.lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) walk(folder, '');      // nor when it is one itself
  return out.sort();
}

/** What Blood's own guide says to do for each of its error codes: a table in the pinned release. */
let fixes = null;
function fixFor(code) {
  if (!fixes) {
    fixes = new Map();
    try {
      // Blood's archive for Windows is laid out a little differently.
      const at = ['share/skill', 'share/blood/skill'].map((d) => path.join(folderOf('blood'), d, 'references/errors.md')).find((f) => fs.existsSync(f));
      for (const l of fs.readFileSync(at, 'utf8').split(/\r?\n/)) {
        const m = /^\| `(\w+)` \| (.*) \| (.*) \|$/.exec(l);
        if (m) fixes.set(m[1], m[3]);
      }
    } catch { /* then without */ }
  }
  return fixes.get(code);
}

/** What Blood calls a mistake of the form: names that such a file declares are then missing everywhere else. */
const FORM = ['syntax_error', 'unclosed_delimiter', 'unterminated_string', 'old_syntax'];
/** The mistakes of form first, and behind the last of them that the missing names may only follow from it. */
function causesFirst(problems) {
  const form = problems.filter((p) => FORM.includes(p.code)), rest = problems.filter((p) => !FORM.includes(p.code)), missing = rest.filter((p) => p.code === 'unbound_name').length;
  if (form.length && missing) form.push({ ...form.pop(), after: missing });
  return [...form, ...rest].map(({ after, ...p }) => (after ? { ...p, fix: `${p.fix.replace(/[.]$/, '')}. Then check again before you mend anything below: ${after === 1 ? 'a name that is' : `${after} names that are`} said to be missing there may only follow from this` } : p));
}

const DEPTH_FIX = 'Split long fluent chains (such as kit.about(..).model(..)) every ~200 calls: `let a = kit.about(..).model(..)` then `a = a.model(..)`. Positional .Model(n) and .Own(n) indices stay the same.';

/** Blood's messages in our form. They come as text: `[stage] rejected code: what (file) at file:line:column`, then the
 *  line of the program and sometimes help. */
export function fromBlood(game, r) {
  let list = null, said = '';
  for (const text of [r.out, ...r.out.split('\n')]) try { const j = JSON.parse(text); said = j.message ?? j.error ?? ''; list = j.diagnostics; if (list || said) break; } catch { /* not this one */ }
  const problems = (list ?? []).map(String).map((d) => {
    const [head, ...more] = d.split('\n'), m = /^(?:\[\w+\] )?(?:rejected )?([a-z][a-z0-9_]*): (.*)$/.exec(head);
    const at = / at ([^\s:]+):(\d+):\d+/.exec(head) ?? /--> ([^\s:]+):(\d+)/.exec(d);
    const what = (m?.[2] ?? head).replace(/ at [^\s:]+:\d+:\d+.*$/, '').replace(/ \([\w.:/]+\)$/, '');
    const help = more.filter((l) => /^\s*=?\s*(help|hint|fix|note)\b/i.test(l)).map((l) => l.trim().replace(/^=\s*/, ''));
    const depth = /nesting exceeds maximum resolve depth/i.test(d) ? DEPTH_FIX : null;
    // Blood names its own command, which isn't on the path in a game: orc passes on what is for reading, and a pattern has to stand there.
    const fix = [...help, depth ?? fixFor(m?.[1])].filter(Boolean).join('. ').replace(/`blood (guide|show|map)\b/g, '`orc blood $1').replace(/`orc blood map --sig`/g, '`orc blood map --sig \'kit.*\'`');
    const near = more.map((l) => /^\s*\d+\s*\|\s?(.*)$/.exec(l)?.[1]?.trim()).find(Boolean);
    return { ...(at && { where: `${short(game, at[1])}:${at[2]}` }), what: `${what}${near ? `, in: ${near}` : ''}`, ...(m && { code: m[1] }), fix: fix ? fix[0].toUpperCase() + fix.slice(1) : 'Read the message; `orc blood guide traps` explains the common ones.' };
  });
  if (!problems.length && r.code !== 0) {
    const tail = (said || r.err || r.out).trim().split('\n').slice(-6).join('\n').slice(0, 1200);
    problems.push({ what: `Blood stopped: ${tail}`, fix: /nesting exceeds maximum resolve depth/i.test(tail) ? DEPTH_FIX : 'Read its message. If it speaks of a missing tool, run: orc doctor' });
  }
  return causesFirst(problems);
}

/** The Blood that a game asks for in its workspace.blood, or undefined. */
export const bloodOf = (game) => /toolchain:\s*"([^"]*)"/.exec(fs.readFileSync(path.join(game, 'workspace.blood'), 'utf8').replace(/\/\/.*$/gm, ''))?.[1];

/** Some of the engine's packages use one of Blood's own, which is fetched once for all games of a computer. package.lock
 *  names it with its sum. After that no network is needed. */
export async function bringPackages(game) {
  if (!fs.existsSync(path.join(game, 'package.lock'))) return;
  if ((await runBlood(['pkg', 'fetch', '--offline'], { cwd: game })).code === 0) return;
  // package.lock names packages of the Blood that the game was made with, and another Blood takes none of them: no network helps there.
  const asks = bloodOf(game);
  if (asks && asks !== BLOOD) throw stopped(`the game is made for Blood ${asks}, and this orc works with ${BLOOD}`, 'Run: orc upgrade. It shows what it would change, and orc upgrade --yes brings the game here. Or use the orc that the game was made with.', 'workspace.blood');
  // The game is for this Blood, but its list isn't: orc upgrade left it alone, because somebody had changed it.
  const old = [...fs.readFileSync(path.join(game, 'package.lock'), 'utf8').matchAll(/name:\s*"([^"]*)"\s+url:\s*"https:\/\/github\.com\/anomalyco\/blood\.git"[^}]*?ref:\s*"refs\/tags\/v([^"]*)"/g)].find((m) => m[2] !== BLOOD);
  if (old) throw stopped(`it still names the package ${old[1]} of Blood ${old[2]}, and this orc works with ${BLOOD}`, `${fs.existsSync(path.join(game, '.orc/upgrade/package.lock')) ? 'orc upgrade didn\'t write over it, because it was changed in this game. The new one is .orc/upgrade/package.lock' : 'A new game has the right one: orc new'}. Put that in its place, bring in again what you had added yourself, and run the same command again.`, 'package.lock');
  // All games share the place it goes to, so two of them don't fetch at once.
  const r = await inLine(HOME, 'fetching packages', async () => {
    const there = await runBlood(['pkg', 'fetch', '--offline'], { cwd: game });
    if (there.code === 0) return there;
    tell('fetching what package.lock names, once for this computer');
    return runBlood(['pkg', 'fetch'], { cwd: game });
  });
  if (r.code !== 0 && !systemGit()) throw stopped(NO_GIT, bringsGit(), 'package.lock');
  if (r.code === 0) return;
  // Blood names the file when it doesn't like what stands there, and then no network helps.
  const why = (r.err || r.out).trim().split('\n').at(-1), itself = /^pkg: package\.(lock|blood)\b/.test(why);
  throw stopped(`what package.lock names can't be fetched: ${why}`, itself ? 'Bring package.lock back from Git, or mend in it what that line names. The network is not to blame.' : 'Check the network and run the same command again. It is needed only this once.', 'package.lock');
}

/** How Blood builds the module: `full` as it goes to players, and `quick` for looking and trying. The linker optimizes the full one once more over all its parts, and that is most
 *  of the work after each changed line. Without it the game is the same to the bit and only somewhat slower. In the `plain` one every function is still by itself, for finding
 *  where a game fell. */
const BUILDS = Object.fromEntries(Object.entries({ full: ['--release'], quick: ['--dev', '--opt', '1'], plain: ['--dev', '--opt', '0'] }).map(([how, args]) => [how, ['--json', '--all-errors', 'build', 'game', ...args, '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown']]));
/** One sum for each way to build of all that the browser's module is made from: the tools, how they are called, and every file of the game's packages. Where it all lies is not in it.
 *  `files` is the sum of the tools and files alone. With it when each was last written: one that is changed and put back while Blood reads has the same sum.
 *  Null when that isn't surely all, as with a link or a package from elsewhere, and when a file can't be read. */
export function madeFrom(game) {
  // Each piece says what it is and how long, so that no two lists of pieces look the same.
  const all = crypto.createHash('sha256'), piece = (kind, name, bytes) => all.update(JSON.stringify([kind, name, bytes.length])).update(bytes);
  const times = [], look = (file) => { const s = fs.lstatSync(path.join(game, file), { bigint: true }); times.push(`${file} ${s.mtimeNs} ${s.ctimeNs}`); return s; };
  const add = (file) => { if (!look(file).isFile()) throw Error(`${file} is no plain file`); const bytes = fs.readFileSync(path.join(game, file)); piece('file', file, bytes); return bytes.toString(); };
  try {
    piece('orc', '', Buffer.from(JSON.stringify([VERSION, BLOOD])));
    for (const part of ['blood', 'llvm']) piece('tool', part, stampOf(part));
    for (const [k, v] of Object.entries(bloodEnv({ wasm: true })).filter(([k]) => /^BLOOD_/i.test(k) && !MINE.includes(k.toUpperCase())).sort(([a], [b]) => (a < b ? -1 : 1))) piece('setting', k, Buffer.from(v.replaceAll(HOME, '')));
    // One list of plain folders, whatever remarks stand around it, or it isn't known which they are.
    const lists = add('workspace.blood').replace(/\/\/.*$/gm, '').split(/\bmembers\b/), members = /^\s*:\s*\[([^\]]*)\]/.exec(lists[1])?.[1].split(/[\s,]+/).filter(Boolean);
    if (lists.length !== 2 || !members?.length || !members.every((m) => /^"[\w-]+(\/[\w-]+)*"$/.test(m))) return null;
    if (fs.lstatSync(path.join(game, 'package.lock'), { throwIfNoEntry: false })) add('package.lock'); else piece('none', 'package.lock', Buffer.alloc(0));
    for (const m of members.map((quoted) => quoted.slice(1, -1))) {
      if (!m.split('/').every((_, i, way) => look(way.slice(0, i + 1).join('/')).isDirectory())) return null;
      const inside = fs.readdirSync(path.join(game, m), { recursive: true, withFileTypes: true }).map((e) => ({ e, file: path.relative(game, path.join(e.parentPath, e.name)) })).sort((a, b) => (a.file < b.file ? -1 : 1));
      for (const { e, file } of inside) if (e.isFile() ? /\bPath\b|\.\.[\\/]/.test(add(file)) && e.name === 'package.blood' : !look(file).isDirectory()) return null;
    }
  } catch { return null; }
  const made = all.digest('hex');
  return { files: made, ...Object.fromEntries(Object.entries(BUILDS).map(([how, args]) => [how, sum(JSON.stringify([args, made]))])), times: times.join('\n') };
}

/** Builds the browser's module, or takes what any folder of this computer made from the very same files (builds.mjs). `anew`: builds in any case. `quick`: for a command that only
 *  looks or tries; it takes the full one if that is there. `plain`: each function by itself, for fall.mjs. { module, bytes, problems, known }; `module` is missing when it didn't work, and `known` says that nobody had to build. */
export async function build(game, { anew = false, quick = false, plain = false } = {}) {
  const file = plain ? path.join(game, '.orc/plain.wasm') : built(game), next = `${file}.new`;
  if (fs.lstatSync(path.dirname(file), { throwIfNoEntry: false })?.isSymbolicLink()) throw stopped('.orc is a link to somewhere else', 'Take the link away: orc makes the folder itself.', '.orc');
  haveBlood({ wasm: true });
  const from = madeFrom(game), how = plain ? 'plain' : quick ? 'quick' : 'full';
  const make = async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    removeFile(next);
    await bringPackages(game);
    const r = await runBlood([...BUILDS[how], '-o', next], { cwd: game, wasm: true });
    if (r.code !== 0 || !fs.existsSync(next)) return { problems: fromBlood(game, { ...r, code: r.code || 1 }) };
    move(next, file);
    const bytes = fs.readFileSync(file), module = new WebAssembly.Module(bytes), problems = lacks(module).map((w) => ({ ...w, where: 'game/web.blood' }));
    if (problems.length) return { problems, bytes };
    // Not when a file changed meanwhile: nobody knows whether Blood read it before or after.
    const now = from && madeFrom(game);
    if (now && now[how] === from[how] && now.times === from.times) keep(from[how], bytes);
    return { module, bytes, problems: [] };
  };
  const full = quick && from && !anew ? taken(from.full) : null, r = full ? { bytes: full, known: true } : from && !anew ? await once(from[how], make) : await make();
  if (!r.known) return r;
  put(file, r.bytes);
  return { module: new WebAssembly.Module(r.bytes), bytes: r.bytes, problems: [], known: true };
}
/** A folder's own copy of a module that was there already, for whoever looks for it. */
function put(file, bytes) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false });
  if (s?.isFile() && s.size === bytes.length && fs.readFileSync(file).equals(bytes)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.${process.pid}`;
  try { fs.writeFileSync(next, bytes); move(next, file); } finally { removeFile(next); }
}

/** Every file a game may ask for: its name to the place where it lies. Its own are in assets/. Those whose name begins with
 *  engine/ are the engine's pictures of surfaces, from the game's copy of the engine; on the web both lie below assets/. */
const SURFACES = 'engine/plain/surfaces';
export const assetsOf = (game) => new Map([
  ...filesIn(path.join(game, 'assets')).filter((f) => !f.startsWith('engine/')).map((f) => [f, path.join(game, 'assets', f)]),
  ...filesIn(path.join(game, SURFACES)).filter((f) => /\.(glb|png|jpe?g)$/.test(f)).map((f) => [`engine/surfaces/${f}`, path.join(game, SURFACES, f)]),
]);

/** The page of a game with its name and the size of each file that it will load: { 'game.wasm': bytes, 'assets/..': bytes }. */
export function pageOf(page, name, sizes, more = '') {
  const html = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const out = page.replace(/<title>[^<]*<\/title>/, () => `<title>${html(name)}</title>\n${more}<script type="application/json" id="orc-files">${JSON.stringify(sizes).replaceAll('<', '\\u003c')}</script>`);
  if (out === page) throw stopped('the page has no title to write the game\'s name into', 'This is a fault of orc. Please report it.');
  return out;
}
export const sizesOf = (game, wasm) => ({ 'game.wasm': wasm.length, ...Object.fromEntries([...assetsOf(game)].map(([f, at]) => [`assets/${f}`, fs.statSync(at, { throwIfNoEntry: false })?.size ?? 0])) });

/** Reads what the game asks for. Capitals count here, also on a Mac, because they do on the web. */
export function reader(game) {
  const names = assetsOf(game);
  const missing = [];
  return {
    missing,
    names,
    read(name) {
      if (names.has(name)) return new Uint8Array(fs.readFileSync(names.get(name)));
      if (!missing.includes(name)) missing.push(name);
      return null;
    },
    problems() {
      return missing.map((name) => {
        if (name.startsWith('engine/')) { const all = [...names.keys()].filter((n) => n.startsWith('engine/')); return { where: `assets/${name}`, what: 'names that begin with engine/ are the engine\'s own, and it has no such file', fix: all.length ? `It has: ${all.slice(0, 12).join(', ')}${all.length > 12 ? `, and ${all.length - 12} more` : ''}.` : 'This engine brings none. Give a file of your own another name.' }; }
        // One of the folders on the way may be the link, and not the file itself.
        const parts = ['assets', ...name.split('/')], link = parts.some((_, i) => fs.lstatSync(path.join(game, ...parts.slice(0, i + 1)), { throwIfNoEntry: false })?.isSymbolicLink());
        if (link) return { where: `assets/${name}`, what: 'the game asks for this file, and it lies behind a link', fix: 'Put the file itself there. Links are not followed, because what they lead to is not a part of the game.' };
        if (name.startsWith('assets/') && names.has(name.slice(7))) return { where: name, what: 'the game asks for it as if there were a second folder assets/ in assets/', fix: `Names begin below assets/: write "${name.slice(7)}".` };
        const near = [...names.keys()].find((n) => n.toLowerCase() === name.toLowerCase()) ?? [...names.keys()].find((n) => path.posix.basename(n) === path.posix.basename(name));
        return { where: `assets/${name}`, what: 'the game asks for this file, and it is not there', fix: near ? `There is assets/${near}. Give both the same name.` : 'Put the file there, or take its name out of the game.' };
      });
    },
  };
}

/** An error of a game in our form. */
export const asProblem = (e, where) => ({ what: e.message, fix: e.fix ?? 'Look at what the game does there.', ...(where && { where }) });
export const isGameError = (e) => e?.name === 'GameError';

/** The same play for the page (`start` and `again` in main.js). All that a play says at its top is in here, or orc see plays another game than orc play. */
export const onPage = (play, scene = play.scene) => ({ seed: String(play.seed), level: play.level, ...(scene && { scene }), ...(play.voice && { voice: play.voice }), orders: play.orders, ...(play.mark && { mark: { save: play.mark.save, told: play.mark.told.map((t) => ({ ...t, bytes: Buffer.from(t.bytes).toString('base64') })) } }) });
export const newGame = (module, play) => new Game(module, { seed: play.seed, level: play.level, scene: play.scene ?? null, voice: play.voice ?? undefined });
export const sum = (bytes, letters) => crypto.createHash('sha256').update(bytes, letters).digest('hex');
