// Plays a play in Node, in a thread of its own, so that a step that never ends can be stopped. Everything is played twice
// side by side, and the second one is also drawn now and then: so a game that isn't the same every time is found here.
import { once } from 'node:events';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Instance, STEPS, readAbout, readNumbers, soundWhere } from '../web/game.js';
import { Player } from '../web/play.js';
import { Tracks } from './tracks.mjs';
import { asMarked } from '../web/diary.js';
import { readWords } from '../web/words.js';
import { asProblem, isGameError, newGame, reader } from './project.mjs';
import { fits } from './room.mjs';
import { written, proveSave } from './prove-save.mjs';
import { stopped } from './say.mjs';
import { heaviestModels, weighModels } from './weight.mjs';

const clock = (n) => `${(n / STEPS).toFixed(n % STEPS ? 2 : 0)}s`;
/** The second game is drawn in each step of the first second, then in every so many, and at the end. */
const LOOKS = 7;
/** Whether that game is drawn after so many steps. */
export const isDrawn = (steps) => steps > 0 && (steps <= STEPS || (steps - 1) % LOOKS === 0);

/** Formats extra live-WASM and header-estimated model details for memory errors in `orc play`. */
export function formatPlayMemory(e, { game = null, loadedFiles = [], level = 1, wasmBytes = undefined } = {}) {
  if (!e?.memory) return '';
  let extra = '';
  const liveWasm = e.wasmBytes ?? wasmBytes ?? 0;
  if (liveWasm > 0 && !/\b\d+\s*MB wasm\b/.test(e.message ?? '')) extra += ` (${Math.round(liveWasm / 1e6)} MB wasm)`;
  const levelName = ['low', 'medium', 'high', 'cinema'][level] ?? 'medium';
  if (e.file) {
    const [est] = game && e.file.toLowerCase().endsWith('.glb') ? heaviestModels(weighModels(game, [e.file]), levelName, 1) : [];
    extra += `; while delivering assets/${e.file}${est ? ` (estimated ${(est.bytes / 1e6).toFixed(1)} MB on ${levelName})` : ''}`;
  }
  if (game && loadedFiles.length) {
    const [top] = heaviestModels(weighModels(game, loadedFiles), levelName, 1);
    if (top) extra += `; heaviest loaded model: ${top.path} (estimated ${(top.bytes / 1e6).toFixed(1)} MB on ${levelName})`;
  }
  return extra;
}

/** The games that the plays of one thread begin with. Making the world and unpacking its files is nearly all the work of a short play. So what two plays share is made once: the world for
 *  its seed and level, and from it each scene with its files. The games that are played are twins of that. `pictures` false: nothing is unpacked that only a picture needs. */
export function beginnings(module, { pictures = true } = {}) {
  let world = null, scene = null;
  /** `order`: also which of its files the first picture can do without. */
  return async (play, load, { order = false } = {}) => {
    const how = `${play.seed} ${play.level}`, its = JSON.stringify([how, play.scene, play.voice, order]);
    if (scene?.its !== its) {
      scene = null;
      if (world?.how !== how) { world = null; const game = newGame(module, { ...play, scene: null }); if (!pictures) game.job = () => null; world = { how, game, began: game.memory() }; }
      const game = world.game.twin();
      game.enter(play.scene);
      game.speaks(play.voice ?? 'pretend');
      game.drops = true;
      // what the first picture can do without is asked before its files are here
      const spares = order ? game.spare() : [];
      await game.settle(load);
      scene = { its, spares, began: world.began, twin: () => game.twin() };
    }
    return scene;
  };
}

