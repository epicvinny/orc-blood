// What orc check found out once about the very same files is true in every folder of this computer: a step of it that passed is not done again. It is kept beside the built modules
// (builds.mjs) under one sum of all that it depends on: the files of the game that it reads, the tools, and orc itself. Only what passed is kept. Whatever is wrong is looked at anew
// each time, because a busy computer can also be the reason.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FOLDER } from './builds.mjs';
import { move, removeFile } from './move.mjs';

const PLACE = path.join(FOLDER, 'passed');
/** So many are kept, each a few hundred bytes. */
const MOST = 4000;
export const sumOf = (x) => crypto.createHash('sha256').update(x).digest('hex');

let own = null;
/** One sum of orc itself: whoever changes how something is judged judges it anew. */
function mine() {
  if (own) return own;
  const all = crypto.createHash('sha256'), cli = path.join(import.meta.dirname, '..');
  for (const folder of ['lib', 'web', 'studio']) for (const f of fs.existsSync(path.join(cli, folder)) ? fs.readdirSync(path.join(cli, folder)).sort() : []) { const at = path.join(cli, folder, f); if (fs.statSync(at).isFile()) all.update(JSON.stringify([folder, f])).update(fs.readFileSync(at)); }
  return (own = all.digest('hex'));
}
const fileOf = (kind, parts) => path.join(PLACE, sumOf(JSON.stringify([mine(), process.version, kind, parts])));

/** What passed under this kind with these parts, or null. `still(what)`: whether the files that it then read are the same now. */
export function passed(kind, parts, still = () => true) {
  const file = fileOf(kind, parts);
  try {
    const { what, sum } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (sumOf(JSON.stringify(what)) !== sum || !still(what)) return null;
    const now = new Date();
    try { fs.utimesSync(file, now, now); } catch { /* then it only goes sooner */ }
    return what;
  } catch { return null; }
}
/** Says how it went this time: what passed is kept with `what`, and what didn't is forgotten, also if it passed before. */
export function went(kind, parts, good, what = {}) {
  const file = fileOf(kind, parts), next = `${file}.${process.pid}`;
  try {
    if (!good) { removeFile(file); return; }
    fs.mkdirSync(PLACE, { recursive: true });
    try { fs.writeFileSync(next, JSON.stringify({ what, sum: sumOf(JSON.stringify(what)) })); move(next, file); } finally { removeFile(next); }
    const all = fs.readdirSync(PLACE);
    if (all.length > MOST * 1.1) for (const f of all.map((f) => ({ f, t: fs.statSync(path.join(PLACE, f), { throwIfNoEntry: false })?.mtimeMs ?? 0 })).sort((a, b) => a.t - b.t).slice(0, all.length - MOST)) fs.rmSync(path.join(PLACE, f.f), { force: true });
  } catch { /* a folder that nobody may write to: then the next one does it again */ }
}

/** The sums of a game's files, each reckoned once. `names`: what assetsOf gives. */
export function sums(names) {
  const known = new Map();
  /** null: there is none of that name. */
  const of = (name) => { if (!known.has(name)) known.set(name, names.has(name) ? sumOf(fs.readFileSync(names.get(name))) : null); return known.get(name); };
  return { of, all: (list) => Object.fromEntries([...list].sort().map((n) => [n, of(n)])), same: (was) => Object.entries(was).every(([n, s]) => of(n) === s) };
}
