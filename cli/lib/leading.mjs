// Somebody who is led by his recordings (Actor.led): which of them has him when, how far his body is from the walker, and when a foot stands, is let go, and why. Out of the steps of a take
// (takes.mjs), for orc trace and for the rows of orc pose.

/** Why a foot stands no longer, in words. `by`: metres, or radians for a turn. */
const WHY = {
  lifted: () => 'its recording lifts it',
  far: (by) => `let go: ${cm(by)} cm from where the recordings have it`,
  turned: (by) => `let go: he had turned ${Math.round(by * 180 / Math.PI)} degrees round it`,
  low: (by) => `let go: his hips would have had to go down ${cm(by)} cm for it`,
  set: (by) => `set right at rest: it stood ${cm(by)} cm beside its place`,
};
const FEW = { far: 'too far', turned: 'turned', low: 'hips too low', set: 'set right' };
const cm = (x) => (x * 100).toFixed(0), at = (r) => `${r.clip} at ${r.second.toFixed(2)} s`;
/** How far the body is from where the game has him, on the level. */
export const apartAt = (s) => (s?.lead ? Math.hypot(s.lead.walker[0] - s.feet[0], s.lead.walker[2] - s.feet[2]) : null);
/** The newest of the recordings that have him: the others only fade. */
export const leaderOf = (s) => s?.lead?.leads.at(-1) ?? null;

/** What led him in these steps, or null: { steps, taken: [{ step, clip, second, was, has, rate, until }], apart: { most, step, mean }, feet: { left, right }: [{ from, to, why, by, without }] }. `first`:
 *  the step of the first one. `has`: the step at which it has all of him, `share`: how much of him it has at most, `until`: the last one in which it is the newest. `without`: so many steps after it he goes before it stands again. */
export function ledIn(steps, first = 0) {
  const led = steps.map((s, i) => [s, i]).filter(([s]) => s?.lead?.leads.length);
  if (!led.length) return null;
  const taken = [], feet = { left: [], right: [] };
  let was = null, sum = 0, most = { apart: -1, step: 0 };
  for (const [s, i] of led) {
    const now = leaderOf(s), step = first + i, far = apartAt(s), last = taken.at(-1);
    sum += far;
    if (far > most.apart) most = { apart: far, step };
    // the same one may be taken again at another second, so their number counts and not their name
    if (!was || was.i !== i - 1 || s.lead.taken !== was.taken) taken.push({ step, clip: now.clip, second: now.second, ...(was && was.i === i - 1 && { was: { clip: was.now.clip, second: was.now.second } }), group: now.group, price: s.lead.price, has: null, share: 0, rate: [Infinity, -Infinity], until: step });
    const t = taken.at(-1);
    t.until = step;
    t.share = Math.max(t.share, now.share);
    if (t.has === null && now.share > 0.995) t.has = step;
    if (last === t) t.rate = [Math.min(t.rate[0], now.rate), Math.max(t.rate[1], now.rate)];
    for (const [k, side] of ['left', 'right'].entries()) {
      const f = s.lead.feet[k], all = feet[side], stood = all.at(-1), open = stood && stood.to === null;
      if (f.stands && !open) { if (stood) stood.without = step - 1 - stood.until; all.push({ from: step, to: null, until: step }); }
      else if (f.stands) stood.until = step;
      else if (open) Object.assign(stood, { to: stood.until, why: f.why, by: f.by });
    }
    was = { now, i, taken: s.lead.taken };
  }
  for (const t of taken) if (t.rate[0] > t.rate[1]) t.rate = null;
  return { steps: led.length, taken, apart: { most: most.apart, step: most.step, mean: sum / led.length }, feet: Object.fromEntries(Object.entries(feet).map(([side, all]) => [side, all.map(({ from, to, why, by, without }) => ({ from, to, ...(why && { why, by }), ...(without !== undefined && { without }) }))])) };
}

