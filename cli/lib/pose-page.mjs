// The page of orc pose, which stays open while somebody works at a figure: all plays, marks and movements of the game to choose from, each taken when it is asked for, and taken
// anew by itself when something in the game's folder changes. What was there before the change is kept, to lay it beside the new one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { skeleton } from '../studio/model.js';
import { packed } from '../studio/take.js';
import { CLI } from './browser.mjs';
import { marks } from './marks.mjs';
import { assetsOf, madeFrom } from './project.mjs';
import { stopped, tell } from './say.mjs';
import { ONLY_HERE, TYPES } from './stage.mjs';
import { rowsOfLed } from './leading.mjs';
import { rowsOf, rowsOfKeys } from './trace.mjs';

const STUDIO = path.join(CLI, 'studio'), HOST = '127.0.0.1';
export const listen = (server, port = 0) => new Promise((done, fail) => { server.once('error', (e) => fail(stopped(`the page can't be served on this computer: ${e.code ?? e.message}`, e.code === 'EADDRINUSE' ? `Something else uses port ${port}. Take another: --port ${port + 1}` : 'Look whether 127.0.0.1 may be used here.'))); server.listen(port, HOST, () => done(server)); });
export const where = (server, query = '') => `http://${HOST}:${server.address().port}/${query}`;
/** What both kinds of page answer with. `of(name, url)`: a string, bytes, a file's path, or null. */
export function serving(of) {
  const pages = new Map(fs.readdirSync(STUDIO).map((f) => [f, path.join(STUDIO, f)]));
  return http.createServer(async (ask, answer) => {
    let name = '', body = null;
    try {
      const url = new URL(ask.url, 'http://x'), from = ask.headers['sec-fetch-site'];
      name = decodeURIComponent(url.pathname).slice(1) || 'index.html';
      // only this page asks here, and no other one that is open in the same browser
      const own = ask.headers.host === `${HOST}:${ask.socket.localPort}` && (!from || from === 'same-origin' || from === 'none');
      const file = pages.get(name);
      body = own && ask.method === 'GET' ? (file ? fs.readFileSync(file) : await of(name, url)) : null;
    } catch (e) { body = null; tell(`the page of orc pose: ${e.message}`); }
    // a browser goes to and fro in a film only when it may ask for parts of it
    const part = body && /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? ''), all = body?.length ?? 0;
    if (part && Number(part[1]) < all) { const from = Number(part[1]), to = part[2] ? Math.min(all - 1, Number(part[2])) : all - 1; answer.setHeader('content-range', `bytes ${from}-${to}/${all}`); body = Buffer.from(body).subarray(from, to + 1); }
    answer.writeHead(body === null || body === undefined ? 404 : part && answer.hasHeader('content-range') ? 206 : 200, { 'accept-ranges': 'bytes', 'content-type': TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream', 'content-security-policy': ONLY_HERE, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    answer.end(body ?? undefined);
  });
}

/** The head of a .glb alone: what it says about its nodes and clips, without its numbers. */
const heads = new Map();
function headOf(file) {
  const s = fs.statSync(file), key = `${s.size} ${s.mtimeMs}`, had = heads.get(file);
  if (had?.key === key) return had.json;
  let json = null;
  const f = fs.openSync(file, 'r');
  try { const first = Buffer.alloc(20); if (fs.readSync(f, first, 0, 20, 0) === 20 && first.toString('latin1', 0, 4) === 'glTF') { const all = Buffer.alloc(first.readUInt32LE(12)); fs.readSync(f, all, 0, all.length, 20); json = JSON.parse(all.toString()); } } catch { /* half written: it comes again when it is whole */ } finally { fs.closeSync(f); }
  heads.set(file, { key, json });
  return json;
}
/** The figure that a file of movements was made for: one with the same joints, and of those the one whose bones are most like its own. */
export function figureFor(json, figures) {
  const rest = (j) => { const { nodes, rest: r } = skeleton(j); return new Map(nodes.map((n, k) => [n.name, [r[k * 12 + 3], r[k * 12 + 7], r[k * 12 + 11]]])); }, its = rest(json);
  const far = figures.map((f) => { const own = rest(f.json); let n = 0, sum = 0; for (const [name, p] of its) { const q = own.get(name); if (q) { n += 1; sum += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } } return { file: f.file, size: f.size, n, far: n ? sum / n : Infinity }; }).filter((f) => f.n >= its.size * 0.6);
  return far.sort((a, b) => b.n - a.n || Math.round((a.far - b.far) * 1e4) || b.size - a.size)[0]?.file ?? null;
}
/** The figure of this game that movements without a skin of their own fit, as a file of this computer, or null. */
export function wornBy(game, json) {
  const figures = [...assetsOf(game)].filter(([f]) => /\.glb$/i.test(f)).flatMap(([file, at]) => { const head = headOf(at); return head?.skins?.length ? [{ file, json: head, size: fs.statSync(at).size }] : []; }), file = figureFor(json, figures);
  return file && assetsOf(game).get(file);
}
/** All there is to look at: { plays, marks, files: [{ file, clips, on, like }], figures }. `like`: the same figure with fewer corners lies under this one. */
export function listOf(game) {
  const files = [...assetsOf(game)].filter(([f]) => /\.glb$/i.test(f)).flatMap(([file, at]) => { const json = headOf(at); return json?.animations?.length ? [{ file, json, size: fs.statSync(at).size, clips: json.animations.map((a, i) => a.name ?? String(i)), skin: !!json.skins?.length }] : []; });
  const figures = files.filter((f) => f.skin), folder = path.join(game, 'plays');
  for (const f of files) {
    f.on = f.skin ? f.file : figureFor(f.json, figures);
    f.like = figures.find((g) => f.skin && g !== f && g.size > f.size && g.clips.length === f.clips.length && g.clips.every((c, i) => c === f.clips[i]) && g.json.nodes.length === f.json.nodes.length)?.file ?? null;
  }
  return {
    plays: fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => f.endsWith('.play')).map((f) => f.slice(0, -5)) : [],
    marks: marks(game).map((m) => ({ name: m.name, note: m.note ?? '' })),
    files: files.map(({ file, clips, on, like }) => ({ file, clips, on, like })), figures: figures.filter((f) => !f.like).map((f) => f.file),
  };
}

