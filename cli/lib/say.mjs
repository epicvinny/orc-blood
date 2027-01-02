// How every command answers: short text or --json, and an exit code that says pass, fail or doesn't count.
//
// An answer is { verdict, lines, problems, unchecked, ...what the command found }:
//   verdict    'pass', 'fail', or 'void': nothing was judged (a wrong command line, a missing tool, a play that expects nothing), or a part of it had no answer and nothing else is wrong
//   lines      the text for people and agents, without the problems. Not in --json
//   problems   [{ what, where?, fix }]: what is wrong, where it is, what to do
//   hints      the same for what may be meant so; they change no verdict
//   unchecked  sentences: what nobody looked at. Only pass or fail need them
import fs from 'node:fs';
import path from 'node:path';
import { WINDOWS, patiently } from './move.mjs';

export const CODES = { pass: 0, fail: 1, void: 2 };

/** Ends a command without a verdict: something it needs isn't there, or it was called wrongly. */
export class Stopped extends Error {
  constructor(what, fix, where) { super(what); this.name = 'Stopped'; this.fix = fix; this.where = where; }
}
export const stopped = (what, fix, where) => new Stopped(what, fix, where);

/** Every command asks this before it writes into a game: nothing below the game's folder that is a link is followed. `file` is a path from there or a
 *  whole one. What lies outside was named by whoever runs orc, and is theirs to choose. */
export function noLink(game, file) {
  const real = (at) => { try { return fs.realpathSync.native(at); } catch { return null; } }, whole = path.resolve(game, file), own = real(game);
  // the game's folder on the way there, by whatever way it was named
  let top = null;
  for (let at = whole; ; at = path.dirname(at)) { if (own && real(at) === own) top = at; if (at === path.dirname(at)) break; }
  if (!top) return;
  const parts = path.relative(top, whole).split(path.sep).filter(Boolean);
  for (let k = 1; k <= parts.length; k++) {
    const it = fs.lstatSync(path.join(top, ...parts.slice(0, k)), { throwIfNoEntry: false }), name = parts.slice(0, k).join('/');
    if (!it) return;
    if (it.isSymbolicLink()) throw stopped(`${name} is a link to somewhere else, and orc writes through none`, 'Put the folder or the file itself there, or take the link away.', name);
  }
}

/** Makes a folder and looks whether something can be written there, by writing: a sandbox often says yes and then refuses.
 *  An agent mostly works in one that lets it write only into the game's folder, and orc has a folder of its own elsewhere. */
export function mayWrite(folder) {
  const probe = path.join(folder, `.try-${process.pid}-${Math.random().toString(36).slice(2)}`);
  try { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(probe, ''); patiently(() => fs.unlinkSync(probe)); } catch (e) {
    if (['ENOSPC', 'EDQUOT'].includes(e.code)) throw stopped(`there is no room on the disk for what orc writes into ${folder} (${e.code})`, 'Make room and run the same command again.', 'the disk');
    throw stopped(`orc may not write into ${folder} (${e.code})`, 'If an agent runs this in a sandbox, let it run orc outside of it. The folder for orc\'s tools can also be another one, if it stays there: name it in ORC_HOME, the same one every time.', 'a closed folder');
  }
}
/** A path for a line that somebody copies. On Windows in the form that cmd, PowerShell and Git's bash all read. Only a $ or
 *  a ` has none: between " both shells would put something else there, and cmd knows no '. So that one is for the shells. */
export const quoted = (f, windows = WINDOWS) => {
  if (windows && /[$`]/.test(f)) {
    // Its beginning, at least ./ or C:/, stands before the ': only then PowerShell takes what is quoted in pieces for one
    // word, as bash does.
    const way = f.replaceAll('\\', '/'), all = /^([a-z]:|\.{0,2})\//i.test(way) ? way : `./${way}`, [plain] = /^[\w./:]+/.exec(all);
    return `${plain}'${all.slice(plain.length).replaceAll('\'', '\'"\'"\'')}'`;
  }
  if (windows) return /^[\w.-]+$/.test(f) ? f : `"${f.replaceAll('\\', '/')}"`;
  return /^[\w./-]+$/.test(f) ? f : `'${f.replaceAll('\'', '\'\\\'\'')}'`;
};
/** The file that an installed `orc` runs, or null: elsewhere it is a link to it. On Windows npm writes a small orc.cmd that
 *  names it, and some that stand in for npm write one more, that names the first. */
