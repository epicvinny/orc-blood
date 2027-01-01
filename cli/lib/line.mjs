// One at a time: two Blood runs in one folder cancel each other, and agents call commands side by side. So whoever comes
// waits in line, first come first served. The line is a folder: a numbered ticket for each that waits or works, and
// `works` for the one whose turn it is. Every file gets there whole, by a link, so nobody ever reads half of one.
// A disk without hard links, such as exFAT, gets it in one short write instead.
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { wholeGame } from './aside.mjs';
import { nap, patiently, remove } from './move.mjs';
import { mayWrite, noLink, tell } from './say.mjs';

/** What a file says, or null when there is none. On a disk without links one may be there a moment before its text, or with
 *  half of the number that it begins with: that is waited for, `ms` at the most. */
const read = (file, ms = 500) => {
  for (const end = Date.now() + ms; ;) {
    let text;
    try { text = patiently(() => fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    if (/^\d+ /.test(text) || Date.now() >= end) return text;
    nap(5);
  }
};
/** Whether the process that wrote this still lives. An empty or broken file is nobody's. */
const alive = (text) => lives(Number(/^(\d+) /.exec(text ?? '')?.[1] ?? 0));
/** Whether a process with this number runs. */
export const lives = (pid) => { if (!(pid > 0)) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** What a disk without links answers: exFAT on Windows EISDIR, FAT on Linux EPERM, a shared folder in a virtual machine EXDEV. */
const LINKLESS = ['EISDIR', 'EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EINVAL', 'EXDEV'];
/** Makes a file with this text if there is none: true for the one who made it. */
export const claim = (file, text) => {
  const whole = path.join(path.dirname(file), `.${process.pid}-${Math.random().toString(36).slice(2)}`);
  fs.writeFileSync(whole, text);
  try {
    try { patiently(() => fs.linkSync(whole, file)); } catch (e) {
      if (!LINKLESS.includes(e.code)) throw e;
      patiently(() => fs.writeFileSync(file, text, { flag: 'wx' }));      // it, too, only makes a file that isn't there
    }
    return true;
  } catch (e) { if (e.code === 'EEXIST') return false; throw e; } finally { remove(whole); }
};
/** Clears away what a dead process left. Two may see it at the same time, and one of them may already have taken the
 *  place anew; so only who holds `clears` looks again and removes. */
export const clear = (file) => {
  const broom = path.join(path.dirname(file), 'clears'), me = `${process.pid} ${Math.random()}`;
  if (!claim(broom, me)) { const who = read(broom); if (who !== null && !alive(who)) remove(broom); return; }
  try { const text = read(file); if (text !== null && !alive(text)) remove(file); } finally { remove(broom); }
};

/** Runs `work` when nobody else works in `folder` any more. `name` is what the others are told. `work` gets a function: what it
 *  hands over is called at the first Ctrl+C or kill instead of the end, to save what is there. The second one ends at once. */
export async function inLine(folder, name, work) {
  const line = path.join(folder, '.orc/line'), works = path.join(line, 'works');
  noLink(folder, works);
  mayWrite(line);
  const tickets = () => fs.readdirSync(line).filter((f) => /^\d+$/.test(f)).sort((a, b) => a - b);
  let mine, me;
  do { mine = String(Number(tickets().at(-1) ?? 0) + 1); me = `${process.pid} ${mine} ${name}`; } while (!claim(path.join(line, mine), me));
  const ticket = path.join(line, mine);
  const leave = () => { remove(ticket); if (read(works, 0) === me) remove(works); };      // whoever ends waits for nobody
  let first = null;
  const end = (code) => () => { const f = first; first = null; if (f) f(); else { leave(); process.exit(code); } };
  const on = { exit: leave, SIGINT: end(130), SIGTERM: end(143), SIGBREAK: end(149) };      // the last one comes only on Windows: Ctrl+Break, and what other programs send there
  for (const [event, f] of Object.entries(on)) process.on(event, f);
  try {
    for (let told = false; ; await wait(150)) {
      let next = null;
      for (const t of tickets()) { const text = read(path.join(line, t)); if (alive(text)) { next = t; break; } if (text !== null) clear(path.join(line, t)); }
      if (next === mine && claim(works, me)) break;
      const who = read(works);
      if (who !== null && !alive(who)) { clear(works); continue; }
      if (!told && (who || next !== mine)) { tell(`waiting: ${who?.split(' ').slice(2).join(' ') || 'another orc command'} works in this folder`); told = true; }
    }
    if (name !== 'orc upgrade') wholeGame(folder, true);      // whoever worked here before may have been killed
    return await work((f) => { first = f; });
  } finally {
    leave();
    for (const [event, f] of Object.entries(on)) process.off(event, f);
  }
}
