// orc trace MARK --line: what did each message of the server change? The page guesses how everybody goes on, and the server mends it. So at each step at which something came, a twin of the game
// goes the same step without it. Where somebody stands elsewhere then, the page had guessed wrong, and so far he jumped.
import path from 'node:path';
import { STEPS } from '../web/game.js';
import { Player } from '../web/play.js';
import { Told } from '../web/diary.js';
import { poses } from '../web/poses.js';

const LINE = ['line', 'message'];
/** Metres: less is nothing, and more than the second is seen as a jump. */
const NOTHING = 0.001, SEEN = 0.05;
const look = (game) => ({ actors: (poses(game)?.actors ?? []).map(({ file, place }) => ({ file, place })), numbers: game.told() });

/** Plays a mark to its end, or from `from` to `to`, and gives for each step at which something came: { step, messages, moved: [{ who, far }], numbers: [{ name, guessed, now }] }. `who` is the number of a
 *  figure, `far` how many metres from where the page alone would have put it. */
export async function mended(game, play, load, { from = 0, to = Infinity, sees = look, hears = () => {} } = {}) {
  const told = play.mark.told, player = new Player(game, play), due = new Map(), out = [];
  for (const t of told) if (LINE.includes(t.kind)) due.set(t.at, (due.get(t.at) ?? 0) + 1);
  await game.settle(load);
  const names = new Map();
  for (;;) {
    const at = game.steps, messages = at + 1 >= from && at + 1 <= to ? due.get(at) ?? 0 : 0;
    let alone = null;
    if (messages) {
      alone = game.twin({ later: true });
      // what somebody said or typed comes to both: only the line is cut
      alone.talks = Object.assign(new Told(alone, told.filter((t) => !LINE.includes(t.kind))), { now: game.talks?.now ?? null });
      while (alone.talks.all[alone.talks.next]?.at < at) alone.talks.next += 1;
    }
    const input = player.input();
    if (!input || at >= to) break;
    game.step(input);
    await game.settle(load);
    if (!alone) continue;
    alone.step(input);
    await alone.settle(load);
    const [a, b] = [sees(alone), sees(game)];
    b.actors.forEach((x, i) => names.set(i + 1, x.file));
    out.push({
      step: game.steps, messages,
      moved: b.actors.flatMap((x, i) => { const was = a.actors[i]; if (!was || was.file !== x.file) return []; const far = Math.hypot(...x.place.map((v, k) => v - was.place[k])); return far > NOTHING ? [{ who: i + 1, far }] : []; }),
      came: b.actors.length - a.actors.length,
      numbers: Object.keys(b.numbers).filter((k) => typeof b.numbers[k] === 'number' && !Number.isInteger(b.numbers[k]) && Math.abs(b.numbers[k] - a.numbers[k]) > 0.01).map((name) => ({ name, guessed: a.numbers[name], now: b.numbers[name] })).sort((x, y) => Math.abs(y.now - y.guessed) - Math.abs(x.now - x.guessed)),
    });
    alone.free?.();
    if (out.length % 50 === 0) hears(`step ${game.steps}`);
  }
  return { steps: game.steps, rows: out, figures: [...names].map(([who, file]) => ({ who, file })) };
}

const cm = (x) => `${(x * 100).toFixed(1)} cm`, clock = (step) => `step ${step} (${(step / STEPS).toFixed(2)} s)`, short = (x) => Number(x.toFixed(2));
/** What that says, in lines, and the jumps that somebody will have seen. */
export function inWords({ steps, rows, figures }, most = 8) {
  if (!rows.length) return { lines: ['Nothing came from a server in these steps.'], hints: [] };
  const all = rows.reduce((n, r) => n + r.messages, 0), gaps = rows.slice(1).map((r, i) => ({ from: rows[i].step, long: r.step - rows[i].step })), silent = gaps.reduce((a, b) => (b.long > a.long ? b : a), { from: 0, long: 0 });
  const lines = [`${all} messages from the server at ${rows.length} of ${steps} steps${silent.long > 1 ? `; the longest silence ${Math.round(silent.long / STEPS * 1000)} ms, from step ${silent.from} on` : ''}. What they moved, beside what the page had guessed:`], jumps = [];
  for (const { who, file } of figures) {
    const his = rows.flatMap((r) => r.moved.filter((m) => m.who === who).map((m) => ({ step: r.step, far: m.far, numbers: r.numbers }))).sort((a, b) => b.far - a.far);
    lines.push(`  ${who} ${path.posix.basename(file).replace(/\.glb$/, '')}: ${his.length ? `${his.length === 1 ? `once, by ${cm(his[0].far)}` : `${his.length} times, by ${cm(his[0].far)} at most,`} at ${clock(his[0].step)}` : 'never, the page was always right'}`);
    jumps.push(...his.filter((h) => h.far >= SEEN).map((h) => ({ ...h, who, file })));
  }
  jumps.sort((a, b) => b.far - a.far);
  const silentMend = rows.flatMap((r) => r.numbers.slice(0, 1).map((n) => ({ step: r.step, ...n }))).sort((a, b) => Math.abs(b.now - b.guessed) - Math.abs(a.now - a.guessed));
  if (silentMend.length) lines.push('The numbers that it mended most, seen or not:', ...silentMend.slice(0, most).map((n) => `  ${clock(n.step)}: ${n.name} ${short(n.now)}, guessed ${short(n.guessed)}`));
  return { lines, hints: jumps.slice(0, 3).map((j) => ({ where: clock(j.step), what: `${path.posix.basename(j.file).replace(/\.glb$/, '')} (number ${j.who}) jumps by ${cm(j.far)} because of a message`, fix: 'Ease the difference out over some steps instead of taking the new place at once.' })) };
}
