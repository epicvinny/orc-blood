// orc serve: a game for many on this computer alone: its server as a program of this computer, its page, and a window for each player.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { Game } from '../web/game.js';
import { inLine } from './line.mjs';
import { removeFile } from './move.mjs';
import { serve } from './open.mjs';
import { asProblem, build, bringPackages, findGame, fromBlood, isGameError } from './project.mjs';
import { inOneLine, options, plainly, print, stopped, tell } from './say.mjs';
import { installs, runBlood, systemClang } from './tools.mjs';
import { PROFILE, chromeHere, noWindow, switches } from './window.mjs';

export const help = `orc serve [FOLDER] [--players 2] [--seats 16] [--delay MS] [--jitter MS] [--loss PERCENT] [--port N] [--server-port N] [--no-browser] [--seconds N] [--json]
  For a game that others play in (fn online, see engine/net/README.md): builds its server, server/main.blood, as a program of this computer, starts it on
  127.0.0.1, and opens a window for each player. Nobody else on the net can reach it. Ctrl+C ends all of it.
  It runs the game's server as a program: not in a game that you don't trust.
  --players      how many windows, 0 to 8 (2)
  --seats        how many can play at once, 1 to 1000 (16)
  --port         the page's port
  --server-port  the game's port, different from the page's (a free one by default)
  --delay --jitter --loss   as if the line were that bad, one way: --delay 40 is 80 ms there and back
  --no-browser   only says the address; open it as often as you like
  --seconds      ends by itself
  Each window has to be seen: a browser lets a covered page stand still.`;

/** The sizes and places for so many windows side by side on a screen of some size. */
export const places = (many, [wide, high] = [1920, 1040]) => {
  const across = Math.ceil(Math.sqrt(many)), down = Math.ceil(many / across), [w, h] = [Math.floor(wide / across), Math.floor(high / down)];
  return Array.from({ length: many }, (_, k) => ({ x: (k % across) * w, y: Math.floor(k / across) * h, w, h }));
};
/** A line of the server's measurements in words. */
export const measured = (m) => `${m.players} ${m.players === 1 ? 'player' : 'players'}, a step takes ${(m.work.p50 / 1000).toFixed(2)} ms (1 in 100: ${(m.work.p99 / 1000).toFixed(2)}), late by ${(m.late.p99 / 1000).toFixed(2)} ms at most in 99 of 100${m.players ? `, ${(m.down / 1000 / m.players).toFixed(1)} kB/s down and ${(m.up / 1000 / m.players).toFixed(1)} up for each` : ''}${m.skipped ? `, ${m.skipped} steps left out` : ''}`;

/** Builds the server of a game: { program } or { problems }. */
export async function buildServer(game) {
  if (!fs.existsSync(path.join(game, 'server/main.blood'))) throw stopped('this game has no server', 'Write server/main.blood and server/package.blood. engine/net/README.md, "The server", has both.', 'server/main.blood');
  if (systemClang() < 16) throw stopped('building a server needs clang 16 or newer, and this computer has none', `Install it: ${installs('clang')}`, 'clang');
  const program = path.join(game, '.orc', process.platform === 'win32' ? 'server.exe' : 'server');
  fs.mkdirSync(path.dirname(program), { recursive: true });
  removeFile(program);
  await bringPackages(game);
  const r = await runBlood(['--json', 'build', 'server.main', '--release', '-o', program], { cwd: game });
  return r.code === 0 && fs.existsSync(program) ? { program } : { problems: fromBlood(game, { ...r, code: r.code || 1 }) };
}
/** Starts it. Gives { child, ready }: `ready` is its first line, and `each` gets every later one. */
export function startServer(program, args, each = () => {}) {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  return new Promise((done, fail) => {
    let ready = null;
    const gone = (why) => { if (!ready) fail(stopped(`the game's server ended before it was ready: ${why}`, 'Its own words stand above. If the port is taken, leave out --server-port.', 'server/main.blood')); };
    child.on('error', (e) => gone(e.code ?? e.message));
    child.on('exit', (code, signal) => gone(signal ?? `it ended with ${code}`));
    readline.createInterface({ input: child.stdout }).on('line', (text) => {
      let said;
      try { said = JSON.parse(text); } catch { return; }
      if (!ready) { ready = said; done({ child, ready }); } else each(said);
    });
  });
}

