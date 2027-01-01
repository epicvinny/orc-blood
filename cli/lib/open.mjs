// orc open: play the game in one's own browser. It serves the game on this computer only, and when a file changes it
// builds again and the page begins anew. Ctrl+C ends it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import readline from 'node:readline';
import { Game, keyHints } from '../web/game.js';
import { mustAgree } from './agree.mjs';
import { raysPage } from './rays.mjs';
import { CLI } from './browser.mjs';
import { ofWindows } from './find.mjs';
import { inLine } from './line.mjs';
import { MOST_MARK, noteMark, takeMark } from './marks.mjs';
import { keyNameHints } from './names.mjs';
import { asProblem, assetsOf, build, filesIn, findGame, isGameError, pageOf, sizesOf } from './project.mjs';
import { inOneLine, options, plainly, print, stopped, tell } from './say.mjs';
export { me, quoted } from './say.mjs';
import { ONLY_HERE, TYPES } from './stage.mjs';
import { openDoor, voiceIn } from './voices.mjs';
import { weightsOf, weightsScript } from './weight.mjs';
import { PROFILE, cannot, chromeHere, inWords, noWindow, switches } from './window.mjs';

export const help = `orc open [FOLDER] [--scene NAME] [--no-browser | --window] [--port N] [--json]
  Play the game in your own browser: builds it, serves it on this computer only, and says its address.
  --scene NAME   open in one of the game's named scenes (only here, never on a published page)
  For a still in a kit game, add ?truth=64 to the address (&truth=64 after another option).
  F8 stops play and gathers 64 samples. F8 again plays on. See the kit guide for what is traced.
  With ?stats at the end of the address the page shows how fast it is, and F8 keeps the last seconds of play: what was pressed, a
  picture and a word about it. orc marks lists them, and every other command takes such a mark for a play.
  At a terminal it also opens the browser. It doesn't when an agent or a script runs it, over SSH, with --json or
  --no-browser, or with ORC_NO_BROWSER set: then open the address yourself.
  --window       in a Chrome window of orc's own, for when the game can't start in your browser. WebGPU is switched
                 on there also where Chrome holds it back. It has a profile of its own, shows only this game and reaches
                 nothing but this computer; your own browser stays as it is. Chrome calls that switch one for one's own
                 development, so an agent asks its person first. When a game can't start, orc offers this by itself.
  The game's sounds begin with the first key or click, and M turns them off and on, if it
  has any and doesn't use M itself.
  When a file of the game changes, it is built again and the page begins anew. A change that doesn't build is told here and
  on the page, and the game goes on as it was. Ctrl+C ends it.
  If people talk in the game, talk/settings.json says which voice speaks for them: orc help talk. Only here a real one ever does.`;

const PORT = 4710;

/** The program that opens an address, or why none is to be opened. */
export function opener({ asked, json, tty, env, platform }) {
  if (json) return { why: '--json is for programs' };
  if (asked) return { why: '--no-browser' };
  if (env.ORC_NO_BROWSER) return { why: 'ORC_NO_BROWSER is set' };
  if (!tty) return { why: 'nobody sits at a terminal here' };
  if (env.CI || env.SSH_CONNECTION || env.SSH_TTY) return { why: 'this is not the computer you sit at' };
  if (platform === 'darwin') return { program: 'open' };
  if (platform === 'win32') return { program: ofWindows('rundll32', env), before: ['url.dll,FileProtocolHandler'] };
  if (env.DISPLAY || env.WAYLAND_DISPLAY) return { program: 'xdg-open' };
  return { why: 'there is no screen here' };
}

