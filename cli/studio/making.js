// How a figure came to stand as it does: one actor after each step of its making (kit/plain/poses.blood). In Node and in the page of orc pose.
import { point } from './space.js';

/** From this mode on orc_inspect gives the making of the actor of that number. */
export const MAKING = 2 ** 30;
/** In this mode what the game says about its choices (kit/reasons.blood). */
export const REASONS = 2 ** 29;
/** Reads what both write: whole numbers, numbers, words after their length, and lists after how many they are. */
function reader(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = new TextDecoder();
  let p = 0;
  const r = {
    count: () => { const n = v.getUint32(p, true); p += 4; return n; },
    number: () => { const x = v.getFloat32(p, true); p += 4; return x; },
    word: () => { const n = r.count(), s = text.decode(bytes.subarray(p, p + n)); p += n; return s; },
    many: (one) => Array.from({ length: r.count() }, one),
    pairs: () => Object.fromEntries(r.many(() => [r.word(), r.number()])),
  };
  r.version = r.count();
  if (r.version < 1 || r.version > 2) throw Object.assign(Error('this game tells how its figures are made in a newer way than this orc reads'), { name: 'Stopped', fix: 'Use the orc of the game\'s own engine, or run orc upgrade in the game\'s folder with the newer one.' });
  return r;
}
/** What `orc_inspect(REASONS)` wrote: [{ file, at, what, ago, ways: [{ name, sum, parts }] }], the first of the ways is the one that was taken. */
export function readReasons(bytes) {
  if (!bytes?.length) return [];
  const r = reader(bytes);
  return r.many(() => ({ file: r.word(), at: [r.number(), r.number(), r.number()], what: r.word(), ago: r.count(), ways: r.many(() => { const name = r.word(), parts = r.pairs(); return { name, sum: Object.values(parts).reduce((a, b) => a + b, 0), parts }; }) }));
}
/** Somebody who is led by his recordings: where the walker is, what has him, and how his feet are held. Null for anybody else. */
function leading({ count, number, word, many }) {
  if (!count()) return null;
  const three = () => [number(), number(), number()], walker = three(), low = number(), tip = number(), price = number(), taken = count();
  return { walker, low, tip, price, taken, leads: many(() => ({ clip: word(), second: number(), length: number(), rate: number(), share: number(), steps: number(), since: number(), seconds: number(), group: count() })),
    feet: [0, 1].map(() => ({ stands: count() > 0, at: three(), up: three(), holds: number(), off: number(), turn: number(), by: number(), why: word() })) };
}
/** What `orc_inspect(MAKING + actor)` wrote: { file, size, clips, cuts, why, lead, stages: [{ name, says, places }] }, or null while a file is missing. `places`: twelve numbers for each node,
 *  in the axes of the figure. `lead`: see lib/leading.mjs. */
export function readMaking(bytes) {
  if (!bytes?.length) return null;
  const r = reader(bytes), { count, number, word, many, pairs } = r, file = word(), size = number();
  const clips = many(() => ({ clip: word(), second: number(), length: number(), share: number(), once: number() > 0, still: number() > 0 })), cuts = many(() => ({ from: word(), to: word(), ago: number(), seconds: number() })), why = pairs();
  const lead = r.version > 1 ? leading(r) : null, stages = count(), nodes = count();
  return { file, size, clips, cuts, why, lead, stages: Array.from({ length: stages }, () => {
    const name = word(), says = pairs(), places = new Float32Array(nodes * 12);
    for (let i = 0; i < places.length; i++) places[i] = number();
    return { name, says, places };
  }) };
}

/** The steps in which the hips can go up or down, in their order, and how they are called in a narrow column. */
export const COLUMNS = { clips: 'blend', 'limbs over it': 'limbs', 'what is left of a cut': 'cut', 'low in the knees': 'low', 'hips turned to the way': 'turned', leans: 'leans', 'feet of the clip on the ground': 'ground', 'down for a short leg': 'short leg', 'tipped about the hips, and down for a short leg': 'for a foot', 'left foot': 'left foot', 'right foot': 'right foot', looks: 'looks', 'hands reach': 'hands', 'what he did before goes': 'before', 'at last': 'hangs' };

/** What each step did: { clip, clipAt, heights: [{ name, hips, by, left, right, says }], at last }, all heights in metres over the ground under him. `pose`: the same actor out of mode 3. */
export function reckoned(making, pose, roles) {
  const ground = pose.place[1], on = (places, node) => point(pose.world, 0, [places[node * 12 + 3], places[node * 12 + 7], places[node * 12 + 11]]), foot = (s) => roles[`toe${s}`] ?? roles[`heel${s}`];
  const strongest = making.clips.reduce((a, b) => (a && a.share >= b.share ? a : b), null), raw = pose.joints.map((j) => j.raw), clip = raw.length && roles.hips !== undefined ? point(pose.world, 0, [raw[roles.hips][3], raw[roles.hips][7], raw[roles.hips][11]])[1] - ground : null;
  let was = clip;
  const heights = making.stages.map(({ name, says, places }) => {
    const hips = on(places, roles.hips)[1] - ground, one = { name, hips, by: was === null ? 0 : hips - was, left: on(places, foot('L')), right: on(places, foot('R')), says };
    was = hips;
    return one;
  });
  return { clip: strongest, clipHips: clip, cuts: making.cuts, why: making.why, heights, hips: heights.at(-1)?.hips ?? null };
}
