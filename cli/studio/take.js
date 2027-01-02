// What figures did for a while, one step after another, as plain numbers: how `orc` hands it to the studio of orc pose, and how both read it.
import { both, point } from './space.js';

/** The numbers that stand before a step's joints: there or not (1), from the file to the world (12), its feet (3), yaw, size, its legs (1 + 3 + 9 + 9), its clip (5),
 *  where the game has him whose recordings lead his body (1 + 3). */
export const HEAD = 49, HELD = 11;
const WORLD = 1, FEET = 13, YAW = 16, SIZE = 17, LEGS = 18, CLIP = 40, WALKER = 45;
const foot = (f, at) => ({ at: [f[at], f[at + 1], f[at + 2]], up: [f[at + 3], f[at + 4], f[at + 5]], beat: f[at + 6], flat: f[at + 7], sinks: f[at + 8] });

/** One figure through all steps. `about`: { file, label, nodes: [{ name, parent }], roles, held: [{ joint, file }], clips: [names], frames, at, stands }. */
export class Figure {
  constructor(about, floats) {
    Object.assign(this, about, { floats });
    this.long = HEAD + about.nodes.length * 24 + about.held.length * HELD;
    this.kept = [new Map(), new Map()];
  }
  static size = ({ nodes, held, frames }) => (HEAD + nodes.length * 24 + held.length * HELD) * frames;
  start(i) { return this.at + Math.max(0, Math.min(this.frames - 1, i)) * this.long; }
  there(i) { return i >= 0 && i < this.frames && this.floats[this.start(i)] > 0; }
  /** Where its feet are, as the game has it, and how it is turned. */
  feet(i) { const q = this.start(i) + FEET; return [this.floats[q], this.floats[q + 1], this.floats[q + 2]]; }
  yaw(i) { return this.floats[this.start(i) + YAW]; }
  size(i) { return this.floats[this.start(i) + SIZE]; }
  /** Feet that the game planned, or null for a figure whose clip alone moves it. */
  legs(i) {
    const f = this.floats, q = this.start(i) + LEGS;
    return f[q] ? { shows: f[q + 1], much: f[q + 2], aloft: f[q + 3], left: foot(f, q + 4), right: foot(f, q + 13) } : null;
  }
  /** Where the game has somebody who is led by his recordings, or null: his body is a little off from there. */
  walker(i) { const f = this.floats, q = this.start(i) + WALKER; return f[q] ? [f[q + 1], f[q + 2], f[q + 3]] : null; }
  clip(i) { const f = this.floats, q = this.start(i) + CLIP; return f[q] < 0 ? null : { name: this.clips[f[q]], second: f[q + 1], length: f[q + 2], share: f[q + 3], still: f[q + 4] > 0 }; }
  /** All joints in the world, twelve numbers each. `raw`: as its strongest clip alone has them. */
  joints(i, raw = false) {
    const all = this.kept[raw ? 1 : 0];
    let out = all.get(i);
    if (!out) {
      const q = this.start(i), n = this.nodes.length, from = q + HEAD + (raw ? n * 12 : 0);
      out = new Float32Array(n * 12);
      for (let k = 0; k < n; k++) both(this.floats, q + WORLD, this.floats, from + k * 12, out, k * 12);
      if (all.size > 4000) all.clear();
      all.set(i, out);
    }
    return out;
  }
  joint(i, node, raw = false) { const j = this.joints(i, raw), q = node * 12; return [j[q + 3], j[q + 7], j[q + 11]]; }
  /** A place in a joint's own axes, in the world. */
  on(i, node, p) { return point(this.joints(i), node * 12, p); }
  /** What it holds: [{ file, at, turn, size }]. */
  holds(i) {
    const f = this.floats, from = this.start(i) + HEAD + this.nodes.length * 24;
    return this.held.flatMap((h, k) => { const q = from + k * HELD; return f[q] ? [{ ...h, at: [f[q + 1], f[q + 2], f[q + 3]], turn: [f[q + 4], f[q + 5], f[q + 6], f[q + 7]], size: [f[q + 8], f[q + 9], f[q + 10]] }] : []; });
  }
}

/** All of them: { title, first: the step of frame 0, frames, figures, numbers }. */
export function opened(about, floats) { return { ...about, figures: about.figures.map((f) => new Figure({ ...f, frames: about.frames }, floats)) }; }

/** Packs figures up: `all`: [{ about, steps: [null or { world, feet, yaw, size, legs, clip, joints, raw, held }] }]. Gives { about, floats }. */
export function packed({ title, first, numbers = {}, ...more }, all) {
  const frames = Math.max(...all.map((f) => f.steps.length));
  let size = 0;
  const figures = all.map(({ about, steps }) => { const f = { ...about, frames, at: size, clips: [], held: [] }; for (const s of steps) for (const h of s?.held ?? []) if (!f.held.some((x) => x.joint === h.joint && x.file === h.file)) f.held.push({ joint: h.joint, file: h.file }); size += Figure.size(f); return f; });
  const floats = new Float32Array(size);
  all.forEach(({ steps }, k) => {
    const f = figures[k], n = f.nodes.length, long = HEAD + n * 24 + f.held.length * HELD;
    steps.forEach((s, i) => {
      const q = f.at + i * long;
      floats[q + CLIP] = -1;
      if (!s) return;
      floats[q] = 1;
      floats.set(s.world, q + WORLD);
      floats.set(s.feet, q + FEET);
      floats[q + YAW] = s.yaw;
      floats[q + SIZE] = s.size;
      if (s.legs) { const l = s.legs; floats.set([1, l.shows, l.much, l.aloft, ...l.left, ...l.right], q + LEGS); }
      if (s.clip?.name) { let c = f.clips.indexOf(s.clip.name); if (c < 0) c = f.clips.push(s.clip.name) - 1; floats.set([c, s.clip.second, s.clip.length, s.clip.share, s.clip.still ? 1 : 0], q + CLIP); }
      if (s.lead) floats.set([1, ...s.lead.walker], q + WALKER);
      floats.set(s.joints, q + HEAD);
      floats.set(s.raw ?? s.joints, q + HEAD + n * 12);
      for (const h of s.held ?? []) floats.set([1, ...h.at, ...h.turn, ...h.size], q + HEAD + n * 24 + f.held.findIndex((x) => x.joint === h.joint && x.file === h.file) * HELD);
    });
  });
  return { about: { title, first, frames, numbers, ...more, figures }, floats };
}