// Only here and never in the game itself: orc publish doesn't take it along.
const RELOAD = `// orc open: begins anew when the game was built again, and says it when a change doesn't build.
const from = new EventSource('orc-events');
let note = null;
from.addEventListener('built', () => location.reload());
from.addEventListener('broken', (e) => {
  note ??= document.body.appendChild(document.createElement('pre'));
  note.style.cssText = 'position:fixed;left:0;right:0;bottom:0;margin:0;padding:12px 16px;max-height:40%;overflow:auto;white-space:pre-wrap;background:#300;color:#fff;font:14px/1.5 monospace';
  note.textContent = 'The last change does not build, so this is the game from before.\\n' + JSON.parse(e.data);
});
`;

/** Serves the game as it is at the moment: `now` has { wasm, name }, and `others` for a game that is played with others: the addresses that the page is told, as cli/web/wire.js reads them. Gives { server, say }. */
export function serve(game, now, port, voice, hears) {
  const web = path.join(CLI, 'web'), listeners = new Set();
  // Cache header-estimated .glb weights across HTTP requests; refresh only when .glb paths/sizes/mtimes change.
  let cachedWeightsKey = null, cachedWeightsTag = '';
  const weightsTag = () => {
    const glbs = [...assetsOf(game)].filter(([f]) => f.toLowerCase().endsWith('.glb'));
    const key = glbs.map(([f, at]) => { const st = fs.lstatSync(at, { throwIfNoEntry: false }); return `${f}:${st?.size ?? -1}:${st?.mtimeMs ?? -1}`; }).join('\0');
    if (key !== cachedWeightsKey) {
      cachedWeightsKey = key;
      cachedWeightsTag = weightsScript(weightsOf(game, glbs.map(([f]) => f)));
    }
    return cachedWeightsTag;
  };
  const reach = now.others ? `; connect-src 'self' ${[now.others.web, now.others.fast].filter(Boolean).map((a) => new URL(a).origin === 'null' ? a.replace(/\/$/, '') : new URL(a).origin).join(' ')}` : '';
  const server = http.createServer((ask, answer) => {
    const head = { 'content-security-policy': ONLY_HERE + reach, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' };
    const send = (code, type, body) => { answer.writeHead(code, { ...head, 'content-type': type, 'content-length': Buffer.byteLength(body) }); answer.end(ask.method === 'HEAD' ? undefined : body); };
    // Another page in the same browser could ask under a name of its own that leads here.
    const { port: own } = server.address();
    if (![`127.0.0.1:${own}`, `localhost:${own}`].includes(ask.headers.host)) return send(403, 'text/plain', 'only for this computer');
    // Nor may another page read what is here. Somebody who follows a link to the game comes from another page, too: that
    // is a visit and no reading, and the browser says so.
    const from = ask.headers['sec-fetch-site'], visits = ask.headers['sec-fetch-mode'] === 'navigate' && ask.headers['sec-fetch-dest'] === 'document';
    if ((ask.headers.origin && ask.headers.origin !== `http://${ask.headers.host}`) || (from && !['same-origin', 'none'].includes(from) && !visits)) return send(403, 'text/plain', 'only for the game\'s own page');
    // the only thing that isn't reading, and only while a real voice speaks
    if (voice.door && ask.url === '/orc-talk') return void voice.door.answer(ask, answer, head);
    // The page says that it can't start, and why. Browsers name where a POST comes from, and above only this page's own came through.
    if (ask.method === 'POST' && ask.url === '/orc-cannot' && ask.headers.origin) {
      let text = '';
      ask.setEncoding('utf8');
      ask.on('data', (d) => { text += d; if (text.length > 500) ask.destroy(); });
      ask.on('end', () => { const said = cannot(text); send(said ? 200 : 400, 'text/plain', ''); if (said) hears(said); });
      return undefined;
    }
    // F8 on the page with ?stats: what was played goes into .orc/marks/, and a word about it a little later.
    if (ask.method === 'POST' && ['/orc-mark', '/orc-mark-note'].includes(ask.url) && ask.headers.origin) {
      const parts = [], note = ask.url !== '/orc-mark', most = note ? 4096 : MOST_MARK;
      let size = 0;
      ask.on('data', (d) => { size += d.length; if (size > most) { send(413, 'text/plain', 'it is too long'); ask.destroy(); } else parts.push(d); });
      ask.on('end', () => {
        if (size > most) return;
        try {
          const all = Buffer.concat(parts), { name, line } = note ? noteMark(game, JSON.parse(all.toString())) : takeMark(game, all, { wasm: now.wasm });
          tell(line);
          send(200, 'application/json', JSON.stringify({ name }));
        } catch (e) { send(400, 'text/plain', e.message); }
      });
      return undefined;
    }
    if (ask.method !== 'GET' && ask.method !== 'HEAD') return send(405, 'text/plain', 'only for reading');
    let name;
    try { name = decodeURIComponent(new URL(ask.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { return send(400, 'text/plain', 'no address'); }
    if (name === 'orc-events') {
      if (ask.method === 'HEAD') return send(405, 'text/plain', 'only for listening');
      answer.writeHead(200, { ...head, 'content-type': 'text/event-stream' });
      answer.write('retry: 1000\n\n');
      listeners.add(answer);
      ask.on('close', () => listeners.delete(answer));
      return undefined;
    }
    if (name === 'orc-reload.js') return send(200, TYPES['.js'], RELOAD);
    if (name === 'rays.js') return send(200, TYPES['.js'], raysPage());
    if (name === 'game.wasm') return send(200, TYPES['.wasm'], now.wasm);
    // Only what is in these two lists: no way leads out of them.
    const file = filesIn(web).includes(name) ? path.join(web, name) : name.startsWith('assets/') ? assetsOf(game).get(name.slice(7)) : null;
    if (!file) return send(404, 'text/plain', 'there is no such file');
    let body;
    try { body = fs.readFileSync(file); } catch { return send(404, 'text/plain', 'the file is just gone'); }
    if (name === 'index.html') body = pageOf(body.toString(), now.name, sizesOf(game, now.wasm), `${weightsTag()}<meta name="orc-dev" content="1">\n${voice.door ? `<meta name="orc-voice" content="${voice.door.token}">\n` : ''}${now.others ? `<script type="application/json" id="orc-server">${JSON.stringify(now.others).replaceAll('<', '\\u003c')}</script>\n` : ''}`).replace('</html>', '<script type="module" src="orc-reload.js"></script>\n</html>');
    return send(200, TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream', body);
  });
  const say = (event, data = '') => { for (const l of listeners) l.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  return new Promise((done, fail) => {
    server.on('error', (e) => {
      if (e.code === 'EADDRINUSE' && port === null) { port = 0; server.listen(0, '127.0.0.1'); return; }
      fail(e.code === 'EADDRINUSE' ? stopped(`the port ${port} is taken`, 'Name another one, or leave --port away and orc finds one.') : stopped(`the page can't be served on this computer: ${e.code ?? e.message}`, 'Look whether 127.0.0.1 may be used here.'));
    });
    server.on('listening', () => done({ server, say }));
    server.listen(port ?? PORT, '127.0.0.1');
  });
}

/** What the game is made of, as it lies there: a text that changes when any of it does. */
const state = (game, folders) => ['workspace.blood', 'package.lock', ...folders.flatMap((d) => filesIn(path.join(game, d)).map((f) => `${d}/${f}`))].map((f) => { const s = fs.statSync(path.join(game, f), { throwIfNoEntry: false }); return `${f} ${s?.size} ${s?.mtimeMs}`; }).join('\n');

export async function open(argv, { json = false } = {}) {
  const { named, plain } = options(argv, { 'no-browser': false, window: false, port: true, scene: true });
  if (plain.length > 1) throw stopped('it opens one game at a time', 'Name one folder, or none inside the game.');
  const port = named.port === undefined ? null : Number(named.port);
  if (port !== null && !(Number.isInteger(port) && port >= 1024 && port <= 65535)) throw stopped(`--port ${named.port} is no port`, 'Use a number from 1024 to 65535, or leave it away.');
  if (named.window && named['no-browser']) throw stopped('--window and --no-browser don\'t go together', 'Take one of them.');
  const chrome = chromeHere(), blocked = noWindow() ?? (chrome ? null : 'Chrome, Edge or Chromium is not installed here');
  if (named.window && blocked) throw stopped(`no window can be opened: ${blocked}`, chrome ? 'Run it at the computer whose screen you see.' : 'Install Chrome: https://www.google.com/chrome');
  const game = findGame(plain[0]), code = ['game', 'engine'], everything = [...code, 'assets', 'talk'], scene = named.scene ?? null;
  /** Builds it and lets it begin once: a game that can't even begin must not take the place of one that runs. */
  const make = async (checkScene = null) => {
    const r = await inLine(game, 'orc open', () => build(game));
    if (!r.module) return r;
    try { const g = new Game(r.module, { scene: checkScene }); try { g.numbers(); } finally { g.free(); } return { ...r, about: g.about }; } catch (e) { if (!isGameError(e)) throw e; return { problems: [asProblem(e, 'the game\'s beginning')] }; }
  };

  mustAgree(game);
  // From the first moment on, Ctrl+C ends it and leaves nothing behind.
  let server = null, over = false, end, own = null;
  const ended = new Promise((done) => { end = done; }), leave = () => { if (over) return; over = true; own?.kill(); server?.close(); server?.closeAllConnections(); tell('\nstopped'); end(); process.exit(0); };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.prependListener(signal, leave);

  tell('building');
  let seen = state(game, everything), built = state(game, code);
  const first = await make(scene);
  if (!first.module) return { verdict: 'fail', problems: first.problems, lines: ['The game doesn\'t build or doesn\'t begin, so there is nothing to play yet.'] };
  const { about } = first, now = { wasm: first.bytes, name: about.name }, voice = { door: null }, made = await serve(game, now, port, voice, (said) => hears(said));
  ({ server } = made);
  const url = `http://127.0.0.1:${server.address().port}/${scene ? `?scene=${encodeURIComponent(scene)}` : ''}`, way = named.window ? { program: chrome } : opener({ json, asked: named['no-browser'], tty: !!process.stdout.isTTY, env: process.env, platform: process.platform });
  const keys = about.actions.filter((a) => a.keys.length).map((a) => `${a.name}: ${a.keys.join(' or ')}`);
  const openOwn = () => {
    own = spawn(chrome, switches(`${url}${scene ? '&' : '?'}own-window`), { stdio: 'ignore' });
    own.on('error', (e) => tell(`the window didn't open: ${e.code ?? e.message}`));
    // With 0 somebody closed it, or it handed the page to such a window that is open already.
    own.on('exit', (code, signal) => { if (code !== 0 && !over) tell(`The Chrome window ended by itself (${signal ?? code}). ${chrome} may not be allowed to keep a profile in ${PROFILE}, as one from a snap.\nWith Google Chrome it should open: https://www.google.com/chrome. Or open the address in another browser: ${url}`); });
  };
  // Said once for each reason: a page that is loaded anew says it again.
  const told = new Set(), hears = (said) => {
    const key = `${said.own} ${said.seen}`;
    if (told.has(key)) return;
    told.add(key);
    if (said.own) { tell(`The game can't start in its own window either: ${inWords(said)}. The page there says what helps.`); return; }
    tell(`The game can't start in that browser: ${inWords(said)}. The page there says what helps.`);
    if (own || blocked) return;
    const offer = 'orc can open it in a Chrome window of its own, with WebGPU switched on for this game only. Your own browser stays as it is.\nChrome shows a bar there that warns of this switch: it is meant for one\'s own development, and the window reaches nothing but this computer.';
    if (json || !process.stdin.isTTY || !process.stdout.isTTY) { tell(`${offer}\nAsk the person at this computer. After a yes, end this and run: orc open --window`); return; }
    const line = readline.createInterface({ input: process.stdin, output: process.stderr });
    line.on('SIGINT', leave);
    line.question(`${offer}\nOpen it? [y/N] `, (answer) => { line.close(); if (/^y(es)?$/i.test(answer.trim()) && !own) openOwn(); });
  };
  let hints = [...keyNameHints(about), ...keyHints(about)];
  /** Who speaks now, as talk/settings.json has it. When something is missing the voice pretends, and it is said why. */
  const speaks = () => {
    const v = voiceIn(game), name = v.settings.voice;
    if (!v.ready) voice.door = null;
    else if (voice.name !== JSON.stringify(v.settings)) voice.door = openDoor(game, v.settings, { say: tell });
    voice.name = v.ready ? JSON.stringify(v.settings) : null;
    return { name: v.ready ? name : 'pretend', hints: [...v.problems, ...v.missing.map((m) => ({ where: 'the voice only pretends', ...m }))] };
  };
  let speaker = speaks();
  hints.push(...speaker.hints);
  const lookLines = (list) => list.flatMap((h) => [`LOOK   ${h.where ? `${h.where}: ` : ''}${h.what}`, `       If it isn't meant so: ${h.fix}`]);
  if (json) print('open', { verdict: 'pass', url, name: about.name, ...(scene && { scene }), ...(voice.door && { voice: speaker.name }), keys, ...(hints.length && { hints }), browser: way.program ? 'opened' : `not opened: ${way.why}` }, true);
  else process.stdout.write(plainly(`${[`${inOneLine(about.name)}: ${url}`, ...(keys.length ? [`  ${inOneLine(keys.join(', '))}`] : []), ...(voice.door ? [`  Voice: ${speaker.name}. What each answer cost is said here, and what the player typed goes to it.`] : []), ...lookLines(hints), named.window ? 'A Chrome window of its own opens it, and reaches nothing but this computer. The bar in it warns of the switch for WebGPU.' : way.program ? 'Your browser opens it.' : `Open this address in your browser (it isn't opened by itself: ${way.why}).`, 'A change to a file builds it again. Ctrl+C ends it.'].join('\n')}\n`));
  if (named.window) openOwn();
  else if (way.program) {
    const child = spawn(way.program, [...way.before ?? [], url], { stdio: 'ignore', detached: true });
    child.on('error', () => tell(`${way.program} is not here. Open the address yourself: ${url}`));
    child.unref();
  }

  // Looked at twice a second and not told by the system: that works the same everywhere, and with every editor.
  while (!over) {
    await Promise.race([wait(500), ended]);
    if (over) break;
    const next = state(game, everything);
    if (next === seen) continue;
    await wait(200);
    if (state(game, everything) !== next) continue;      // still being written
    seen = next;
    const nextBuilt = state(game, code);
    if (nextBuilt !== built) {
      built = nextBuilt;
      tell('building');
      const r = await make().catch((e) => { if (e.name !== 'Stopped') throw e; return { problems: [{ what: e.message, fix: e.fix }] }; });
      if (!r.module) {
        const text = r.problems.map((p) => `${p.where ? `${p.where}: ` : ''}${p.what}\n  Do: ${p.fix}`).join('\n');
        tell(`The change doesn't build, the game goes on as it was.\n${text}`);
        made.say('broken', text);
        continue;
      }
      now.wasm = r.bytes;
      now.name = r.about.name;
      const nextHints = [...keyNameHints(r.about), ...keyHints(r.about)];
      if (JSON.stringify(nextHints) !== JSON.stringify(hints)) { hints = nextHints; if (hints.length) tell(lookLines(hints).join('\n')); }
    }
    const was = JSON.stringify(speaker);
    speaker = speaks();
    if (JSON.stringify(speaker) !== was) tell([`voice: ${speaker.name}`, ...lookLines(speaker.hints)].join('\n'));
    tell('the page begins anew');
    made.say('built');
  }
  return { plain: 0 };
}
