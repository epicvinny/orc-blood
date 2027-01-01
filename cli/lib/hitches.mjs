// Why a picture came late: which part of the way to it took longer than it usually does, and what happened just then. orc speed --walk asks this of its worst pictures.
import { median } from './against.mjs';

/** A picture is late when it takes so many times the usual, and at least so many milliseconds more. */
const LATE = 1.6, MORE = 4;
const MB = (bytes) => (bytes / 1e6).toFixed(1), ms = (x) => `${x < 10 ? x.toFixed(1) : Math.round(x)} ms`;

/** The way from one picture to the next, in milliseconds. What lies between the beginnings of two belongs to the first of them, and the wait for the browser's next turn to the second. */
const way = (before, now) => ({ files: before.files ?? 0, game: before.game ?? 0, send: Math.max(0, (before.own ?? 0) - (before.game ?? 0)), card: before.wait ?? 0, rest: (before.delay ?? 0) + (now.callback ?? 0) });

/** The pictures that came late, the worst first: [{ step, at, ms, why: [{ part, ms, what }] }]. `garbage`: when the browser cleared away what nobody needs, [{ at, ms }] on the clock of the frames. */
export function hitches(frames, garbage = []) {
  if (frames.length < 3) return [];
  const ways = frames.map((f, i) => (i ? way(frames[i - 1], f) : null)), usual = Object.fromEntries(Object.keys(ways[1]).map((k) => [k, median(ways.slice(1).map((w) => w[k]))])), normal = median(frames.map((f) => f.between)), card = median(frames.map((f) => f.gpu ?? 0));
  const out = [];
  for (let i = 1; i < frames.length; i++) {
    const now = frames[i], before = frames[i - 1];
    if (!(now.between > normal * LATE && now.between > normal + MORE)) continue;
    const over = now.between - normal, more = Object.fromEntries(Object.entries(ways[i]).map(([k, v]) => [k, v - usual[k]])), why = [], add = (part, much, what) => { if (much >= over * 0.2 && much >= 1) why.push({ part, ms: Math.round(much * 10) / 10, what }); };
    const cleared = garbage.filter((g) => g.at + g.ms > before.at && g.at < now.at).reduce((n, g) => n + g.ms, 0);
    add('garbage', cleared, `${ms(cleared)} clearing away garbage`);
    // garbage is cleared in the middle of other work, which then looks slow for it
    for (const k of ['game', 'send', 'rest']) if (cleared && more[k] >= cleared * 0.7) { more[k] -= cleared; break; }
    add('files', more.files, `${ms(more.files)} taking in ${before.given?.length ? `${before.given.slice(0, 3).join(', ')}${before.given.length > 3 ? ` and ${before.given.length - 3} more files` : ''}` : 'files or finished jobs'}`);
    const grew = before.memory && frames[i - 2]?.memory ? before.memory - frames[i - 2].memory : 0;
    add('game', more.game, `${ms(ways[i].game)} of the game's own work, usually ${ms(usual.game)}${grew > 0 ? `; its memory grew by ${MB(grew)} MB` : ''}`);
    const t = before.traffic ?? {}, sent = [t.pipelines && `${t.pipelines} ${t.pipelines === 1 ? 'pipeline was' : 'pipelines were'} made`, t.textures && `${t.textures} ${t.textures === 1 ? 'picture' : 'pictures'} made on the card`, t.textureWrites && `${t.textureWrites} ${t.textureWrites === 1 ? 'picture' : 'pictures'} written`, t.bufferBytes > 1e6 && `${MB(t.bufferBytes)} MB uploaded`].filter(Boolean);
    add('send', more.send, `${ms(more.send)} handing it to the card${sent.length ? `: ${sent.join(', ')}` : ''}`);
    const hard = Math.max(before.gpu ?? 0, frames[i - 2]?.gpu ?? 0);
    add('card', more.card, hard > card * 1.25 && hard > card + 1 ? `${ms(more.card)} waiting for the card, which worked ${ms(hard)} on one picture, usually ${ms(card)}` : `${ms(more.card)} waiting for the card, which was no slower at this game's pictures than usual: its driver or other programs had it`);
    add('rest', more.rest, `${ms(more.rest)} in which the browser or the computer did something else`);
    why.sort((a, b) => b.ms - a.ms);
    out.push({ step: now.step, at: now.at, ms: now.between, why: why.slice(0, 3) });
  }
  return out.sort((a, b) => b.ms - a.ms);
}
/** They as lines. What happens again and again is said with how often. */
export function inWords(all, most = 5) {
  if (!all.length) return ['no picture came much later than the others'];
  const first = new Map();
  for (const h of all) { const k = h.why[0]?.part ?? 'none'; first.set(k, (first.get(k) ?? 0) + 1); }
  const NAMES = { garbage: 'clearing away garbage', files: 'loading', game: 'the game\'s own work', send: 'making and uploading things', card: 'the card', rest: 'the browser or other programs', none: 'nothing that stands out' };
  return [`${all.length} ${all.length === 1 ? 'picture came' : 'pictures came'} much later than the others: ${[...first].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} by ${NAMES[k]}`).join(', ')}`,
    ...all.slice(0, most).map((h) => `  ${ms(h.ms)} at step ${h.step}: ${h.why.map((w) => w.what).join('; ') || 'a little more of everything'}`)];
}

/** Writes down from now on when the browser clears away garbage. `end(mark)` gives [{ at, ms }], `mark` being where the page's mark lies on the clock of the frames. Null where the browser keeps no such record. */
export async function garbageIn(browser) {
  const cdp = await browser?.newBrowserCDPSession?.().catch(() => null);
  if (!cdp) return null;
  const events = [], over = Promise.withResolvers();
  cdp.on('Tracing.dataCollected', ({ value }) => { for (const e of value) if (e.name === 'orc walk' || e.name === 'MinorGC' || e.name === 'MajorGC') events.push(e); });
  cdp.on('Tracing.tracingComplete', () => over.resolve());
  try { await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['v8', 'blink.user_timing'], excludedCategories: ['*'] } }); } catch { return null; }
  return {
    async end(mark) {
      try { await cdp.send('Tracing.end'); } catch { return []; }
      await Promise.race([over.promise, new Promise((done) => { setTimeout(done, 8000).unref(); })]);
      await cdp.detach().catch(() => {});
      return garbageOf(events, mark);
    },
  };
}
/** From the browser's events, whose clock counts microseconds from somewhere, to the clock of the frames. Only the thread that draws: others may clear theirs as they like. */
export function garbageOf(events, mark) {
  const at = events.find((e) => e.name === 'orc walk');
  if (!at || mark === null || mark === undefined) return [];
  return events.filter((e) => e !== at && e.pid === at.pid && e.tid === at.tid && e.dur > 0).map((e) => ({ at: (e.ts - at.ts) / 1000 + mark, ms: e.dur / 1000 })).sort((a, b) => a.at - b.at);
}
