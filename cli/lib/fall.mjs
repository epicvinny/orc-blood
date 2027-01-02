// Where a game fell. A module that is made to be quick has most of its functions melted into each other, and none knows its line. So when a play stops in the middle of a step, it is played
// once more with a build in which each function is by itself, up to that step, and a thread that watches this one reads the whole chain of functions there, with what each was called
// with. Then the functions of that chain get marks in a copy of their source, which say at which line each one was. That takes two builds, and only when something fell.
// A fall in a picture is found in the same way: nothing of the card is needed to write down what to draw.
import { Session } from 'node:inspector';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { Instance, runJob } from '../web/game.js';
import { Player } from '../web/play.js';
import { remove } from './move.mjs';
import { build, newGame, reader } from './project.mjs';
import { isDrawn } from './run.mjs';
import { calledWith, marked, sourcesOf, statements } from './sources.mjs';
import { codeOf } from './wasm-code.mjs';

/** So many functions of a chain are told. */
const LONG = 12;
/** What a game can fall in beside a step, asked once more. */
const ASKS = { orc_draw: (g, { picture }) => g.draw(...picture), orc_words: (g) => g.words(), orc_camera: (g) => g.camera(), orc_numbers: (g) => g.numbersText(), orc_problem: (g) => g.problem() };
/** Plays so many whole steps and reads the chain of functions when it falls in the next call: { chain: [{ symbol, at, values }], message, before }, or null when it doesn't fall there. */
async function chainOf(game, module, play, fell) {
  const { inside, steps: whole, sampled = false } = fell, asks = ASKS[inside], files = reader(game);
  if (!asks && inside !== 'orc_step') return null;
  const g = newGame(module, play), p = new Player(g, play), code = codeOf(module.orcBytes);
  g.drops = true;
  // A picture may need what was unpacked. The quick build does that: a job knows nothing of the game, and here it would take ten times as long.
  let helper = null, before = null;
  const crew = inside === 'orc_draw' ? { wide: 1, ahead() {}, run: async (job) => runJob(helper ??= new Instance(module.orcQuick), job) } : null, bring = () => g.settle((f) => files.read(f), crew);
  if (!crew) g.job = () => null;
  const watched = async (act) => {
    try { before = inside === 'orc_numbers' ? null : g.told(); } catch { /* it says nothing more */ }
    let chain = null;
    const watcher = new Worker(new URL(import.meta.url), { workerData: { watches: true } });
    try {
      await new Promise((done, fail) => { watcher.on('error', fail); watcher.on('message', (m) => { if (m.chain) chain = m.chain; else done(); }); });
      const over = new Promise((done) => { watcher.once('message', () => done()); setTimeout(done, 5000).unref(); });
      try { act(); return null; } catch (e) {
        if (e.name !== 'GameError') throw e;
        await over;
        const memory = g.i.e.memory.buffer, textAt = (at, long) => { if (long > 60 || at + long > memory.byteLength || long < 0) return null; const t = Buffer.from(memory, at, long).toString('utf8'); return /[\x00-\x08\ufffd]/.test(t) ? null : t; };
        return { message: e.message, before, code, textAt, chain: (chain ?? []).map((f) => ({ symbol: f.name.replace(/^\$/, ''), at: f.at, values: f.values })) };
      }
    } finally { await watcher.terminate(); }
  };
  for (;;) {
    await bring();
    if (asks && g.steps === whole) return watched(() => asks(g, fell));
    const input = p.input();
    if (!input) return null;
    if (g.steps === whole) return watched(() => g.step(input));
    g.step(input);
    if (!asks || !sampled) continue;
    // a play is drawn now and then, and that right after the step
    if (g.steps === whole) { const r = await watched(() => asks(g, fell)); if (r) return r; } else if (crew && isDrawn(g.steps)) g.draw(...fell.picture);
  }
}

/** { where, code, chain: [{ name, where, code, with }], before } for a play that `fell`: { inside, steps, picture, sampled }, which is what Game.fell says and whether it was drawn on the way. Null when
 *  that can't be found out. `hears`: what is going on, for somebody who waits. */
export async function whereItFell(game, play, fell, { hears = () => {} } = {}) {
  hears('looking for the line where it fell');
  const plain = await build(game, { plain: true });
  if (!plain.module) return null;
  const orcQuick = fell.inside === 'orc_draw' ? (await build(game, { quick: true })).module : null, first = await chainOf(game, Object.assign(plain.module, { orcBytes: plain.bytes, orcQuick }), play, fell);
  if (!first) return null;
  const sources = sourcesOf(game), inner = first.chain.filter((f) => /^blood\$/.test(f.symbol)).slice(0, LONG).map((f) => ({ ...f, source: sources.find(f.symbol) }));
  const lines = await linesOf(game, play, fell, inner, sources, orcQuick).catch(() => null), chain = [];
  for (const [k, f] of inner.entries()) {
    const body = first.code.body(f.symbol), s = f.source, name = s?.name ?? f.symbol.replace(/^blood\$(?:\w+?_(?=\w+\.))?/, '').replace(/(_[0-9a-f]{20,})?\$[0-9a-f]+$/, '');
    // the way in from the page says nothing
    if (/(^|\.)c_\w+$/.test(name) && k === inner.length - 1) continue;
    const at = lines?.get(f.symbol) ?? (s && s.from === s.to ? s.from + 1 : null), line = s && (at ?? s.from + 1);
    chain.push({ name, ...(s && { where: `${s.file}:${line}`, sure: at !== null, code: s.lines[line - 1].trim() }), with: body && s && !s.trait ? calledWith(s.head, body.takes, f.values, first.textAt) : '' });
  }
  const at = chain.find((f) => f.where);
  return at ? { where: at.where, sure: at.sure, code: at.code, chain, before: first.before } : null;
}