/** Plays it here and now. { verdict, problems, judged, steps, numbers, watched, inputs, seconds } */
async function playHere(game, module, play, beat, { name, watch = [], every = STEPS, auto = 0, order = false, saves = false, bones, posesOnly = false, apart = false } = {}, begin = beginnings(module)) {
  /** Reads a file, and says before that it is being loaded: loading has a limit of its own. */
  const load = (file) => { Atomics.store(beat, 1, 1); parentPort.postMessage({ file }); return files.read(file); };
  const problems = [], watched = [], inputs = [], files = reader(game), at = (line) => (line ? `${name}:${line}` : name);
  const done = (verdict, more) => {
    problems.push(...files.problems());
    if (!problems.length && verdict === 'void') return { steps: one?.steps ?? 0, watched, inputs, verdict, ...more, problems: [{ where: name, what: 'this play has no expect or until line, so it can\'t pass or fail', fix: 'Say in it what has to be true, for example: expect state = won. If it is only for looking, use it with orc see.' }] };
    return { steps: one?.steps ?? 0, watched, inputs, problems, files: [...new Set([...one?.files ?? [], ...two?.files ?? []])], verdict: problems.length ? 'fail' : verdict, ...more };
  };
  const where = () => at(player.play.orders[Math.min(player.order, player.play.orders.length - 1)]?.line);
  /** Whether both games still say the same. The second one was drawn, so this finds a picture that changes the game. */
  const same = (text) => {
    const other = two.numbersText();
    if (text !== other) {
      const [a, b] = [readNumbers(text), Object.fromEntries(readNumbers(other))], [key, value] = a.find(([k, v]) => b[k] !== v) ?? ['numbers', '?'];
      problems.push({ where: where(), what: `the game isn't the same every time: after ${one.steps} steps ${key} is ${value} in one run and ${b[key]} in the other`, fix: 'The second run is also drawn. So look whether orc_draw, orc_took or orc_calm changes the game; if not, look for something that isn\'t made from the seed.' });
      return false;
    }
    const heard = two.hearAgain();      // after its picture, which may not touch it
    if (one.heard !== heard) {
      problems.push({ where: where(), what: `the game doesn't ask for the same sounds every time: after ${one.steps} steps ${JSON.stringify(one.heard.trim())} in one run and ${JSON.stringify(heard.trim())} in the other`, fix: 'The second run is also drawn. Look for something in `step` that isn\'t made from the seed and the input.' });
      return false;
    }
    for (const why of [one.problem(), two.problem()]) if (why) { problems.push({ where: where(), what: `the game says after ${one.steps} steps: ${why}`, fix: 'That sentence comes from the game (orc_problem). Mend what it names.' }); return false; }
    return true;
  };
  let one = null, two = null, player = null, input = null;
  try {
    const tracks = bones && new Tracks(), begun = await begin(play, load, { order });
    one = begun.twin();
    if (posesOnly) {
      one.drops = true;
      player = new Player(one, play);
      for (;;) {
        Atomics.store(beat, 0, one.steps + 1);
        await one.settle(load);
        Atomics.store(beat, 1, 0);
        input = player.input();
        if (!input) break;
        one.step(input);
        await tracks.step(one, load);
        const why = one.problem();
        if (why) throw stopped(why, 'Look at this step with orc see.');
      }
      return done('pass', { judged: player.judged, poses: tracks.result(bones, load) });
    }
    // In a full check one play begins twice the whole way, and its second game gives each job to a new instance: a job must not count on what another one left behind.
    two = apart ? newGame(module, play) : begun.twin();
    two.forgets = true;
    one.drops = two.drops = true;      // nobody looks at their pictures
    player = new Player(one, play);
    if (play.mark) asMarked(two, play.mark);
    // Only kept plays in a full check sample their pictures for the order of later files.
    const waiting = new Set(order ? begun.spares : []), needed = [];
    const sample = () => {
      if (!waiting.size) return;
      const spare = new Set(two.spare());
      for (const f of waiting) if (!spare.has(f)) { needed.push([f, two.steps]); waiting.delete(f); }
    };
    const { began } = begun;
    const checking = saves && two.about.saves && !play.scene;
    let look;
    if (auto && !one.auto()) throw stopped('this game has no player of its own', 'Export orc_auto (cli/CONTRACT.md), or write a play.');
    let text = '', numbers = {};
    for (let n = 0; ; n++) {
      Atomics.store(beat, 0, n + 1);
      await one.settle(load);
      await two.settle(load);
      Atomics.store(beat, 1, 0);
      // The very first picture is shown before the first step.
      if (!n) readWords(two.words());
      if (checking && n && n % STEPS === 0) written(two);
      text = one.numbersText();
      if (!same(text)) break;
      numbers = Object.fromEntries(readNumbers(text));
      const told = watch.length || !n ? one.told() : numbers;      // and once in any case: a name may be taken
      if (watch.length && n % every === 0) {
        const none = watch.find((k) => !(k in told));
        if (none) throw stopped(`the game has no number called ${none}`, `It has: ${Object.keys(told).join(', ')}.`);
        watched.push({ step: one.steps, ...Object.fromEntries(watch.map((k) => [k, told[k]])) });
      }
      if (auto && (n >= auto || ['won', 'lost'].includes(numbers.state))) break;
      input = auto ? one.auto() : player.input();
      if (auto) {
        const other = two.auto();
        if (JSON.stringify(other) !== JSON.stringify(input)) { problems.push({ where: name, what: `it isn't the same every time: after ${one.steps} steps it wants something else in a second run`, fix: 'orc_auto may use only what the game knows and the seed, and must not change the game.' }); break; }
      }
      for (const said of player.tells.splice(0)) { if (typeof said === 'string') two.says(said); else two.wire(said); }
      if (!input) break;
      inputs.push(input);
      one.step(input);
      two.step(input);
      if (tracks) await tracks.step(two, load);
      // Each step fills its picture, painted or not: orc_words does that without painting. So a name that isn't there is
      // told by orc_problem, however short the thing was there that asked for it, and a line that can't be read is found.
      if (isDrawn(two.steps)) { two.draw(640, 360, 1); sample(); }
      readWords(two.words());
      // Now a slow computer and now a quick one: the picture may follow that, the game may not.
      if (one.i.has('orc_took')) { const ms = n % 240 < 120 ? 60 : 4; two.took(ms, ms); }
      if (one.i.has('orc_calm')) two.calm(n % 240 < 120);
    }
    // Once more at the very end, where the last step's picture would show.
    // It may want a file that nothing asked for before.
    if (!problems.length) { two.draw(640, 360, 1); sample(); same(one.numbersText()); await two.settle(load); }
    for (const [name, { step, why }] of one.unheard) problems.push({ where: soundWhere(name, why), ...({
      __proto__: null,
      number: name.startsWith('muffle.') ? { what: `the cutoff in step ${step} is invalid`, fix: 'Give s.muffle a finite cutoff from 200 to 20000 Hz.' }
        : { what: `it was asked for in step ${step} with a loudness, pitch, place, reach or another number that is infinite or no number`, fix: 'Something was divided by 0 there. The page leaves such a sound out.' },
      extra: { what: `step ${step} asks it for something that is not for it`, fix: '`late` and `long` are for s.play and s.note, `who` is for s.play and s.hold.' },
      note: { what: `it is a loop, and step ${step} plays it as a note`, fix: 'Notes sound once. Use s.hold, or make the sound with kit.once(..).' },
      play: { what: `it is a loop, and step ${step} plays it once`, fix: 'Use s.hold in every step in which it is to be heard.' },
      hold: { what: `it sounds once, and step ${step} holds it`, fix: 'Use s.play in the step in which it begins.' },
      none: { what: `it was asked for in step ${step}, and the game has none of that number`, fix: 'The first .sound(..) in `about` is .Own(0), the next .Own(1).' },
      many: { what: `with it, step ${step} asks for more than 64 sounds, and the rest is left out`, fix: 'Look for a sound inside a loop, or one that has no condition.' },
      unknown: { what: `it was asked for in step ${step}, and orc_sounds doesn't name it`, fix: 'Give it the name that stands there, or add it.' },
      channel: { what: `it names a channel in step ${step} that doesn't exist`, fix: 'Channels are sfx, music, dialogue and ambient.' },
      form: { what: `it wrote in step ${step}: ${JSON.stringify(name)}`, fix: 'A line is `play NAME LOUD PITCH`, `note` or `hold` (with X Y Z REACH for a place, and then pairs such as below=800), `mix CHANNEL LOUD`, `muffle CHANNEL HZ` or `hush WHO`. See "Sound" in CONTRACT.md.' },
    }[why] ?? { what: `the game says that something is wrong with it in step ${step}: ${why}`, fix: 'Look for that word in the code that writes orc_heard.' }) });
    if (checking && !problems.length) {
      const text = written(two);
      if (same(one.numbersText())) look = await proveSave(text, () => begun.twin(), load);
    }
    const judged = player.judged;
    for (const j of judged) if (!j.ok) problems.push({ where: at(j.line), what: `${j.said}: it is ${j.got} after ${j.step} steps (${clock(j.step)})`, fix: j.said.startsWith('until') ? 'Watch the numbers on the way with --watch, or look with: orc see. What comes after this line was not played.' : 'Either the game is wrong or the play expects the wrong thing. Look with: orc see' });
    return done(judged.length || auto ? 'pass' : 'void', { ...(tracks && { poses: tracks.result(bones, load) }), ...(order && { needed }), judged, look, sees: player.sees, talks: [...one.talks?.asked ?? []], numbers, memory: { began, ended: one.memory() } });
  } catch (e) {
    if (!isGameError(e)) throw e;
    const line = e.line ?? player?.play.orders[player.order]?.line, held = input && one ? one.about.actions.filter((_, k) => input.held & (1 << k)).map((a) => a.name).join('+') : '';
    const extra = formatPlayMemory(e, {
      game,
      loadedFiles: [...new Set([...one?.loadedFiles ?? [], ...two?.loadedFiles ?? []])],
      level: play?.level ?? 1,
      wasmBytes: (!one?.i.dead ? one?.memory() : 0) || (!two?.i.dead ? two?.memory() : 0) || 0,
    });
    problems.push(asProblem({ message: `${e.message}${e.kind === 'trap' ? ` (step ${one?.steps ?? 0}${held ? `, with ${held} held` : ''})` : ''}${extra}`, fix: e.fix }, at(line)));
    // where that is in the source is looked for by fall.mjs, for whoever wants to wait for it
    const fell = one?.fell(e) ?? two?.fell(e);
    if (fell) problems.at(-1).fell = { ...fell, sampled: true };
    return done('fail', { judged: player?.judged ?? [], sees: player?.sees ?? [], numbers: null });
  }
}

