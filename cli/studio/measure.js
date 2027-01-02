// What orc pose measures of a figure built like a person, step by step: plain geometry, no judgement. That is for orc bones.
import { bend, dot, length, sub, unit, wayOf } from './space.js';

/** The parts that the measures need, by the names that programs give them. */
const PARTS = { hips: ['hips', 'pelvis'], neck: ['neck1', 'neck01', 'neck', 'head'], head: ['head'] };
for (const [s, side] of [['L', 'left'], ['R', 'right']]) Object.assign(PARTS, {
  [`thigh${s}`]: [`leg${s}upper`, `thigh${s}`, `${side}upleg`, `${side}hip`, `upperleg${s}`], [`knee${s}`]: [`leg${s}lower`, `calf${s}`, `${side}leg`, `${side}knee`, `lowerleg${s}`, `shin${s}`], [`heel${s}`]: [`leg${s}heel`, `foot${s}`, `${side}foot`, `${side}ankle`],
  [`toe${s}`]: [`leg${s}foot`, `ball${s}`, `${side}toebase`, `${side}toe`, `toe${s}`], [`arm${s}`]: [`arm${s}upper`, `upperarm${s}`, `${side}arm`, `${side}shoulder`], [`elbow${s}`]: [`arm${s}lower`, `lowerarm${s}`, `forearm${s}`, `${side}forearm`, `${side}elbow`], [`hand${s}`]: [`arm${s}hand`, `hand${s}`, `${side}hand`, `${side}wrist`],
});
const bare = (s) => s.split(':').at(-1).toLowerCase().replace(/[^a-z0-9]/g, '');
/** Which node is which part: { hips: 0, thighL: 3, ... }. What isn't there is missing. */
export function rolesOf(names) {
  const all = names.map(bare), out = {};
  for (const [part, choices] of Object.entries(PARTS)) for (const c of choices) { const k = all.indexOf(c.toLowerCase()); if (k >= 0) { out[part] = k; break; } }
  return out;
}
export const isPerson = (r) => ['hips', 'thighL', 'kneeL', 'heelL', 'thighR', 'kneeR', 'heelR'].every((k) => r[k] !== undefined);

/** How far to the side anything of these figures comes at these steps, from where the first one stands, in metres. */
export function reach(figures, frames) {
  const [lead] = figures;
  let wide = 0;
  for (const i of frames) if (lead.there(i)) { const feet = lead.feet(i); for (const f of figures) if (f.there(i)) for (const [k, yes] of f.bony.entries()) if (yes) { const p = f.joint(i, k); wide = Math.max(wide, Math.hypot(p[0] - feet[0], p[2] - feet[2])); } }
  return Math.min(wide, lead.tall * 2);
}
/** How high its hips are over its feet when it stands at rest in its file, metres. */
export function stands(rest, roles, low, size) { return roles.hips === undefined ? 0 : (rest[roles.hips * 12 + 7] - low) * size; }

/** The curves that are drawn and told: name, unit, colour, and what they say. */
export const CURVES = [
  { key: 'hips', name: 'hips', unit: '%', colour: '#ffd166', says: 'height of the hips, of standing' },
  { key: 'clipHips', name: 'hips in the clip', unit: '%', colour: '#8d99ae', says: 'the same in its strongest clip alone' },
  { key: 'kneeL', name: 'left knee', unit: '°', colour: '#4cc9f0', says: 'bend, 0 stretched' }, { key: 'kneeR', name: 'right knee', unit: '°', colour: '#f72585', says: 'bend, 0 stretched' },
  { key: 'lean', name: 'trunk', unit: '°', colour: '#b5e48c', says: 'from upright, ahead is more' },
  { key: 'clipLean', name: 'trunk in the clip', unit: '°', colour: '#8d99ae', says: 'the same in its strongest clip alone' },
  { key: 'elbowL', name: 'left elbow', unit: '°', colour: '#3a86ff', says: 'bend' }, { key: 'elbowR', name: 'right elbow', unit: '°', colour: '#ff70a6', says: 'bend' },
  { key: 'speed', name: 'speed', unit: 'm/s', colour: '#ffffff', says: 'over the ground' },
  { key: 'apart', name: 'from walker', unit: 'cm', colour: '#ffd166', says: 'how far the body is from where the game has him, for one who is led by his recordings' },
];