export async function serveGame(argv, { json = false } = {}) {
  const { named, plain } = options(argv, { players: true, seats: true, delay: true, jitter: true, loss: true, port: true, 'server-port': true, seconds: true, 'no-browser': false });
  if (plain.length > 1) throw stopped('it serves one game at a time', 'Name one folder, or none inside the game.');
  const number = (k, from, to, other, whole = true) => { const n = named[k] === undefined ? other : Number(named[k]); if (!(n >= from && n <= to) || (whole && !Number.isInteger(n))) throw stopped(`--${k} is a ${whole ? 'whole ' : ''}number from ${from} to ${to}`, `For example: --${k} ${other || from}`); return n; };
  const players = number('players', 0, 8, 2), seats = number('seats', 1, 1000, 16), seconds = number('seconds', 0, 86400, 0), port = named.port === undefined ? null : number('port', 1024, 65535, 4720);
  const gamePort = named['server-port'] === undefined ? 0 : number('server-port', 1024, 65535, 4721);
  if (gamePort === port) throw stopped('the page and the game need different ports', 'Choose another --server-port or leave it out.');
  const line = { delay: number('delay', 0, 2000, 0, false), jitter: number('jitter', 0, 2000, 0, false), loss: number('loss', 0, 100, 0, false) };
  const game = findGame(plain[0]), chrome = chromeHere(), why = named['no-browser'] || !players ? 'not asked for' : json ? '--json is for programs' : noWindow() ?? (chrome ? null : 'Chrome, Edge or Chromium is not installed here');

  let server = null, page = null, over = false, end;
  const own = [], ended = new Promise((done) => { end = done; });
  const leave = () => { if (over) return; over = true; for (const w of own) w.kill(); server?.kill(); page?.close(); page?.closeAllConnections(); end(); };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.prependListener(signal, leave);

  tell('building the page and the server');
  const made = await inLine(game, 'orc serve', async () => { const r = await build(game); return r.module ? { ...r, ...await buildServer(game) } : r; });
  if (made.problems?.length) return { verdict: 'fail', problems: made.problems, lines: ['The game or its server doesn\'t build, so there is nothing to play yet.'] };
  let about;
  try { const g = new Game(made.module); try { g.numbers(); about = g.about; } finally { g.free(); } } catch (e) { if (!isGameError(e)) throw e; return { verdict: 'fail', problems: [asProblem(e, 'the game\'s beginning')], lines: [] }; }
  if (!about.online) throw stopped('nobody else plays in this game', 'Write fn online() -> bool { true } into its `impl kit.Game`. engine/net/README.md has the rest.', 'game/game.blood');
  if (over) return { plain: 0 };

  let n = 0;
  const started = await startServer(made.program, ['--port', `${gamePort}`, '--seats', `${seats}`, '--seconds', `${seconds}`, '--delay', `${line.delay}`, '--jitter', `${line.jitter}`, '--loss', `${line.loss}`], (m) => { n += 1; if (json) console.log(JSON.stringify(m)); else if (n % 10 === 3) tell(measured(m)); });
  server = started.child;
  server.on('exit', leave);
  const { ready } = started, others = { web: `ws://127.0.0.1:${ready.ready}/`, ...(ready.fast && { fast: `https://127.0.0.1:${ready.fast}/`, sum: ready.sum }) };
  try {
    ({ server: page } = await serve(game, { wasm: made.bytes, name: about.name, others }, port, { door: null }, (said) => tell(`A page can't start: ${said.seen}`)));
  } catch (e) { leave(); throw e; }
  const url = `http://127.0.0.1:${page.address().port}/`;
  if (json) print('serve', { verdict: 'pass', url, name: about.name, server: others, seats }, true);
  else process.stdout.write(plainly(`${inOneLine(about.name)}, for ${seats}: ${url}\n  ${why ? `No window was opened (${why}). Open the address once for each player, each in a window of its own.` : `${players} ${players === 1 ? 'window' : 'windows'}, side by side. Keep all of them in sight: a covered page stands still.`}\n  Ctrl+C ends it.\n`));
  if (!why) for (const p of places(players)) {
    const w = spawn(chrome, [...switches(url, { profile: PROFILE }), `--window-position=${p.x},${p.y}`, `--window-size=${p.w},${p.h}`, '--new-window', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], { stdio: 'ignore' });
    w.on('error', (e) => tell(`a window didn't open: ${e.code ?? e.message}`));
    own.push(w);
    await new Promise((done) => { setTimeout(done, 700); });
  }
  await ended;
  return { plain: 0 };
}