/** Seconds of the processor that one step may take. A good one takes less than a hundredth. By the clock it may be much longer: other programs want the processor, too. */
const PATIENCE = 15;
/** The same for loading: reading and unpacking all files that the game asks for at once, for both games. */
const LOADING = 60;
/** So many seconds by the clock for one of the processor, before a thread counts as stuck that gets none. */
const WAITS = 20;

/** Ends a thread in which nothing goes on. `now()` says where it is, and `limit()` how many seconds of the processor it may take there. Gives a function that ends the watching. */
function watching(worker, { now, limit, stuck }) {
  let last = now(), used = 0, since = Date.now(), from = 0, ends = false;
  const look = async () => {
    // Node 22 doesn't say what a thread used. There the clock has to do.
    const u = await worker.cpuUsage?.().catch(() => null);
    if (ends) return;
    used = u ? (u.user + u.system) / 1e6 : (Date.now() - since) / 1000;
    const at = now();
    if (at !== last) { last = at; from = used; since = Date.now(); if (!u) from = 0; return; }
    const clock = (Date.now() - since) / 1000;
    if (used - from >= limit() || clock >= limit() * WAITS) { ends = true; stuck(); }
  };
  const timer = setInterval(look, 1000);
  return () => { ends = true; clearInterval(timer); };
}