/** The first fall among what went wrong in these plays gets its place in the source: `problems` of each play are changed, and the lines that tell the chain come back. */
export async function tellsWhere(game, plays, results, { hears = () => {} } = {}) {
  for (const [i, r] of results.entries()) for (const p of r?.problems ?? []) {
    if (p.fell === undefined) continue;
    let f = null;
    try { f = await whereItFell(game, plays[i], p.fell, { hears }); } catch (e) { hears(`where it fell can't be found out: ${e.message}`); }
    if (!f) return [];
    Object.assign(p, { play: p.where, where: f.where, what: `${p.fell.inside === 'orc_draw' ? 'while drawing, ' : ''}${p.what.replace(/^the game stopped inside \w+: /, '')}, in ${f.chain.find((c) => c.where === f.where).name}: ${f.code}`, fix: 'Mend that line, or what the functions before it hand over. Then play it again.', chain: f.chain.map((c) => ({ ...c })), before: f.before });
    return [`where ${plays[i].name} fell${p.fell.inside === 'orc_draw' ? ' while it was drawn' : ''}, after ${p.fell.steps} steps:`, ...f.chain.map((c, k) => `  ${k ? 'called from ' : ''}${c.name}${c.with ? ` (${c.with})` : ''}${c.where ? `  ${c.where}${c.sure ? '' : ', where it begins'}` : ''}${c.code && c.sure ? `\n      ${c.code.slice(0, 150)}` : ''}`), ...(f.before ? [`  ${p.fell.inside === 'orc_step' ? 'a step earlier the game said' : 'the game said then'}: ${Object.entries(f.before).filter(([k]) => !k.startsWith('sound.')).slice(0, 14).map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 1000) / 1000 : v}`).join(', ')}`] : [])];
  }
  return [];
}

/** The lines at which the functions of the chain were: a copy of the sources gets marks, and the last one before the place of each function says it. */
async function linesOf(game, play, fell, chain, sources, orcQuick) {
  const wanted = new Map();
  for (const { source: s } of chain) if (s && s.to > s.from) { const at = wanted.get(s.file) ?? new Set(); for (const i of statements(s.lines, s.open, s.from, s.to)) at.add(i); wanted.set(s.file, at); }
  if (!wanted.size) return null;
  const copy = path.join(game, '.orc/fell'), names = new Map([...wanted.keys()].map((f, k) => [f, `orc_line_${k}`]));
  remove(copy);
  try {
    for (const e of fs.readdirSync(game)) if (!/^(\.|assets$|publish|node_modules$|plays$|talk$|models$|art$)/.test(e)) fs.cpSync(path.join(game, e), path.join(copy, e), { recursive: true });
    let made = null;
    for (let round = 0; round < 5 && !made?.module; round++) {
      for (const [file, at] of wanted) fs.writeFileSync(path.join(copy, file), marked(sources.files.find((f) => f.file === file).text, [...at], names.get(file)));
      made = await build(copy, { plain: true });
      if (made.module) break;
      // a mark that stands where none can stand goes
      let gone = 0;
      for (const p of made.problems) { const [, file, line] = /^(.+?):(\d+)/.exec(p.where ?? '') ?? [], at = wanted.get(file); if (at?.delete(Number(line) - 1)) gone += 1; }
      if (!gone) return null;
    }
    if (!made?.module) return null;
    const again = await chainOf(game, Object.assign(made.module, { orcBytes: made.bytes, orcQuick }), play, fell);
    if (!again) return null;
    const out = new Map();
    for (const f of again.chain) { const body = again.code.body(f.symbol); if (!body) continue; const last = again.code.calls(body, (n) => /\.orc_line_\d+\$/.test(n)).filter((c) => c.at < f.at).at(-1); if (last) out.set(f.symbol, last.number); }
    // what a function is called in the module hangs on its name and its types, and both stayed
    return out;
  } finally { remove(copy); }
}

if (!isMainThread && workerData?.watches) {
  const s = new Session(), ask = (what, how) => new Promise((done, fail) => { s.post(what, how, (e, r) => (e ? fail(e) : done(r))); });
  s.connectToMainThread();
  const stays = setInterval(() => {}, 1000);
  s.on('Debugger.paused', async ({ params }) => {
    const chain = [];
    try {
      for (const f of params.callFrames) {
        if (!/^\$/.test(f.functionName) && !/wasm/.test(f.url)) continue;
        const local = f.scopeChain.find((c) => c.type === 'local'), values = [];
        if (local && chain.length < 24) for (const v of (await ask('Runtime.getProperties', { objectId: local.object.objectId, ownProperties: true })).result.slice(0, 16)) {
          let x = v.value?.unserializableValue?.replace(/n$/, '') ?? v.value?.value;
          if (v.value?.objectId) { const own = (await ask('Runtime.getProperties', { objectId: v.value.objectId, ownProperties: true })).result.find((p) => p.name === 'value'); x = own?.value?.unserializableValue?.replace(/n$/, '') ?? own?.value?.value; }
          values.push(typeof x === 'string' && /^-?\d+$/.test(x) ? BigInt(x) : x);
        }
        chain.push({ name: f.functionName, at: f.location.columnNumber, values });
      }
    } catch { /* then the chain is as long as it came */ }
    parentPort.postMessage({ chain });
    s.post('Debugger.resume');
    s.post('Debugger.disable');
    s.disconnect();
    clearInterval(stays);
  });
  await ask('Debugger.enable');
  await ask('Debugger.setPauseOnExceptions', { state: 'all' });
  parentPort.postMessage({ ready: true });
}
