// orc new: a game that runs, copied from a starter, with a copy of the engine's packages it needs beside it.
import fs from 'node:fs';
import path from 'node:path';
import { WINDOWS, move, remove } from './move.mjs';
import { filesIn, sum } from './project.mjs';
import { me, options, quoted, stopped } from './say.mjs';
import { BLOOD } from './tools.mjs';
import { REPO, engine as thisEngine } from './version.mjs';

export const help = `orc new NAME --from STARTER [--json]
  Makes the folder NAME with a game that runs, wins, loses and starts again, and AGENTS.md beside it.
  NAME may be a path, as for git clone. Nothing outside that folder is touched, and one that isn't empty is refused.
  Hidden things such as .git or .claude, and what \`npx skills add\` puts there (skills-lock.json), may be in it.
  Without --from it names the starters there are.`;

const starters = () => { const at = path.join(REPO, 'starters'); return fs.existsSync(at) ? fs.readdirSync(at).filter((d) => fs.existsSync(path.join(at, d, 'game/package.blood'))).sort() : []; };
const bare = (text) => text.replace(/\/\/.*$/gm, '');

/** The packages in these folders: name to folder. */
function packagesIn(folders) {
  const out = new Map();
  const walk = (folder, deep) => {
    if (deep > 3 || !fs.existsSync(folder)) return;
    const own = path.join(folder, 'package.blood');
    if (fs.existsSync(own)) { const name = /name:\s*"([^"]+)"/.exec(bare(fs.readFileSync(own, 'utf8')))?.[1]; if (name) out.set(name, folder); }
    for (const e of fs.readdirSync(folder, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.')) walk(path.join(folder, e.name), deep + 1);
  };
  for (const folder of folders) walk(folder, 0);
  return out;
}
/** The engine's packages, from every folder in which its workspace has some. */
function packages() {
  const list = path.join(REPO, 'workspace.blood'), members = fs.existsSync(list) ? [...bare(fs.readFileSync(list, 'utf8')).matchAll(/"([\w-]+)(?:\/[^"]*)?"/g)].map((m) => m[1]).filter((d) => fs.existsSync(path.join(REPO, d))) : [];
  return packagesIn([...new Set(['packages', 'kit', ...members])].map((top) => path.join(REPO, top)));
}
const needs = (folder) => [...bare(fs.readFileSync(path.join(folder, 'package.blood'), 'utf8')).matchAll(/Dep\s*\{([^}]*)\}/g)].filter((m) => !/source:/.test(m[1])).map((m) => /name:\s*"([^"]+)"/.exec(m[1])?.[1]).filter(Boolean);
/** A package's own files, without its tests, what they read (files/), its example, and the folders in it that hold other packages. */
const own = (folder) => {
  const inner = filesIn(folder).filter((f) => f.endsWith('/package.blood')).map((f) => `${f.split('/')[0]}/`);
  return filesIn(folder).filter((f) => !f.endsWith('_tests.blood') && !/^(files|example)\//.test(f) && !inner.some((i) => f.startsWith(i)));
};

/** The docs of the engine name places in its own repository. In a game the same things lie in engine/. */
const forGames = (text) => text.replace(/\n## Checks\n[\s\S]*?(?=\n## |$)/, '\n').replace(/ — run `node docs\/check-snippets\.mjs`[^.\n]*/, '').replaceAll('`kit/plain`', '`engine/plain`').replaceAll('`cli/CONTRACT.md`', '`engine/cli/CONTRACT.md`').replace(/`packages\/([\w-]+)`/g, '`engine/$1`');
const FORBIDDEN = 'Use letters, digits, spaces, - and _, and begin with a letter or a digit.';
// Letters of every script: a folder that somebody already has is often called in their own language.
const GOOD = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}._ '()+,&!-]*(?<![. ])$/u;
const isSkillLock = (folder, name) => name.toLowerCase() === 'skills-lock.json' && fs.lstatSync(path.join(folder, name), { throwIfNoEntry: false })?.isFile() === true;
const isSkillDir = (folder, name) => {
  if (!['agent', 'data'].includes(name.toLowerCase())) return false;
  const dir = path.join(folder, name);
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
  const kids = fs.readdirSync(dir);
  return kids.length === 1 && kids[0].toLowerCase() === 'skills' && fs.lstatSync(path.join(dir, kids[0]), { throwIfNoEntry: false })?.isDirectory() === true;
};
/** What is in the way in a folder that has to be empty. Hidden things are not, as long as a new game brings none of that
 *  name: an agent puts its own settings there before anything else (.claude), and a Mac its .DS_Store. What `npx skills add`
 *  leaves behind (skills-lock.json and the agent's skill folder) is not in the way either. On Windows and most Macs
 *  .GITIGNORE is the same file as .gitignore. */
const inTheWay = (folder) => {
  const names = fs.readdirSync(folder);
  const hasLock = names.some((f) => isSkillLock(folder, f));
  return names.filter((f) => {
    if (f.startsWith('.')) return ['.gitignore', '.gitattributes', '.orc', '.blood'].includes(f.toLowerCase());
    if (isSkillLock(folder, f)) return false;
    if (hasLock && isSkillDir(folder, f)) return false;
    return true;
  }).sort();
};

/** Stands in a new game's CREDITS.md until somebody writes who made it. `orc publish` looks for it. */
export const NOBODY = 'Nobody has written it here yet. Write the name you want to be known by; everybody who plays can read it.';

const read = (...f) => { try { return fs.readFileSync(path.join(REPO, ...f), 'utf8'); } catch (e) { throw stopped(`the engine's ${f.join('/')} can't be read: ${e.code}`, 'The engine\'s repository is not complete. Bring it up to date.'); } };

/** What the game in `from` gets of this engine: { names, files, lock }. `files` is what lies in its engine/, path to bytes;
 *  `lock` its package.lock, or null when nothing has to be fetched. */
export function engineFor(from) {
  const have = packages(), engine = new Map(), ask = ['game', 'server'].filter((d) => fs.existsSync(path.join(from, d, 'package.blood'))).flatMap((d) => needs(path.join(from, d))).filter((p) => p !== 'game'), files = new Map();
  // Packages that the game has made for itself, beside game/.
  const beside = fs.readdirSync(from, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !['engine', 'game'].includes(e.name)), its = packagesIn(beside.map((e) => path.join(from, e.name)));
  for (let p; (p = ask.pop());) {
    if (engine.has(p)) continue;
    if (its.has(p)) { ask.push(...needs(its.get(p))); its.delete(p); continue; }
    if (!have.has(p)) { if (beside.some((e) => e.name === p)) continue; throw stopped(`${path.basename(from)} needs the package ${p}, and the engine has none of that name`, 'The engine\'s repository is not complete. Bring it up to date.'); }
    engine.set(p, have.get(p));
    ask.push(...needs(have.get(p)));
  }
  const names = [...engine.keys()].sort();
  for (const p of names) {
    const folder = engine.get(p);
    for (const f of own(folder)) { const bytes = fs.readFileSync(path.join(folder, f)); files.set(`${p}/${f}`, f.endsWith('.md') ? Buffer.from(forGames(bytes.toString())) : bytes); }
    // The kit's example is what an agent reads first. It lies there for reading and is no part of the game. Those of other
    // packages use what lies below the kit, and whoever reads them would build a game that way.
    if (p === 'kit') for (const f of filesIn(path.join(folder, 'example/game'))) files.set(`${p}/example/game/${f}`, fs.readFileSync(path.join(folder, 'example/game', f)));
  }
  for (const f of ['LICENSE-MIT', 'LICENSE-APACHE', 'THIRD-PARTY-NOTICES.md', 'cli/CONTRACT.md']) files.set(f, Buffer.from(read(f)));
  // What an agent has to read must lie in the game: it may never see the engine's repository.
  for (const f of ['blood.md', 'first-page.md', 'looks.md', 'models.md']) files.set(`docs/${f}`, Buffer.from(forGames(read('docs', f))));
  // So must what makes models with baked surfaces: it needs only Node.
  for (const f of ['sculpt.mjs', 'jpeg.mjs', 'milestone.mjs']) files.set(`art/${f}`, Buffer.from(read('starters/art', f)));
  // What isn't the engine's own is fetched by its sum, at the first `orc check`.
  const fetches = [path.join(from, 'game'), ...engine.values()].some((f) => /source:/.test(bare(fs.readFileSync(path.join(f, 'package.blood'), 'utf8'))));
  return { names, files, lock: fetches ? read('package.lock') : null };
}
/** engine/sums.json: which engine a game holds, and what every file was when it came. `made` are the files outside engine/
 *  that are orc's as long as nobody changes them: { 'AGENTS.md': its text, ... }. `commit` is the whole number.
 *
 *  A bigger project that holds copies of some packages writes the same record with a script of its own, from one tag, and may add:
 *    folders   ["basis", "sun"]: only these in engine/ are copies, and they completely. Without it, all of engine/
 *    patches   [{ file, sha256, why, since }]: open changes. `files` keeps the sum from the tag, and `sha256` is the only one
 *              that passes instead; null for a file that the patch takes away. A file that a patch brings stands only here */
export function record(files, texts) {
  const { version, commit, changed, blood } = thisEngine(), made = Object.fromEntries(Object.entries(texts).map(([f, text]) => [f, sum(text)]));
  return `${JSON.stringify({ from: 'ORC BLOOD', version, commit, ...(changed && { changed }), blood, made, files: Object.fromEntries([...files].map(([f, bytes]) => [f, sum(bytes)])) }, null, 1)}\n`;
}
/** The file that every game begins with, as it lies in engine/. */
export const ENTRY = 'kit/example/game/web.blood';
/** What orc writes outside engine/ and nobody has to change: { 'AGENTS.md': its text, ... }. `entry` is the game's web.blood. */
export const textsFor = (name, { lock }, entry) => ({
  'AGENTS.md': read('docs/AGENTS.template.md').replace(/^# AGENTS\.md$/m, `# ${name}: for agents`),
  // Some agents look for a file of their own name. Both only lead to AGENTS.md, so there is one text to keep true.
  'CLAUDE.md': '@AGENTS.md\n',
  'GEMINI.md': '@./AGENTS.md\n',
  ...(entry && { 'game/web.blood': entry }),
  ...(lock !== null && { 'package.lock': lock }),
});

/** Git on Windows changes the ends of lines, and then no file of the engine has its sum any more. */
const LINE_ENDS = '# Every file stays as it is, also with Git on Windows: orc check compares engine/ to the byte.\n* text=auto eol=lf\n/engine/** -text\n';

/** Puts a game together in `stage`: what lies in `from`, the engine's packages it needs, and what an agent reads. */
export function assemble(from, stage, name) {
  const engine = engineFor(from), { names } = engine, web = path.join(from, 'game/web.blood'), entry = engine.files.get(ENTRY);
  // A starter may have one of its own; then it is the game's and not orc's.
  const texts = textsFor(name, engine, entry && fs.existsSync(web) && entry.equals(fs.readFileSync(web)) && entry), about = record(engine.files, texts);
  const write = (file, bytes) => { fs.mkdirSync(path.dirname(path.join(stage, file)), { recursive: true }); fs.writeFileSync(path.join(stage, file), bytes); };
  for (const f of filesIn(from)) if (!f.startsWith('engine/') && f !== 'workspace.blood') write(f, fs.readFileSync(path.join(from, f)));
  for (const [f, bytes] of engine.files) write(`engine/${f}`, bytes);
  write('engine/sums.json', about);
  write('workspace.blood', `Workspace {\n    toolchain: "${BLOOD}"\n    members: [${['game', ...names.map((p) => `engine/${p}`)].map((m) => `"${m}"`).join(', ')}]\n}\n`);
  for (const [f, text] of Object.entries(texts)) write(f, text);
  // The game is somebody's own from now on, and orc doesn't guess whose. What the starter brings stays named.
  const credits = path.join(from, 'CREDITS.md'), began = fs.existsSync(credits) ? fs.readFileSync(credits, 'utf8').replace(/^#.*\n+/, '').trim() : 'A starter of the ORC BLOOD engine.';
  write('CREDITS.md', `# Credits of ${name}\n\n## Who made this game\n${NOBODY}\n\n## What is by others\nNothing yet. For each file in \`assets/\` that somebody else made: the file, who made it, where it is from, and its licence. Each sound, model, picture and font needs its line in just this form, also one you made yourself: \`- assets/NAME.glb: WHO MADE IT, LICENCE\`.\n\n## What it began from\nThe starter \`${path.basename(from)}\` of the ORC BLOOD engine. ${began}\n`);
  write('.gitignore', '/.orc/\n/publish/\n/publish.html\n.blood/\n');
  write('.gitattributes', LINE_ENDS);
  const { version, commit } = JSON.parse(about);
  return { names, version, commit };
}

export async function create(argv) {
  const { named, plain } = options(argv, { from: true });
  const all = starters();
  if (!all.length) throw stopped('there are no starters here', `They lie in ${path.join(REPO, 'starters')}. Bring the engine's repository up to date.`);
  if (named.from === undefined || !all.includes(named.from)) throw stopped(named.from === undefined ? 'it does not say which starter' : `there is no starter ${named.from}`, `There are: ${all.join(', ')}. For example: orc new ${plain[0] ?? 'my-game'} --from ${all[0]}`);
  if (plain.length !== 1) throw stopped('it needs one name for the new folder', `For example: orc new my-game --from ${named.from}`);
  const to = path.resolve(plain[0]), name = path.basename(to), from = path.join(REPO, 'starters', named.from), here = to === process.cwd(), taken = (there = []) => stopped(`${here ? 'this folder' : plain[0]} is there already and not empty${there.length ? `: it holds ${there.slice(0, 3).join(', ')}${there.length > 3 ? ` and ${there.length - 3} more` : ''}` : ''}`, 'Take an empty folder, or name one that is not there yet.');
  if (!GOOD.test(name) || /\s$/.test(plain[0])) throw stopped(`"${name}" is no good name for a folder`, FORBIDDEN);
  if (WINDOWS && /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) throw stopped(`Windows keeps the name "${name}" for itself`, 'Take another name.');
  const there = fs.lstatSync(to, { throwIfNoEntry: false });
  if (there?.isSymbolicLink()) throw stopped(`${plain[0]} is a link to somewhere else`, 'Name the folder itself.');
  if (there && !there.isDirectory()) throw stopped(`${plain[0]} is a file`, 'Take another name.');
  const full = there ? inTheWay(to) : [];
  if (full.length) throw taken(full);

  // Made aside and then moved, so that nobody ever finds half a game.
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const stage = fs.mkdtempSync(path.join(path.dirname(to), `.${name}-`));
  let names, version, commit;
  try {
    ({ names, version, commit } = assemble(from, stage, name));
    fs.mkdirSync(to, { recursive: true });
    // engine/ first: of two that make the same game at once, only one can move it there.
    for (const f of ['engine', ...fs.readdirSync(stage).filter((x) => x !== 'engine')]) try { move(path.join(stage, f), path.join(to, f)); } catch (e) { if (['ENOTEMPTY', 'EEXIST'].includes(e.code) || (WINDOWS && fs.existsSync(path.join(to, f)))) throw taken(); throw e; }
  } finally { remove(stage); }
  return {
    verdict: 'pass', folder: plain[0], starter: named.from, engine: names, version, commit,
    lines: [`Made ${here ? 'the game in this folder' : plain[0]} from the starter ${named.from}, with ORC BLOOD ${version}: ${names.join(', ') || 'nothing'}.`, 'Next:', ...(here ? [] : [`  cd ${quoted(plain[0])}`]), '  read AGENTS.md there: the rules, and how to make this starter your own', `  ${me()} check        # is all well?`, `  ${me()} see          # what does it look like?`, 'To play it, a person runs this and stops it with Ctrl+C:', `  ${me()} open ${quoted(to)}`], play: `${me()} open ${quoted(to)}`,
    unchecked: ['whether it builds on this computer: orc check does that'],
  };
}