/** Even orc_about can loop. Give it as long as a step, without starting the game. */
export async function runAbout(module) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { about: module } });
  let over;
  const late = new Promise((done) => { over = watching(worker, { now: () => '', limit: () => PATIENCE, stuck: () => done([{ problem: { where: 'orc_about', what: `orc_about did not end within ${PATIENCE} seconds`, fix: 'Look for a loop that never ends in about().' } }]) }); });
  try { return (await Promise.race([once(worker, 'message'), late]))[0]; } finally { over(); await worker.terminate(); }
}

/** So many plays at once, if that many fit into the memory: each has two games there, and the world that they begin with. */
const WIDE = 4;
/** Plays all of them side by side and gives their results in order: [{ verdict, problems, judged, steps, numbers, watched, inputs, memory }]. Those with the same world go one after the
 *  other in one thread. `apart`: the first one begins twice. */
export async function runPlays(game, module, plays, { wide = WIDE, ...options } = {}) {
  wide = fits(game, wide);
  const out = [], most = Math.max(1, Math.ceil(plays.length / wide)), groups = [];
  const all = plays.map((play, i) => ({ i, play, how: `${play.seed} ${play.level}`, options: { name: play.name, ...options, ...(i && { apart: false }) } })).sort((a, b) => a.how.localeCompare(b.how) || `${a.play.scene}`.localeCompare(`${b.play.scene}`) || a.i - b.i);
  for (const job of all) { const last = groups.at(-1); if (last?.[0].how === job.how && last.length < most) last.push(job); else groups.push([job]); }
  const next = groups.sort((a, b) => b.length - a.length).values();
  await Promise.all(Array.from({ length: wide }, async () => { for (const jobs of next) await inThread(game, module, jobs, (i, r) => { out[i] = r; }); }));
  return out;
}
/** One play in a thread. */
export const runPlay = async (game, module, play, options) => (await runPlays(game, module, [play], options))[0];

