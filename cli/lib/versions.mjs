// A version of a game to compare with: its folder, another folder, or a commit, which is laid out in a folder of its own beside the builds (ORC_BUILDS or ORC_HOME). The repository is
// only read: the list of files that git needs for it lies there too.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { FOLDER } from './builds.mjs';
import { claim, clear } from './line.mjs';
import { move, removeFile } from './move.mjs';
import { stopped } from './say.mjs';
import { program } from './find.mjs';

const ALL = path.join(FOLDER, 'versions');
/** So many bytes may lie there, and the last two in any case. The one that was not used for longest goes first. */
const ROOM = 400e6, LAST = 2;
const sizeOf = (at) => fs.readdirSync(at, { recursive: true, withFileTypes: true }).reduce((n, e) => n + (e.isFile() ? fs.statSync(path.join(e.parentPath, e.name)).size : 0), 0);
const isGame = (at) => fs.existsSync(path.join(at, 'game/package.blood')) && fs.existsSync(path.join(at, 'workspace.blood'));
const git = (folder, args, env = {}) => { const r = spawnSync(program('git'), ['-C', folder, '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env } }); return r.status === 0 ? r.stdout.trim() : null; };

/** { folder, label, short } of `word`: a folder with a game in it, or a commit of the repository that `game` lies in. */
export function versionOf(game, word) {
  const at = path.resolve(word);
  if (fs.existsSync(at) && fs.statSync(at).isDirectory()) {
    if (!isGame(at)) throw stopped(`${word} is a folder without a game`, 'Name a folder with a workspace.blood, or a commit.');
    return { folder: at, label: path.relative(process.cwd(), at) || 'this folder', short: path.basename(at) };
  }
  const commit = git(game, ['rev-parse', '--verify', '--quiet', `${word}^{commit}`]);
  if (!commit) throw stopped(`there is no folder ${word}, and no commit of that name`, git(game, ['rev-parse', '--git-dir']) ? 'git log --oneline lists the commits.' : 'This game lies in no git repository: name a folder.');
  const inside = git(game, ['rev-parse', '--show-prefix']) ?? '', tree = git(game, ['rev-parse', '--verify', '--quiet', `${commit}:${inside}`]);
  if (!tree || git(game, ['cat-file', '-e', `${tree}:workspace.blood`]) === null) throw stopped(`${word} has no game in this folder`, 'Name a later commit.');
  const [short, day, ...says] = git(game, ['log', '-1', '--format=%h%n%cd%n%s', '--date=format:%d %b %H:%M', commit]).split('\n');
  return { folder: laidOut(game, tree), label: `${short} (${day}: ${says.join(' ').slice(0, 60)})`, short };
}
/** The last version that somebody committed and that isn't the same as what lies here now. */
export function lastVersion(game) {
  if (!git(game, ['rev-parse', '--git-dir'])) throw stopped('it does not say with what to compare', 'This game lies in no git repository. Name a folder: orc compare ../yesterday');
  const clean = git(game, ['status', '--porcelain', '--', '.']) === '', word = clean ? 'HEAD~1' : 'HEAD';
  if (!git(game, ['rev-parse', '--verify', '--quiet', `${word}^{commit}`])) throw stopped('there is no earlier version in git', 'Commit one, or name a folder: orc compare ../yesterday');
  return versionOf(game, word);
}

function laidOut(game, tree) {
  const at = path.join(ALL, tree), now = new Date(), index = `${at}.${process.pid}.index`, next = `${at}.${process.pid}.part`, mark = `${at}.works`;
  const used = () => { try { fs.utimesSync(at, now, now); } catch { /* then it only goes sooner */ } return at; };
  if (fs.existsSync(at)) return used();
  fs.mkdirSync(ALL, { recursive: true });
  for (let waited = 0; !claim(mark, `${process.pid} versions`); waited++) {
    clear(mark);
    if (fs.existsSync(at)) return used();
    if (waited > 600) throw stopped(`another orc has been laying out this version for too long`, `If none runs, delete ${mark}.`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  try {
    if (fs.existsSync(at)) return used();
    if (git(game, ['read-tree', tree], { GIT_INDEX_FILE: index }) === null || git(game, ['checkout-index', '-a', '-q', `--prefix=${next.split(path.sep).join('/')}/`], { GIT_INDEX_FILE: index }) === null) throw stopped('git could not lay out that version', 'Look whether git runs here and the disk has room.');
    move(next, at);
  } finally {
    for (const f of [index, `${index}.lock`]) removeFile(f);
    fs.rmSync(next, { recursive: true, force: true });
    removeFile(mark);
  }
  const older = fs.readdirSync(ALL).filter((f) => /^[0-9a-f]{40,64}$/.test(f) && f !== tree).map((f) => ({ f, used: fs.statSync(path.join(ALL, f)).mtimeMs })).sort((a, b) => b.used - a.used);
  let sum = sizeOf(at);
  // moved away as a whole first: where somebody works in it that fails, and it stays whole
  for (const [k, { f }] of older.entries()) { sum += sizeOf(path.join(ALL, f)); if (k < LAST - 1 || sum <= ROOM) continue; const gone = path.join(ALL, `${f}.${process.pid}.gone`); try { fs.renameSync(path.join(ALL, f), gone); fs.rmSync(gone, { recursive: true, force: true }); } catch { /* somebody works in it */ } }
  return used();
}
