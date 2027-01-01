// orc speed: how many pictures a second the real graphics card of this computer draws, and how much of the processor the game uses.
// A number counts only when nothing else kept the card busy just before and just after: other programs' work looks like the game's.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { STEPS } from '../web/game.js';
import { WALK_INTERVAL } from '../web/walk.js';
import { LEVELS, longest, steps as readSteps } from '../web/play.js';
import { against } from './against.mjs';
import { company, inWords as othersInWords, pagesOf } from './company.mjs';
import { garbageIn, hitches, inWords as hitchesInWords } from './hitches.mjs';
import { inLine } from './line.mjs';
import { badLines, loadPlay } from './play.mjs';
import { measurePrices } from './prices.mjs';
import { build, findGame, onPage } from './project.mjs';
import { options, stopped, tell } from './say.mjs';
import { Stage } from './stage.mjs';
import { start } from './start.mjs';

export const help = `orc speed [PLAY] --against VERSION [--scene NAME]... [--at TIME] [--level low|medium|high|cinema] [--size 1920x1080] [--json]
orc speed [PLAY] --passes [the same]
orc speed [PLAY] [--at TIME]... [--level low|medium|high|cinema] [--scene NAME] [--size 1920x1080] [--least 60] [--prices [--whole]] [--json]
orc speed PLAY --walk [--at TIME] [--level low|medium|high|cinema] [--size 1920x1080] [--json]
orc speed --start [--scene NAME] [--level low|medium|high|cinema] [--size 1920x1080] [--json]
  --against VERSION  is it slower than before? A commit, or a folder with a game, beside the game as it lies here. Both stand still at the same moment
                 and are drawn in turns, A B B A, and the card's own clock times each pass. A difference comes with the span in which it surely
                 lies and with the passes that made it, and where it can't be told it says so. It also names the programs that used the card and
                 the processor meanwhile, which count against both alike. --scene may be given several times.
  --passes       the same for this game alone: where the time of a picture goes, pass by pass
  --size takes 64 to 5120 pixels across and 64 to 4096 down, at most as many pixels as 4096 by 4096.
  How fast the game is on this computer, with its real graphics card and without a window: pictures a second as fast as it
  can, milliseconds of the game's own work on each, and how much of the processor it takes at 60 pictures a second.
  With a play it is measured at those moments of it, or at a quarter, a half and three quarters: orc speed win --at 5s --at 40s
  Each moment is measured until three times count, and the middle one is told. A browser that somebody plays in never shows more than its
  screen can; what is over 60 here is what is left for a slower computer, or for more in the picture.
  --scene NAME   begin in one of the game's named scenes; only without a play, which says its own
  --least 60     fails when a moment has fewer pictures a second. Without it nothing is too slow
  --start        open the live page with stats twice, first in a new browser, then again in that tab.
                 Shows the first picture and the first second with no gap above 25 ms in four seconds.
                 --json gives overlapping file, wasm and graphics calls in ms from navigation and sizes in bytes.
                 Synchronous pipeline times measure submission. Async ready times include the driver's queue.
  --prices       measures GPU cost of each marked shader part and top drawn items on one frozen steady picture (default: 1s, or play midpoint)
  --whole        with --prices, time only the whole picture, then sample step and draw (1s, or up to 4s with GPU times for a play)
  --walk         play once in real time from --at (default: start) to the end or one minute, whichever comes first.
                 Spaces starts by a ${WALK_INTERVAL} ms timer for the 120 Hz test. For maximum throughput leave out --walk.
                 Tells how many picture intervals fall under 8.3 and 12 ms, the slowest hundredth, thousandth and worst,
                 and why the late ones were late: loading, making pipelines, uploading, garbage, the card or other programs.
                 Needs timestamp-query. --json pairs each interval with its card time. No window: screen misses are estimates.
  Uses this computer's real graphics card fully: ask the person first, and never run it on a stranger's game.
  Close other games, films and builds first. Where orc can ask (on a Mac) it waits until the card is idle, and what was
  measured beside other work doesn't count: it is tried again, nine times at most.`;