/** Some plays with the same world, one after the other. One that hangs ends its thread, and the rest goes on in another. */
async function inThread(game, module, jobs, done) {
  for (let from = 0; from < jobs.length;) from = await new Promise((next, fail) => {
    // Which play it is, which step, and whether files are being loaded for it.
    const beat = new Int32Array(new SharedArrayBuffer(12)), worker = new Worker(new URL(import.meta.url), { workerData: { game, module, jobs: jobs.slice(from), beat }, stdout: false });
    const its = () => jobs[from + Atomics.load(beat, 2)], loads = () => Atomics.load(beat, 1) === 1;
    let at = '', asked = new Set(), play = from;
    const limits = () => { const { patience = PATIENCE, loading = LOADING } = its().options; return loads() ? loading : patience; };
    const end = watching(worker, { now: () => beat.join(), limit: limits, stuck: () => {
      const step = Atomics.load(beat, 0), { i, options } = its(), long = limits(), problem = loads()
        ? { what: `the game's files were not loaded within ${long} seconds: it was at assets/${at}, and had asked for ${asked.size} so far`, fix: 'Other programs are not the reason, for only its own time on the processor counts. Make the largest files smaller, or split them.' }
        : { what: `step ${step} did not end within ${long} seconds`, fix: 'Look for a loop that never ends in what the game does then.' };
      done(i, { verdict: 'fail', steps: Math.max(0, step - 1), judged: [], watched: [], inputs: [], numbers: null, problems: [{ where: options.name, ...problem }] });
      next(from + Atomics.load(beat, 2) + 1);
      worker.terminate();
    } });
    worker.on('message', ({ file, i, result, stop }) => {
      if (file) { at = file; asked.add(file); } else if (stop) { end(); worker.terminate(); fail(stopped(stop.what, stop.fix)); } else { asked = new Set(); done(i, result); play += 1; }
    });
    worker.on('error', (e) => { end(); fail(e); });
    worker.on('exit', () => { end(); if (play === from) fail(Error('a play ended without a word')); next(play); });
  });
}

if (!isMainThread && workerData?.about instanceof WebAssembly.Module) {
  try { parentPort.postMessage({ about: readAbout(new Instance(workerData.about)) }); } catch (e) {
    if (!isGameError(e)) throw e;
    parentPort.postMessage({ problem: asProblem(e, 'orc_about') });
  }
} else if (!isMainThread && workerData?.beat) {
  const { game, module, jobs, beat } = workerData, begin = beginnings(module);
  for (const [n, { i, play, options }] of jobs.entries()) {
    Atomics.store(beat, 0, 0);
    Atomics.store(beat, 1, 0);
    Atomics.store(beat, 2, n);
    try { parentPort.postMessage({ i, result: await playHere(game, module, play, beat, options, begin) }); } catch (e) {
      if (e.name !== 'Stopped') throw e;
      parentPort.postMessage({ stop: { what: e.message, fix: e.fix } });
      break;
    }
  }
}
