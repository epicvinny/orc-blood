// Only for the tools. Play on the same fixed-step clock as the live page. A fast card draws
// between steps and a late picture never skips an order. Don't measure loading the first view.
import { STEPS } from './game.js';

export const WALK_INTERVAL = 6;

export async function walk({ game, player, host, words, settle, width, height }, steps) {
  await words.prepare(game.firstWords(), width, height);
  const slots = [{}, {}, {}], rows = [];
  const soon = () => new Promise((done) => requestAnimationFrame(done));
  const start = game.steps, until = start + steps;
  let from, last, owed = 0, error = null, given = game.loadedFiles?.length ?? 0;
  // by this mark the browser's own record of what it does is laid beside the pictures
  const mark = performance.mark?.('orc walk')?.startTime ?? null;
  try {
    // Like pace(), submit the third before waiting for the first. A read is part of
    // its own picture, even if the browser returns several answers together.
    for (let n = 0; ; n++) {
      const slot = slots[n % slots.length];
      const asked = performance.now();
      await soon();
      const now = performance.now();
      // With vsync off, a batch of GPU replies can start several frames back to back.
      // Start the spacing timer alongside the draw. A late result adds no further sleep.
      const due = new Promise((done) => setTimeout(done, WALK_INTERVAL));
      if (n === 32) from = last = now;
      if (n > 32) owed = Math.min(6, owed + (now - last) * STEPS / 1000);
      last = now;
      await settle();
      const begun = performance.now();
      let over = false;
      while (owed >= 1 && game.steps < until) {
        if (!player.next()) { over = true; break; }
        owed--;
      }
      const why = game.problem();
      if (why) throw Error(why);
      const stream = game.draw(width, height, Math.min(1, owed));
      const made = performance.now();
      const row = { step: game.steps, at: now - (from ?? now), callback: now - asked, files: begun - now, game: made - begun, bytes: stream.byteLength, ...(game.memory && { memory: game.memory() }) };
      if ((game.loadedFiles?.length ?? 0) > given) { row.given = game.loadedFiles.slice(given); given = game.loadedFiles.length; }
      slot.ready = host.runTimed(stream, null, slot).then((t) => {
        row.ready = performance.now();
        if (!t.valid) { error = Error(t.reason); return; }
        row.gpu = t.span;
        row.end = t.end;
        row.groups = t.groups;
        row.peak = t.peak;
        row.traffic = t.traffic;
        row.passes = t.drawn.passes;
        row.draws = t.drawn.draws;
      }, (e) => { error = e; });
      words.show(game.words(), width, height);
      const sent = performance.now();
      row.own = sent - begun;
      if (n >= 32) rows.push(row);
      if (n >= 2) await slots[(n + 1) % slots.length].ready;
      const free = performance.now();
      row.wait = free - sent;
      row.delay = 0;
      if (error) throw error;
      if (over || game.steps === until) break;
      await due;
      row.delay = performance.now() - free;
    }
    await host.done();
    await Promise.all(slots.map((s) => s.ready));
    if (error) throw error;
    // Keep the two clocks separate. The absolute card clock never leaves the page.
    for (let i = rows.length - 1; i > 0; i--) {
      const r = rows[i], before = rows[i - 1];
      r.between = r.at - before.at;
      r.returned = r.ready - before.ready;
      r.cardBetween = Number(r.end - before.end) / 1e6;
      if (r.cardBetween < 0) throw Error('the card clock went backwards during the walk');
      delete r.end;
      delete r.ready;
    }
    return { steps: game.steps - start, frames: rows.slice(1), ...(mark !== null && { mark: mark - from }) };
  } finally {
    await Promise.all(slots.map((s) => s.ready));
    for (const slot of slots) host.freeTimer(slot);
  }
}