const IDLE = 40, TIMES = 3, MOST = 9, LONG = 1.2;
const at = (list, share) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * share))] : 0; };
const short = (x) => Math.round(x * 10) / 10;
/** What one window of measuring says. */
export const summary = ({ pictures, seconds, between, own }) => ({ perSecond: short(pictures / seconds), slowest: short(at(between, 0.99)), own: Math.round(at(own, 0.5) * 100) / 100 });
/** The middle one of several, by pictures a second. */
export const middle = (all) => [...all].sort((a, b) => a.perSecond - b.perSecond)[Math.floor((all.length - 1) / 2)];

// Undo subtraction noise below one microsecond: 8.3 isn't under 8.3.
const ms = (x) => Math.round(x * 1000) / 1000;
function distribution(frames, field) {
  const sorted = frames.map((f) => ms(f[field])).sort((a, b) => a - b);
  const under8_3 = sorted.filter((x) => x < 8.3).length;
  return {
    under8_3, shareUnder8_3: under8_3 / sorted.length, under12: sorted.filter((x) => x < 12).length,
    over20: sorted.filter((x) => x > 20).length, p99: sorted[Math.floor(sorted.length * 0.99)],
    p999: sorted[Math.floor(sorted.length * 0.999)], max: sorted.at(-1),
  };
}

/** Browser clock intervals in ms.
 * A screen samples the latest finished picture at each refresh, even after a fast burst.
 * Use one phase for the whole walk, not a fresh deadline for each picture. */
export function pacing(frames) {
  const { max, ...intervals } = distribution(frames, 'between');
  let worst = frames[0], elapsed = 0, tick = 0, missed120 = 0;
  for (const frame of frames) {
    if (ms(frame.between) > ms(worst.between)) worst = frame;
    elapsed += frame.cardBetween;
    const next = Math.floor(elapsed * 120 / 1000);
    missed120 += Math.max(0, next - tick - 1);
    tick = next;
  }
  return {
    pictures: frames.length, ...intervals, missed120,
    worst: { ms: max, step: worst.step, at: ms(worst.step / STEPS), elapsed: ms(worst.at / 1000) },
  };
}

