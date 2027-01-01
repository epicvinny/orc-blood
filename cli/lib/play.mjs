// orc play: written input at a fixed step, without a page and without a picture. run.mjs does the playing.
import fs from 'node:fs';
import path from 'node:path';
import { STEPS } from '../web/game.js';
import { LEVELS, readPlay, steps as readSteps, writePlay } from '../web/play.js';
import { inLine } from './line.mjs';
import { asPlayed, markOf, marksOf } from './marks.mjs';
import { build, findGame, newGame, short, sum } from './project.mjs';
import { runPlay, runPlays } from './run.mjs';
import { noLink, options, stopped, tell } from './say.mjs';

export const help = `orc play FILE... [--watch NAMES] [--every TIME] [--json]
orc play --auto [--for TIME] [--seed N] [--level low|medium|high|cinema] [--scene NAME] [--write FILE]
orc play --forget FILE...
  Plays a written play and says whether every expect line came true. The same input gives the same result every time;
  orc plays it twice to be sure. A play that passed is kept: orc check plays it again from then on. --forget ends that.
  --watch score,ship.x   shows these numbers every second, or every --every steps
  --auto                 the game's own simple player plays until the game is won or lost, 5 minutes at most
  --scene NAME           with --auto: begin in one of the game's named scenes
  --write FILE           writes what it did as a play. Written again, it keeps the expect and wait lines that you put at its end
What a play can say:
  seed 7                                  hold thrust+left 60             (60 steps are a second; 1s is the same)
  scene crowd                             optional named scene (before the first step, alongside seed and level)
  wait 2s                                 hold thrust 60 look 90 0        (degrees right and up, over that time:
                                          held keys go on, so one walks a bow. wait 30 look 90 0 turns on the spot)
  tap restart                             until state = won within 60s hold thrust
  expect score >= 3                       # a remark
  expect open = true                      a flag is true or false, and never 1 or 0
  expect sound.pass >= 3                  how often the game asked for a sound so far; --watch sound.pass shows it, too
  voice silent                            nobody answers for people who talk (before the first step; without it a pretended
                                          voice does, and voice none gives the written lines at once, as online)
  type baker How old are you?             the player types to somebody who talks; leave baker: Escape, or the cross beside the line
  tell answer baker 2 One loaf.           with voice silent: the answer to the baker's second question
  wire 80ms jitter 20ms loss 5%           for a game for many: from now on the line to its server is like that, one way
  see [LABEL]                             opt-in render checkpoint during orc check (also: see at TIME [LABEL])`;

const clock = (n) => `${(n / STEPS).toFixed(n % STEPS ? 2 : 0)}s`;