/** So many takes are kept for whoever goes back to one. */
const KEPT = 6;
/** Steps of a play at once. What comes after is another stretch. */
export const LONG = 1200;
const sumOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);

/** Serves the page and everything it asks for until somebody ends it. `take(what)`: { taken, models, title, notes, making, files } or { wrong }, for `what` as URLSearchParams.
 *  `extra`: files out of the game that were named, { file, at }. */
export async function workshop({ game, take, first, extra = [], port = 0 }) {
  const all = new Map();
  let line = Promise.resolve(), turn = 0;
  const entry = (id) => { let e = all.get(id); if (!e) { e = { id, v: 0, old: true, busy: null, wrong: null, now: null, before: null, key: null }; all.set(id, e); } e.used = ++turn; return e; };
  /** What it hangs on, in words that change when it does. */
  const keyOf = (what) => {
    const at = (f) => { const s = fs.statSync(f, { throwIfNoEntry: false }); return s ? `${f} ${s.size} ${s.mtimeMs}` : `${f} gone`; }, assets = game ? assetsOf(game) : new Map(), ours = (f) => assets.get(f) ?? extra.find((x) => x.file === f)?.at ?? f;
    if (what.has('clip')) return [what.get('clip').replace(/:[^:]*$/, ''), what.get('on')].filter(Boolean).map((f) => at(ours(f))).join('\n');
    const name = what.get('play') ?? what.get('mark');
    return [madeFrom(game).quick, ...['plays', '.orc/marks'].map((d) => at(path.join(game, d, `${name}.play`))), ...[...assets.values()].map(at)].join('\n');
  };
  const work = (e) => {
    if (e.busy) { e.again = true; return e.done; }
    e.busy = 'waits';
    e.done = line = line.then(async () => {
      const what = new URLSearchParams(e.id), began = performance.now();
      try {
        const key = keyOf(what);
        if (key === e.key && e.now) return;
        const r = await take(what, (says) => { e.busy = says; });
        e.key = key;
        if (r.wrong) { e.wrong = r.wrong; return; }
        // each model under a name that changes with it. Its bytes are kept, for a file may be written anew while somebody still looks at this one
        const names = new Map([...r.models].map(([f, at]) => { const bytes = Buffer.isBuffer(at) ? at : fs.readFileSync(at); return [f, { name: `${sumOf(bytes)}/${f}`, bytes }]; }));
        for (const { about, steps } of r.taken.all) { about.file = names.get(about.file)?.name ?? null; for (const s of steps) if (s) s.held = s.held.filter((h) => names.has(h.file)).map((h) => ({ ...h, file: names.get(h.file).name })); }
        if (e.now) e.before = e.now;
        e.now = { ...r, models: new Map([...names.values()].map((m) => [m.name, m.bytes])), ms: Math.round(performance.now() - began), at: new Date().toTimeString().slice(0, 8) };
        e.wrong = null;
        e.v += 1;
      } catch (x) { e.wrong = { what: x.message, fix: x.fix ?? '' }; if (x instanceof TypeError || x instanceof ReferenceError) tell(x.stack); } finally {
        e.busy = null;
        e.old = false;
        if (e.again) { e.again = false; e.old = true; }
        for (const gone of [...all.values()].sort((a, b) => b.used - a.used).slice(KEPT)) if (!gone.busy) all.delete(gone.id);
      }
    });
    return e.done;
  };
  const packs = new Map(), packOf = (e, both) => {
    const key = `${e.id} ${e.v} ${both}`;
    if (!packs.has(key)) {
      const { taken, title, making, notes } = e.now, before = both && e.before ? e.before.taken.all.map(({ about, steps }) => ({ about: { ...about, set: 1, label: 'before' }, steps })) : [];
      if (packs.size >= 4) packs.delete(packs.keys().next().value);
      packs.set(key, packed({ title, first: taken.first, notes, said: [...rowsOfKeys(taken), ...rowsOfLed(taken.all[0].steps), ...rowsOf(taken.words ?? [])], ...(making && { making }), v: e.v, ms: e.now.ms, at: e.now.at, hasBefore: !!e.before, there: taken.there ?? [], steps: taken.steps ?? 0 }, [...taken.all, ...before]));
    }
    return packs.get(key);
  };
  const server = await listen(serving(async (name, url) => {
    if (name.startsWith('model/')) { const f = name.slice(6); for (const e of all.values()) for (const t of [e.now, e.before]) if (t?.models.has(f)) return t.models.get(f); return null; }
    if (name === 'list.json') return JSON.stringify({ first, live: true, ...(game ? { game: path.basename(game), ...listOf(game) } : { game: '', plays: [], marks: [], files: [], figures: [] }), extra: extra.map((x) => ({ file: x.file, clips: x.clips })) });
    const both = url.searchParams.has('before'), id = new URLSearchParams([...url.searchParams].filter(([k]) => ['play', 'mark', 'clip', 'on', 'who', 'from'].includes(k))).toString(), what = new URLSearchParams(id);
    if (!what.has('play') && !what.has('mark') && !what.has('clip')) return null;
    const e = entry(id);
    if (name === 'now.json') { if (e.old && !e.busy) work(e); return JSON.stringify({ v: e.v, busy: e.busy, wrong: e.wrong }); }
    if (name === 'take.json') { if (e.old || e.busy) await work(e); return e.now ? JSON.stringify(packOf(e, both).about) : JSON.stringify({ wrong: e.wrong }); }
    if (name === 'take.bin') { if (!e.now) return null; const { floats } = packOf(e, both); return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength); }
    return null;
  }), port);
  // whatever is written in the game's folder may matter. What it comes to is asked when somebody looks: a take whose reasons are the same stays
  const eyes = [], changed = () => { for (const e of all.values()) { e.old = true; if (e.busy) e.again = true; } };
  let soon = null;
  const wakes = (f) => { if (!f || !/^(\.git|\.orc)([\\/]|$)/.test(f)) { clearTimeout(soon); soon = setTimeout(changed, 250); } };
  for (const folder of new Set([...(game ? [game] : []), ...extra.map((x) => path.dirname(x.at))])) { try { eyes.push(fs.watch(folder, { recursive: folder === game }, (_, f) => wakes(f))); } catch (e) { tell(`changes in ${folder} are not seen: ${e.message}`); } }
  for (const e of eyes) e.on('error', () => {});
  return { server, end: () => { for (const e of eyes) e.close(); clearTimeout(soon); server.close(); server.closeAllConnections(); } };
}