/** How far the scale of a lane may go at most: one wild number must not press all others flat. */
const WIDEST = { hips: [0, 130], knees: [-40, 180], elbows: [-40, 180], lean: [-90, 90], speed: [0, 12], apart: [0, 300] };
/** The scale of a lane takes in all that is there: whoever sits deeper than it usually goes must not run along its edge. */
export function scaleOf(key, { lo, hi, marks, ...lane }, values) {
  const [least, most] = WIDEST[key];
  for (const v of values) { if (v === null || v === undefined) continue; if (v - 2 < lo) lo = Math.max(least, v - 2); if (v + 2 > hi) hi = Math.min(most, v + 2); }
  const apart = marks.length > 1 ? marks[1] - marks[0] : 1, all = [...marks];
  while (all[0] - apart > lo) all.unshift(all[0] - apart);
  while (all.at(-1) + apart < hi) all.push(all.at(-1) + apart);
  return { ...lane, lo, hi, marks: all };
}

/** { hips: [...], kneeL: [...], ..., down: { L: [...], R: [...] } }, a number for each step, null where the figure is missing. */
export function measured(f) {
  const r = f.roles, out = Object.fromEntries([...CURVES.map((c) => c.key), 'low', 'slideL', 'slideR', 'highL', 'highR'].map((k) => [k, Array(f.frames).fill(null)])), down = { L: Array(f.frames).fill(false), R: Array(f.frames).fill(false) };
  if (!isPerson(r)) return { ...out, down };
  const at = (i, k, raw) => f.joint(i, r[k], raw), put = (k, i, v) => { out[k][i] = Number.isFinite(v) ? v : null; };
  for (let i = 0; i < f.frames; i++) {
    if (!f.there(i)) continue;
    const ground = f.feet(i)[1], legs = f.legs(i), hips = at(i, 'hips');
    put('hips', i, (hips[1] - ground) / f.stands * 100);
    put('clipHips', i, (at(i, 'hips', true)[1] - ground) / f.stands * 100);
    for (const s of ['L', 'R']) {
      put(`knee${s}`, i, bend(at(i, `thigh${s}`), at(i, `knee${s}`), at(i, `heel${s}`)));
      if (r[`elbow${s}`] !== undefined && r[`hand${s}`] !== undefined) put(`elbow${s}`, i, bend(at(i, `arm${s}`), at(i, `elbow${s}`), at(i, `hand${s}`)));
      const toe = at(i, r[`toe${s}`] === undefined ? `heel${s}` : `toe${s}`), tread = legs?.[s === 'L' ? 'left' : 'right'];
      put(`high${s}`, i, toe[1] - (tread ? tread.at[1] : ground));
      // a planned foot says itself when it is down. Else the lower one is, as long as it hardly moves up or down
      down[s][i] = tread && legs.much > 0.5 ? tread.beat <= 1 : toe[1] - ground < 0.10 * f.stands;
      if (i && f.there(i - 1)) { const was = f.joint(i - 1, r[`toe${s}`] ?? r[`heel${s}`]); put(`slide${s}`, i, Math.hypot(toe[0] - was[0], toe[2] - was[2]) * 60); }
    }
    put('low', i, Math.min(at(i, 'kneeL')[1], at(i, 'kneeR')[1]) - ground);
    if (r.neck !== undefined) for (const [k, raw] of [['lean', false], ['clipLean', true]]) { const t = sub(at(i, 'neck', raw), at(i, 'hips', raw)); put(k, i, Math.atan2(dot(t, wayOf(f.yaw(i))), t[1]) * 180 / Math.PI); }
    const w = f.walker(i);
    if (w) put('apart', i, Math.hypot(w[0] - f.feet(i)[0], w[2] - f.feet(i)[2]) * 100);
    const a = Math.max(0, i - 1), b = Math.min(f.frames - 1, i + 1);
    if (f.there(a) && f.there(b) && b > a) { const d = sub(f.feet(b), f.feet(a)); put('speed', i, Math.hypot(d[0], d[2]) * 60 / (b - a)); }
  }
  return { ...out, down };
}
/** Steps at which something catches the eye: the lowest hips, the deepest knee on a standing foot, the largest jump of the hips from one step to the next. */
export function strange(f, m) {
  const out = [], best = (key, of, least = -Infinity) => { let k = -1, v = least; for (let i = 0; i < f.frames; i++) { const x = of(i); if (x !== null && x > v) { v = x; k = i; } } if (k >= 0) out.push({ key, frame: k, value: v }); };
  best('hips', (i) => (m.hips[i] === null ? null : -m.hips[i]));
  best('knee', (i) => Math.max(...['L', 'R'].map((s) => (m.down[s][i] && m[`knee${s}`][i] !== null ? m[`knee${s}`][i] : -1))), 0);
  best('jump', (i) => (i && m.hips[i] !== null && m.hips[i - 1] !== null ? Math.abs(m.hips[i] - m.hips[i - 1]) : null), 0);
  return out;
}
export { length, unit };