const keptFile = (game) => path.join(game, 'plays/kept.json');
/** The plays that passed once: { 'plays/win.play': SHA-256 of what passed }. */
export function kept(game) {
  try { return JSON.parse(fs.readFileSync(keptFile(game), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw stopped(`plays/kept.json can't be read: ${e.message}`, 'Mend it, or bring it back from Git. It names the plays that passed.');
  }
}
export function keep(game, list) {
  noLink(game, keptFile(game));
  fs.mkdirSync(path.join(game, 'plays'), { recursive: true });
  fs.writeFileSync(keptFile(game), `${JSON.stringify(Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
}

export function loadPlay(game, file) {
  const from = [path.resolve(file), path.resolve(`${file}.play`), path.join(game, file), path.join(game, 'plays', file), path.join(game, 'plays', `${file}.play`), path.join(marksOf(game), file), path.join(marksOf(game), `${file}.play`)].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  if (!from) throw stopped(`there is no play ${file}`, `Plays are in plays/: ${fs.existsSync(path.join(game, 'plays')) ? fs.readdirSync(path.join(game, 'plays')).filter((f) => f.endsWith('.play')).join(', ') || 'none yet' : 'none yet'}.`);
  const text = fs.readFileSync(from, 'utf8'), name = short(game, from);
  const play = { ...readPlay(text), name, text }, mark = markOf(from);
  // what came from outside comes again by itself, and nobody else answers
  return mark ? { ...play, mark, voice: mark.told.length ? null : mark.voice ?? null } : play;
}
export const badLines = (play) => play.wrong.map((w) => ({ where: `${play.name}:${w.line}`, what: w.what, fix: w.fix }));

const table = (rows) => {
  if (!rows.length) return [];
  const names = Object.keys(rows[0]), wide = names.map((n) => Math.max(n.length, ...rows.map((r) => String(r[n]).length)));
  return [names, ...rows.map((r) => names.map((n) => r[n]))].map((r) => `  ${r.map((v, i) => String(v).padStart(wide[i])).join('  ')}`);
};

export async function play(argv) {
  const { named, plain } = options(argv, { watch: true, every: true, auto: false, for: true, seed: true, level: true, scene: true, write: true, forget: false, 'as-played': false });
  const game = findGame();
  const time = (word, name) => readSteps(word) ?? (() => { throw stopped(`--${name} ${word} is no time`, 'Write steps, such as 60, or seconds, such as 1.5s.'); })();
  if (named.forget) {
    if (!plain.length) throw stopped('it does not say which play to forget', 'For example: orc play --forget win');
    return inLine(game, 'orc play', async () => {
    const list = kept(game), out = plain.map((f) => [f, short(game, f), `plays/${f}`, `plays/${f}.play`].find((n) => n in list) ?? (() => { throw stopped(`${f} was not kept`, `Kept are: ${Object.keys(list).join(', ') || 'none'}.`); })());
    for (const n of out) delete list[n];
    keep(game, list);
    return { verdict: 'pass', forgotten: out, lines: out.map((n) => `forgotten: ${n}. The file is still there, and orc check doesn't play it any more.`) };
    });
  }
  if (!named.auto) for (const k of ['for', 'seed', 'level', 'scene', 'write']) if (named[k] !== undefined) throw stopped(`--${k} goes only with --auto`, ['seed', 'level', 'scene'].includes(k) ? `Write it into the play: ${k} ${named[k]}` : 'See: orc help play');
  if (named.auto ? plain.length : !plain.length) throw stopped(named.auto ? '--auto plays by itself and takes no file' : 'it does not say which play', 'For example: orc play plays/win.play, or orc play --auto');
  const watch = named.watch?.split(',').filter(Boolean) ?? [], every = named.every ? time(named.every, 'every') : STEPS;
  if (named.seed !== undefined && !/^\d+$/.test(named.seed)) throw stopped('a seed is a whole number', 'For example: --seed 7');
  if (named.level !== undefined && !(named.level in LEVELS)) throw stopped('a level is low, medium, high or cinema', 'For example: --level low');
  const plays = named.auto ? [] : plain.map((f) => loadPlay(game, f));
  if (named['as-played'] && !(plays.length === 1 && plays[0].mark)) throw stopped('--as-played goes with one mark', 'For example: orc play mark-3 --as-played');

  return inLine(game, 'orc play', async () => {
    const { own, ...bad } = before(game, named.write);
    if (!own) return bad;
    const { module, problems } = named['as-played'] ? asPlayed(plays[0].mark) : await build(game, { quick: true });
    if (!module) return { verdict: 'fail', problems, lines: ['The game doesn\'t build, so nothing was played.'] };
    if (named.auto) return byItself(game, module, { watch, every, most: named.for ? time(named.for, 'for') : 5 * 60 * STEPS, seed: BigInt(named.seed ?? 1), level: LEVELS[named.level ?? 'medium'], scene: named.scene ?? null, write: named.write, own });
    const all = [], lines = [], wrong = [], list = kept(game);
    const good = plays.filter((p) => !p.wrong.length), results = await runPlays(game, module, good, { watch, every, saves: true }), ran = new Map(results.map((r, i) => [good[i], r]));
    const fell = named['as-played'] || !results.some((r) => r.problems.some((p) => p.fell !== undefined)) ? [] : await (await import('./fall.mjs')).tellsWhere(game, good, results, { hears: tell });
    for (const p of plays) {
      const r = ran.get(p) ?? { verdict: 'fail', problems: badLines(p), judged: [], steps: 0, watched: [] };
      wrong.push(...r.problems);
      if (r.look) lines.push(`LOOK   ${p.name}: ${r.look}`);
      const { verdict } = r;
      all.push({ play: p.name, verdict, steps: r.steps, seconds: r.steps / STEPS, numbers: r.numbers, expected: r.judged, ...(r.look && { look: r.look }), ...(watch.length && { watched: r.watched }), memory: r.memory });
      lines.push(`${{ pass: 'ok     ', fail: 'WRONG  ', void: 'nothing' }[verdict]}  ${p.name}: ${r.steps} steps (${clock(r.steps)}), ${r.judged.filter((j) => j.ok).length} of ${r.judged.length} expected`, ...table(r.watched));
      if (r.numbers) lines.push(`  at the end: ${Object.entries(r.numbers).map(([k, v]) => `${k} ${v}`).join(', ')}`);
      if (verdict === 'pass') {
        // Only plays of the game's own folder: another place may be gone tomorrow.
        if (!p.name.startsWith('plays/')) lines.push(`  Not kept, because it isn't in plays/. Move it there, and orc check plays it from then on.`);
        else { if (!(p.name in list)) lines.push('  Kept: orc check plays it again from now on.'); list[p.name] = sum(p.text); }
      }
    }
    lines.push(...fell);
    if (all.some((a) => a.verdict === 'pass' && a.play.startsWith('plays/'))) keep(game, list);
    return { verdict: all.some((a) => a.verdict === 'fail') ? 'fail' : all.some((a) => a.verdict === 'void') ? 'void' : 'pass', problems: wrong, plays: all, lines };
  });
}