const behind = (found) => {
  if (!WINDOWS) return fs.realpathSync.native(found);
  for (let at = found, n = 0; n < 4 && fs.existsSync(at); n++) {
    if (!/\.cmd$/i.test(at)) return fs.realpathSync.native(at);
    const named = /"([^"]*orc\.(?:mjs|cmd))"/i.exec(fs.readFileSync(at, 'utf8'))?.[1].replace(/^%(?:~dp0|dp0%)/, () => `${path.dirname(at)}/`);
    if (!named) return null;
    at = path.resolve(named);
  }
  return null;
};
/** How this very command is called on this computer, for a line that somebody copies. */
export function me(env = process.env) {
  const own = fs.realpathSync.native(path.join(import.meta.dirname, '../orc.mjs'));
  const found = (env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, WINDOWS ? 'orc.cmd' : 'orc')).find((f) => fs.existsSync(f));
  return found && behind(found) === own ? 'orc' : `node ${quoted(own)}`;
}
/** Whoever copies "Run: orc doctor" gets nowhere when no `orc` is installed. In --json it stays the short name. */
const callable = (fix) => fix?.replace(/: orc (?=[a-z])/g, () => `: ${me()} `);

/** Text for a terminal: a sign that would steer it, from a name or a word of a game, is shown as ?. */
export const plainly = (text) => text.replaceAll('\r\n', '\n').replace(/[\0-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, '?');
/** A name or a word of a game that has to stay on its line. */
export const inOneLine = (word) => word.replace(/[\0-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, '?');
/** JSON leaves some of them as they are. */
const plainJson = (it) => JSON.stringify(it, null, 1).replace(/[\x7f-\x9f]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`);

export function print(command, answer, json) {
  const { verdict, lines = [], problems = [], hints = [], unchecked = [], ...more } = answer;
  if (json) process.stdout.write(`${plainJson({ command, verdict, exit: CODES[verdict], problems, ...(hints.length && { hints }), ...(unchecked.length && { unchecked }), ...more })}\n`);
  else {
    const out = [...lines];
    for (const p of problems) out.push(`${p.late ? 'NOTHING' : 'WRONG '} ${p.where ? `${p.where}: ` : ''}${p.what}`, `       Do: ${callable(p.fix)}`);
    for (const p of hints) out.push(`LOOK   ${p.where ? `${p.where}: ` : ''}${p.what}`, `       If it isn't meant so: ${callable(p.fix)}`);
    if (unchecked.length) out.push('Not checked:', ...unchecked.map((u) => `  - ${u}`));
    out.push({ pass: 'PASS', fail: `FAIL, ${problems.length === 1 ? '1 problem' : `${problems.length} problems`}`, void: `DOESN'T COUNT, ${more.checks?.length ? `all but ${problems.length} passed` : 'nothing was judged'}` }[verdict]);
    process.stdout.write(`${plainly(out.join('\n'))}\n`);
  }
  return CODES[verdict];
}

/** News while it works, on standard error, so that --json stays clean. */
export const tell = (line) => process.stderr.write(`${plainly(line)}\n`);

/** Reads `--name value`, `--name=value` and `--name`. `known`: { name: true for a value, false for a switch, 'many' for a list of values }. */
export function options(argv, known) {
  const named = {}, plain = [];
  const all = { json: false, help: false, ...known };
  for (let i = 0; i < argv.length; i++) {
    if (/^-[a-z]/i.test(argv[i])) throw stopped(`there is no ${argv[i]} here`, 'Options have two lines before their name. See: orc help');
    if (!argv[i].startsWith('--')) { plain.push(argv[i]); continue; }
    const [name, ...given] = argv[i].slice(2).split('=');
    if (!Object.hasOwn(all, name)) throw stopped(`there is no --${name} here`, `It knows ${Object.keys(all).map((n) => `--${n}`).join(', ')}.`);
    if (!all[name]) { if (given.length) throw stopped(`--${name} takes no value`, `Write only --${name}.`); named[name] = true; continue; }
    // A value may begin with a minus, as in --from -3,2,5, but not with two.
    const value = given.length ? given.join('=') : argv[++i];
    if (!value || (!given.length && value.startsWith('--'))) throw stopped(`--${name} needs a value`, 'See: orc help');
    if (all[name] === 'many') (named[name] ??= []).push(value); else named[name] = value;
  }
  return { named, plain };
}