/** Per cent of the card that is in use now, or null where nobody tells. */
function busy() {
  if (process.platform !== 'darwin') return null;
  try {
    const all = [...execFileSync('ioreg', ['-r', '-d', '1', '-c', 'IOAccelerator'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).matchAll(/"Device Utilization %"=(\d+)/g)].map((m) => Number(m[1]));
    return all.length ? Math.max(...all) : null;
  } catch { return null; }
}
/** Waits until the card has nothing to do, some seconds at most. Gives what it had at last. */
async function idle(tries) {
  let b = busy();
  for (let i = 0; i < tries && b !== null && b >= IDLE; i++) { await wait(600); b = busy(); }
  return b;
}

export async function speed(argv) {
  const { named, plain } = options(argv, { at: 'many', level: true, size: true, least: true, seed: true, scene: 'many', prices: false, whole: false, walk: false, start: false, against: true, passes: false }), pairs = named.passes || named.against !== undefined;
  if (named.passes && named.against !== undefined) throw stopped('--passes is for one version alone, and --against has the passes of both', 'Take one of them.');
  if (pairs && (named.prices || named.whole || named.walk || named.start || named.least !== undefined || named.at?.length > 1)) throw stopped(`${named.passes ? '--passes' : '--against'} goes with --scene, --at once, --level, --size and --seed`, 'For example: orc speed --against HEAD --scene wood --at 2s');
  if (!pairs && named.scene?.length > 1) throw stopped('it measures one scene at a time', 'Name one --scene. Only --against and --passes take several.');
  if (!pairs) named.scene = named.scene?.[0];
  if (named.start && (plain.length || named.walk || named.prices || named.whole || named.at || named.least !== undefined)) {
    throw stopped('--start measures the live page without a play, --walk, --prices, --whole, --at or --least', 'For example: orc speed --start --level high');
  }
  if (named.walk && (plain.length !== 1 || named.prices || named.whole || named.least !== undefined || named.at?.length > 1)) {
    throw stopped('--walk needs one play, at most one --at and no --prices, --whole or --least', 'For example: orc speed win --walk --at 1s');
  }
  if (named.whole && !named.prices) throw stopped('--whole needs --prices', 'Use --prices --whole.');
  const game = findGame();
  if (plain.length > 1) throw stopped('orc speed measures one play at a time', 'Name only one.');
  const size = /^(\d+)x(\d+)$/.exec(named.size ?? '1920x1080')?.slice(1).map(Number);
  // Leave room for the kit to draw at one and a half times the width on a card with an 8192 limit.
  if (!size || size.some((n) => n < 64) || size[0] > 5120 || size[1] > 4096 || size[0] * size[1] > 4096 * 4096) {
    throw stopped('--size is written as 1920x1080, from 64 to 5120 across and 64 to 4096 down, at most 16777216 pixels', 'For example: --size 1280x720');
  }
  if (named.level !== undefined && !(named.level in LEVELS)) throw stopped('a level is low, medium, high or cinema', 'For example: --level low');
  const least = named.least === undefined ? null : Number(named.least);
  if (least !== null && !(least > 0 && least <= 1000)) throw stopped('--least is a number of pictures a second', 'For example: --least 60');
  if (named.prices && least !== null) throw stopped('--least doesn\'t go with --prices', 'Leave --least away when asking for --prices.');
  if (named.prices && (named.at?.length ?? 0) > 1) throw stopped('--prices measures one moment at a time', 'Give at most one --at.');
  if (named.seed !== undefined && (plain.length || !/^\d+$/.test(named.seed))) throw stopped('--seed is a whole number, and only without a play, which says its own', 'For example: --seed 7');
  if (named.scene !== undefined && plain.length) throw stopped('a play says its own scene', 'Write it into its first lines: scene NAME');
  const asked = (named.at ?? []).map((w) => (/^0+(\.0+)?s?$/.test(w) ? 0 : readSteps(w) ?? (() => { throw stopped(`--at ${w} is no time`, 'Write steps, such as 60, or seconds, such as 1.5s.'); })()));
  const play = plain.length ? loadPlay(game, plain[0]) : null;
  if (play && named.level !== undefined) play.level = LEVELS[named.level];
  if (play?.wrong.length) return { verdict: 'fail', problems: badLines(play), lines: [] };

  if (pairs) return against(game, named.against ?? null, { play, scenes: named.scene ?? [], moment: asked[0] ?? STEPS, level: play ? Object.keys(LEVELS)[play.level] : named.level ?? 'medium', size, seed: play?.seed ?? BigInt(named.seed ?? 1) });
  return inLine(game, 'orc speed', async () => {
    const { bytes, module, problems } = await build(game);
    if (!module) return { verdict: 'fail', problems, lines: ['The game doesn\'t build, so there is nothing to measure.'] };
    const [width, height] = size, seed = play?.seed ?? BigInt(named.seed ?? 1), level = play ? Object.keys(LEVELS)[play.level] : named.level ?? 'medium', scene = play?.scene ?? named.scene ?? null;
    if (named.start) return start(game, bytes, { width, height, level, scene, seed: named.seed });
    const stage = await Stage.open(game, bytes, { width, height, seed, level, scene, card: true, prices: !!(named.prices || named.walk) });
    try {
      if (named.prices) return await measurePrices(stage, { play, playName: plain[0] ?? null, asked, seed, level, scene, size: `${width}x${height}`, quiet: idle, pause: wait, whole: !!named.whole });
      return await measure(stage, { play, asked, least, seed, level, scene, size: `${width}x${height}`, walk: named.walk });
    } finally { await stage.close(); }
  });
}

export async function measure(stage, { play, asked, least, seed, level, scene = null, size, quiet = idle, pause = wait, walk = false }) {
  const failed = async () => ({ verdict: 'fail', problems: await stage.problems(), lines: [] });
  if (!stage.stands) return failed();
  const card = await stage.do('card');
  if (!card) return failed();
  if (card.fallback || /swiftshader|llvmpipe/i.test(card.name)) throw stopped('the browser got no real graphics card here, only one worked out in software', 'Run it on a computer with a graphics card, outside of a sandbox or a virtual machine.', 'the graphics card');
  const begin = () => stage.do('again', play ? onPage(play, scene) : { seed: String(seed), level: LEVELS[level], ...(scene && { scene }) });
  let moments = [...new Set(asked)].sort((a, b) => a - b), here = 0;
  const go = async (n) => { for (let left = n; left > 0;) { const r = await stage.do('go', Math.min(600, left)); if (!r) return false; here += r.gone; left -= r.gone; if (r.over) break; } return true; };
  if (walk) {
    if (!card.timestamps) throw stopped('--walk needs WebGPU timestamp-query', 'Use a card and browser that support timestamp-query, or leave out --walk.');
    const from = asked[0] ?? 0, count = Math.min(60 * STEPS, longest(play) - from);
    if (count <= 0) throw stopped('no play left to measure', 'Take an earlier --at or a longer play.');
    if (!await stage.do('start', onPage(play)) || !await go(from) || !await stage.do('draw')) return failed();
    tell(`playing from step ${here}, up to ${Math.ceil(count / STEPS)} seconds`);
    const before = await quiet(10), meanwhile = stage.browser ? await company(() => pagesOf(stage.browser)) : null, garbage = await garbageIn(stage.browser), run = await stage.do('walk', count), cleared = await garbage?.end(run?.mark) ?? [], others = await meanwhile?.end() ?? null;
    if (!run) return failed();
    if (!run.steps || !run.frames.length) throw stopped('the play ended before the walk', 'Take an earlier --at or a longer play.');
    await pause(500);
    const after = await quiet(2), counts = (before ?? 0) < IDLE && (after ?? 0) < IDLE;
    const problems = await stage.problems(), result = pacing(run.frames);
    const spans = distribution(run.frames, 'gpu'), completions = distribution(run.frames, 'cardBetween');
    const { pictures, under8_3, under12, over20, p99, p999, worst, missed120 } = result, late = hitches(run.frames, cleared);
    const lines = [
      `${card.name}, ${size}, level ${level}, steps ${here} to ${here + run.steps}${counts ? '' : ' (card busy, does not count)'}`,
      `${pictures} intervals (${WALK_INTERVAL} ms timer), ${under8_3} under 8.3 ms (${(under8_3 * 100 / pictures).toFixed(2)}%), ${under12} under 12 ms, ${over20} over 20 ms`,
      `1 in 100 takes ${p99} ms, 1 in 1000 takes ${p999} ms, worst ${worst.ms} ms at step ${worst.step} (${worst.at} s)`,
      `card from first pass to last: ${spans.under8_3} under 8.3 ms, 1 in 100 takes ${spans.p99} ms, worst ${spans.max} ms`,
      `between card completions: ${completions.under8_3} under 8.3 ms, 1 in 100 takes ${completions.p99} ms, worst ${completions.max} ms`,
      `${missed120} estimated empty refreshes at 120 Hz from card completion times, before compositing`,
      ...hitchesInWords(late),
      ...(others ? [othersInWords(others)] : []),
    ];
    const unchecked = ['actual screen presentation and other computers', ...(before === null && !others?.card ? ['whether other programs used the card'] : [])];
    return { verdict: problems.length ? 'fail' : counts ? 'pass' : 'void', card: card.name, size, level, scene, from, steps: run.steps, intervalTimer: WALK_INTERVAL, ...result, spans, completions, hitches: late, ...(others && { others }), frames: run.frames, problems, unchecked, lines };
  }
  if (play) {
    // how long it is, by playing it once: better now than after a minute of measuring
    if (!await begin() || !await go(3600 * STEPS)) return failed();
    const late = moments.find((m) => m > here);
    if (late !== undefined) throw stopped(`the play is over after ${(here / STEPS).toFixed(1)}s`, 'Take an earlier time.', `--at ${(late / STEPS).toFixed(1)}s`);
    if (!moments.length) moments = [0.25, 0.5, 0.75].map((k) => Math.floor(here * k));
  } else if (!moments.length) moments = [STEPS];
  const cdp = await stage.browser.newBrowserCDPSession(), used = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.reduce((sum, p) => sum + p.cpuTime, 0);
  const found = [];
  let told = true;
  for (const moment of moments) {
    // from the beginning each time: measuring plays on, and a fast computer would come further than a slow one
    if (play || here) { here = 0; if (!await begin()) return failed(); }
    if (!await go(moment - here)) return failed();
    // all shaders are made for the first picture, which says nothing about the others
    if (!await stage.do('draw')) return failed();
    tell(`measuring at ${(moment / STEPS).toFixed(1)}s, about ${Math.ceil(TIMES * (LONG + 1.5) + 4)}s`);
    const warm = await stage.do('pace', 0.5, 0);
    if (!warm) return failed();
    here += warm.steps;
    const all = [];
    for (let k = 0; k < MOST && all.filter((r) => r.counts).length < TIMES; k++) {
      const before = await quiet(10), r = await stage.do('pace', LONG, 0);
      if (!r) return failed();
      await pause(500);
      const after = await quiet(2);
      told &&= before !== null;
      here += r.steps;
      all.push({ ...summary(r), counts: (before ?? 0) < IDLE && (after ?? 0) < IDLE });
    }
    await quiet(10);
    const cpu = await used(), slow = await stage.do('pace', 2, STEPS);
    if (!slow) return failed();
    const share = (await used() - cpu) / slow.seconds * 100;
    here += slow.steps;
    const good = all.filter((r) => r.counts), one = middle(good.length ? good : all);      // one alone may be luck
    found.push({ at: moment / STEPS, ...one, counts: good.length > 1, times: (good.length > 1 ? good : all).map((r) => r.perSecond), others: all.length - good.length, cpu: Math.round(share), at60: short(slow.pictures / slow.seconds) });
  }
  const problems = await stage.problems(), lines = [`${card.name || 'the graphics card'}, ${os.cpus()[0]?.model ?? os.arch()}, ${size}, level ${level}, seed ${seed}${scene ? `, scene ${scene}` : ''}`];
  for (const f of found) lines.push(`at ${f.at.toFixed(1)}s: ${f.perSecond} pictures a second (${f.times.join(', ')}), 1 in 100 takes ${f.slowest} ms or more; the game's own work ${f.own} ms each; ${f.cpu}% of one processor core at ${f.at60} a second${f.counts ? f.others ? `   (${f.others} more beside other programs' work, left out)` : '' : '   DOESN\'T COUNT: something else used the graphics card'}`);
  const counted = found.filter((f) => f.counts), slow = least === null ? [] : counted.filter((f) => f.perSecond < least);
  for (const f of slow) problems.push({ where: `at ${f.at.toFixed(1)}s`, what: `${f.perSecond} pictures a second, fewer than ${least}`, fix: 'orc see --json tells how many draws and triangles there are at that moment. Lamps that cast, a wet floor and many large things near the eye cost most (engine/kit/README.md).' });
  const unchecked = ['other computers, and how warm this one gets after a longer time', ...(told ? [] : ['whether other programs used the graphics card meanwhile: here nobody tells'])];
  return { verdict: problems.length ? 'fail' : counted.length === found.length ? 'pass' : 'void', card: card.name, size, level, ...(scene && { scene }), moments: found, problems, unchecked, lines };
}
