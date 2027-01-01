// What was built once is there for every folder of this computer. A game's module lies here under one sum of all that it is made from (project.mjs reckons it): the
// same files with the same tools are always the same module, in whichever folder they lie. So a copy of a game, another worktree, and a change that was taken back
// need neither Blood nor a linker.
//
// Each module is one file whose name says both: what it was made from, and what it is itself. It gets its name only when it is whole, and whoever takes it reckons
// its sum again. Nothing here comes from a game's own folder, so a strange game can't put a module under another one's name.
//
// Of several that ask for the same at the same time one builds, and the others wait for what comes of it: INPUTS.works says who that is.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { claim, clear, lives } from './line.mjs';
import { move, removeFile } from './move.mjs';
import { tell } from './say.mjs';
import { HOME } from './tools.mjs';

/** Where they lie. ORC_BUILDS names another folder, for computers where several ORC_HOMEs work on the same games. */
export const FOLDER = process.env.ORC_BUILDS ? path.resolve(process.env.ORC_BUILDS) : path.join(HOME, 'builds');
/** So much is kept: what was not taken for longest goes first. */
const KEPT = 800e6;
/** Whoever builds says so again every few seconds. One that has been silent for so long is gone, also when its number belongs to another program now. */
const BEATS = 4000, SILENT = 90e3;
const sumOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const NAME = /^([0-9a-f]{64})-([0-9a-f]{64})\.wasm$/;
const list = () => { try { return fs.readdirSync(FOLDER); } catch { return []; } };

/** The module made from `inputs`, or null. */
export function taken(inputs) {
  for (const f of list()) {
    const [, from, is] = NAME.exec(f) ?? [];
    if (from !== inputs) continue;
    const file = path.join(FOLDER, f);
    try {
      if (!fs.lstatSync(file).isFile()) continue;
      const bytes = fs.readFileSync(file);
      if (sumOf(bytes) !== is) { removeFile(file); continue; }
      const now = new Date();
      // when it was last of use, for whoever makes room
      try { fs.utimesSync(file, now, now); } catch { /* then it only goes sooner */ }
      return bytes;
    } catch { /* just taken away, or held: then it is as if it weren't there */ }
  }
  return null;
}
/** Keeps a module. Where nobody may write, the next one builds again, and that is all. */
export function keep(inputs, bytes) {
  const file = path.join(FOLDER, `${inputs}-${sumOf(bytes)}.wasm`), next = `${file}.${process.pid}`;
  try {
    fs.mkdirSync(FOLDER, { recursive: true });
    if (fs.existsSync(file)) return;
    try { fs.writeFileSync(next, bytes, { flag: 'wx' }); move(next, file); } finally { removeFile(next); }
    room(file);
  } catch { /* a folder that nobody may write to, or a full disk */ }
}
/** Makes room, and clears away what somebody left who was ended. */
function room(but) {
  const all = list().filter((f) => NAME.test(f)).flatMap((f) => { const at = path.join(FOLDER, f), s = fs.statSync(at, { throwIfNoEntry: false }); return s ? [{ at, size: s.size, used: s.mtimeMs }] : []; }).sort((a, b) => a.used - b.used);
  let left = all.reduce((n, f) => n + f.size, 0);
  for (const f of all) { if (left <= KEPT) break; if (f.at === but) continue; try { fs.rmSync(f.at, { force: true }); left -= f.size; } catch { /* somebody reads it */ } }
  for (const f of list()) { const pid = Number(/\.wasm\.(\d+)$/.exec(f)?.[1]); if (pid && !lives(pid)) try { fs.rmSync(path.join(FOLDER, f), { force: true }); } catch { /* the next one does it */ } }
}

/** Gives what is there for `inputs`, or else what `work` makes, and lets nobody else on this computer make the same meanwhile. `work` gives { bytes, .. }. */
export async function once(inputs, work) {
  const mark = path.join(FOLDER, `${inputs}.works`), there = () => { const bytes = taken(inputs); return bytes && { bytes, known: true }; };
  let mine = false;
  try {
    fs.mkdirSync(FOLDER, { recursive: true });
    for (let told = false; ; await wait(150 + Math.random() * 100)) {
      const had = there();
      if (had) return had;
      if ((mine = claim(mark, `${process.pid} builds`))) break;
      const s = fs.statSync(mark, { throwIfNoEntry: false });
      if (!s) continue;
      if (Date.now() - s.mtimeMs > SILENT) removeFile(mark); else clear(mark);
      if (!told) { told = true; tell('waiting: the very same game is being built in another folder'); }
    }
  } catch { mine = false; }      // a folder that nobody may write to: everybody builds alone
  if (!mine) return work();
  const beats = setInterval(() => { const now = new Date(); try { fs.utimesSync(mark, now, now); } catch { /* somebody thought it dead */ } }, BEATS), leave = () => removeFile(mark);
  process.once('exit', leave);
  try {
    // it may have come between the look and the mark
    return there() ?? await work();
  } finally { clearInterval(beats); process.off('exit', leave); leave(); }
}