const TITLE = 'Written by orc play --auto';
/** The expect and wait lines that somebody put at the end of a play which --auto wrote, to keep them when it is written again. One that was written by
 *  hand, or changed in the middle, would be lost. --auto itself ends with `expect state = ...`, so a wait is somebody's own only behind that. */
function added(file, name) {
  if (!fs.existsSync(file)) return [];
  if (!fs.statSync(file).isFile()) throw stopped(`${name} is a folder`, 'Name a file: --write plays/auto.play');
  const text = fs.readFileSync(file, 'utf8'), another = 'Give --write another name, or delete the file first.';
  if (!text.startsWith(`# ${TITLE}`)) throw stopped(`${name} was not written by --auto, and it would be lost`, another);
  const lines = text.split(/\r?\n/), said = lines.map((l) => l.replace(/(^|\s)#.*$/, '').trim().replace(/\s+/g, ' ')), state = /^expect state = (menu|playing|won|lost)$/;
  const first = said.findIndex((l) => /^(expect|until|see)(\s|$)/.test(l)), wait = first < 0 ? -1 : said.findIndex((l, i) => i > first && l.startsWith('wait '));
  // With a wait behind it, the first expect has to be the end that --auto wrote itself: else that wait may be one of its own steps.
  if (first >= 0 && (said.slice(first).some((l) => l && !/^(expect|wait|see)(\s|$)/.test(l)) || (wait >= 0 && !/^expect state = (won|lost)$/.test(said[first])))) throw stopped(`${name} has lines of yours between its steps, and they would be lost`, another);
  const from = said.slice(0, first < 0 ? lines.length : first).findLastIndex(Boolean) + 1;
  // Its own end is written anew. Behind a wait, all the others are somebody's.
  return lines.slice(from).filter((l, i) => l.trim() && !(wait >= 0 ? from + i === first : state.test(said[from + i])));
}

/** What is kept of the file that --auto writes to, or the answer when a line of it can't be read. Asked before the game is built. */
function before(game, write) {
  const own = write ? added(path.resolve(write), short(game, path.resolve(write))) : [], unread = readPlay(own.join('\n')).wrong;
  // Said before anything is played: a line that can't be read would be passed over in silence.
  if (unread.length) return { verdict: 'fail', problems: unread.map((w) => ({ where: `${short(game, path.resolve(write))}: ${own[w.line - 1].trim()}`, what: w.what, fix: w.fix })), lines: ['Nothing was played or written.'] };
  return { own };
}

async function byItself(game, module, { watch, every, most, seed, level, scene, write, own }) {
  const r = await runPlay(game, module, { seed, level, scene, orders: [], wrong: [] }, { name: 'the game\'s own player', watch, every, auto: most, saves: !scene });
  const state = r.numbers?.state, problems = [...r.problems];
  const lines = [`${r.steps} steps (${clock(r.steps)}): ${state ?? 'stopped'}`, ...table(r.watched)];
  if (r.numbers) lines.push(`  at the end: ${Object.entries(r.numbers).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (r.look) lines.push(`LOOK   ${r.look}`);
  if (!problems.length && state !== 'won') problems.push({ what: `the game's own player ${state === 'lost' ? 'lost' : `had not won after ${clock(r.steps)}`}`, fix: 'Either the game can\'t be won, or its player isn\'t good enough. Look at the way with --watch, or give it longer with --for.' });
  let written;
  if (write && r.numbers) {
    const text = writePlay(newGame(module, { seed, level, scene }), r.inputs, { seed, level, scene, title: TITLE, last: [`expect state = ${state}`, ...own] });
    // Written down in degrees and played again: only then it says what it says.
    const again = await runPlay(game, module, readPlay(text), { name: write });
    written = short(game, write);
    noLink(game, path.resolve(write));
    fs.mkdirSync(path.dirname(path.resolve(write)), { recursive: true });
    fs.writeFileSync(path.resolve(write), text);
    lines.push(`Written to ${written}, ${r.inputs.length} steps.${own.length ? ` Your ${own.length === 1 ? 'line' : `${own.length} lines`} at its end stayed.` : ''}${state === 'won' ? '' : ` It wasn't won, so the play expects now: state = ${state}.`}`);
    // The first line is its own: when that comes true, only what somebody added can be wrong.
    if (again.verdict !== 'pass' && again.judged[0]?.ok) problems.push(...again.problems);
    else if (again.verdict !== 'pass') problems.push({ where: written, what: 'played from the file, it ends another way', fix: 'The mouse\'s way is written with six decimals, and this game needs more. Write the play by hand.' });
  }
  return { verdict: problems.length ? 'fail' : 'pass', problems, steps: r.steps, seconds: r.steps / STEPS, numbers: r.numbers, seed: String(seed), ...(scene && { scene }), ...(watch.length && { watched: r.watched }), memory: r.memory, ...(written && { written }), lines };
}