/** The same in sentences: what came when, and what let go too early. `most`: so many of each. */
export function ledInWords(led, { most = 8, from = 0, to = Infinity } = {}) {
  const lines = [], { taken, apart, feet } = led, few = (all, say) => [...all.slice(0, most).map(say), ...(all.length > most ? [`  and ${all.length - most} more (--all)`] : [])];
  lines.push(`His recordings lead him in ${led.steps} steps, ${taken.length === 1 ? 'one of them' : `${taken.length} one after another`}. His body is ${cm(apart.mean)} cm from the walker on average, ${cm(apart.most)} at most (step ${apart.step}).`);
  lines.push(...few(taken, (t) => `  step ${String(t.step).padStart(4)}  ${at(t)}${t.was ? ` after ${at(t.was)}` : ''}${t.has === null ? `, has ${Math.round(t.share * 100)}% of him at most` : t.has > t.step ? `, has all of him from ${t.has} on` : ''}${t.rate ? `, ${t.rate[0].toFixed(2) === t.rate[1].toFixed(2) ? `${t.rate[0].toFixed(2)}` : `${t.rate[0].toFixed(2)} to ${t.rate[1].toFixed(2)}`} times as fast as recorded` : ''}`));
  const stood = ['left', 'right'].flatMap((side) => feet[side].map((f) => ({ side, ...f }))).sort((a, b) => a.from - b.from), set = stood.filter((f) => f.why === 'set'), early = stood.filter((f) => f.why && f.why !== 'lifted' && f.why !== 'set');
  if (stood.length) lines.push(`His feet stand ${stood.length} times, ${early.length ? `and ${early.length === 1 ? 'one of them is' : `${early.length} of them are`} let go though the recording has the foot down:` : 'and each until its recording lifts it.'}`);
  lines.push(...few(early, (f) => `  ${f.side} foot, steps ${f.from} to ${f.to}, ${WHY[f.why](f.by)}${f.without ? `; it stands again after ${f.without} steps` : ''}`));
  if (set.length) lines.push(`At rest he sets ${set.length === 1 ? 'a foot' : `${set.length} feet`} right: ${set.slice(0, most).map((f) => `the ${f.side} one in step ${f.to + 1}, which stood ${cm(f.by)} cm beside its place`).join(', ')}.`);
  return lines;
}
/** One step of it with all that has him. */
export function ledAt(s) {
  const { leads, feet, low, tip, price } = s.lead, lines = [`His body is ${cm(apartAt(s))} cm from the walker${low > 0.0005 ? `, his hips ${(low * 100).toFixed(1)} cm down for a foot` : ''}${Math.abs(tip) > 0.002 ? `, tipped ${Math.abs(tip * 180 / Math.PI).toFixed(1)} degrees ${tip > 0 ? 'ahead' : 'back'}` : ''}. What plays costs ${price.toFixed(3)}.`];
  for (const r of leads.toReversed()) lines.push(`  ${at(r)} of ${r.length.toFixed(2)}, ${r.rate.toFixed(2)} times as fast as recorded, has ${Math.round(r.share * 100)}% of him and ${Math.round(r.steps * 100)}% of his feet, since ${r.since.toFixed(2)} s`);
  for (const [k, side] of ['left', 'right'].entries()) { const f = feet[k]; lines.push(`  ${side} foot ${f.stands ? `stands, held ${Math.round(f.holds * 100)}%, ${cm(f.off)} cm and ${Math.round(Math.abs(f.turn) * 180 / Math.PI)} degrees from where the recordings have it` : `is free: ${(WHY[f.why] ?? (() => f.why))(f.by)}`}`); }
  return lines;
}
/** One step of it in a single line. */
export function ledShort(s) {
  const { leads, feet } = s.lead, free = ['left', 'right'].flatMap((side, k) => { const f = feet[k]; return f.stands || f.why === 'lifted' ? [] : [`${side} foot ${WHY[f.why](f.by)}`]; });
  return [`led by ${leads.toReversed().map((r) => `${at(r)} (${Math.round(r.share * 100)}%, ${r.rate.toFixed(2)} times as fast)`).join(' and ')}`, `${cm(apartAt(s))} cm from the walker`, ...free].join('; ');
}
/** How a led foot stands, in the form in which a planned one is told (kit/legs.blood): its beat is up to 1 on the ground and more in the air. */
export const legsOfLed = ({ feet: [left, right] }) => { const one = (f) => [...f.at, ...f.up, f.stands ? 0.5 : 1.5, 1, 0]; return { shows: 1, much: 1, aloft: 0, left: one(left), right: one(right) }; };
/** Which feet stand, in two letters, and which one is free though its recording has it down. */
export const feetAt = (s) => ['L', 'R'].map((c, k) => { const f = s.lead.feet[k]; return f.stands ? c : f.why !== 'lifted' && f.why !== 'set' ? c.toLowerCase() : '.'; }).join('');

/** Rows for below the curves of orc pose: what leads him, and where a foot was let go though its recording has it down. [{ name, spans: [[i, text], ..] }]. */
export function rowsOfLed(steps) {
  if (!steps.some((s) => s?.lead?.leads.length)) return [];
  const row = (name, of) => { const spans = []; steps.forEach((s, i) => { const v = s?.lead ? of(s, i) : ''; if (!spans.length || spans.at(-1)[1] !== v) spans.push([i, v]); }); return { name, spans }; };
  let taken = -1, n = 0;
  return [
    // taken again at another second it is a new one all the same
    row('led by', (s) => { if (s.lead.taken !== taken) { n = s.lead.taken; taken = s.lead.taken; } const r = leaderOf(s); return r ? `${r.clip}${'\u200b'.repeat(n % 2)}` : ''; }),
    ...['left', 'right'].map((side, k) => row(`${side} let go`, (s) => { const f = s.lead.feet[k]; return f.stands || f.why === 'lifted' ? '' : FEW[f.why] ?? f.why; })).filter(({ spans }) => spans.length > 1),
  ];
}
