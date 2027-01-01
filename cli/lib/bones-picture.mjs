// The strip of orc bones: what the judge reckons with, drawn from two sides. Volumes as plain bodies, the skeleton over them, and what is wrong in red. Without the
// engine and without a browser: it has to show what was judged, and not what a game would make of it.
import { colourPng } from './png.mjs';

const PAPER = [236, 238, 240], GROUND = [206, 211, 205], BODY = [176, 184, 194], LOAD = [74, 118, 176], BONE = [38, 42, 52], WRONG = [214, 38, 32];
/** What goes to the right of a picture, and what comes nearer: `p` is x to its left, y up, z ahead. */
const SIDES = [{ name: 'right', across: (p) => p[2], near: (p) => -p[0] }, { name: 'ahead', across: (p) => p[0], near: (p) => p[2] }];

/** Five lists of places for each moment: bones in pairs, body and loads in threes, marks and pairs along the paths of the hands and weapon points. */
function read(raw, many) {
  const b = Buffer.from(raw);
  let at = 0;
  return Array.from({ length: many }, () => {
    const [bones, body, held, marks, paths] = [0, 1, 2, 3, 4].map(() => { const n = b.readUInt32LE(at); at += 4; const out = Array.from({ length: n }, (_, i) => [0, 4, 8].map((k) => b.readFloatLE(at + i * 12 + k))); at += n * 12; return out; });
    return { bones, body, held, marks, paths };
  });
}
/** All moments of one clip from both sides, as { png, label } for a sheet: a row for each side. */
export function drawn(raw, seconds, { width, height, clip }) {
  const all = read(raw, seconds.length), rows = [];
  let [low, high, wide] = [0, 0, 0];
  for (const m of all) for (const list of [m.body, m.held, m.paths]) for (const p of list) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); wide = Math.max(wide, Math.abs(p[0]), Math.abs(p[2])); }
  const scale = Math.min(width / (2 * wide || 1), height / (high - low || 1)) * 0.94;
  for (const side of SIDES) for (const [n, m] of all.entries()) rows.push({ png: one(m, side, { width, height, scale, low }), label: `${n ? '' : `${clip}  `}${Number(seconds[n].toFixed(2))} s` });
  return rows;
}
const FINE = 2;
function one({ bones, body, held, marks, paths }, { across, near }, { width, height, scale, low }) {
  const w = width * FINE, h = height * FINE, s = scale * FINE, dots = new Uint8Array(w * h * 3), deep = new Float32Array(w * h).fill(-Infinity), floor = h * 0.97 + low * s;
  const spot = (p) => [w / 2 + across(p) * s, floor - p[1] * s, near(p)], put = (i, c, light = 1) => { for (let k = 0; k < 3; k++) dots[i * 3 + k] = Math.min(255, c[k] * light); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(y * w + x, y > floor ? GROUND : PAPER);
  for (const [list, colour] of [[body, BODY], [held, LOAD]]) for (let t = 0; t + 2 < list.length; t += 3) {
    const [a, b, c] = [spot(list[t]), spot(list[t + 1]), spot(list[t + 2])], area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!Number.isFinite(area) || Math.abs(area) < 1e-6) continue;
    // as bright as it looks to whoever looks at it, a little more from above
    const u = list[t + 1].map((x, k) => x - list[t][k]), v = list[t + 2].map((x, k) => x - list[t][k]), normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...normal) || 1, faces = near(normal) / long, light = 0.5 + 0.5 * Math.abs(faces) + 0.12 * (normal[1] / long) * Math.sign(faces || 1);
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const q = ((c[1] - a[1]) * (x - a[0]) - (c[0] - a[0]) * (y - a[1])) / area, r = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (q < 0 || r < 0 || q + r > 1) continue;
      const z = a[2] + q * (b[2] - a[2]) + r * (c[2] - a[2]), i = y * w + x;
      if (z > deep[i]) { deep[i] = z; put(i, colour, light); }
    }
  }
  const ball = (x, y, r, c) => { for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) if (i >= 0 && j >= 0 && i < w && j < h && (i - x) ** 2 + (j - y) ** 2 <= r * r) put(j * w + i, c); };
  // A short path ends at the hand or point where it is now. It brightens towards that end.
  for (let k = 0; k + 1 < paths.length; k += 2) {
    const [a, b] = [spot(paths[k]), spot(paths[k + 1])], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    const colour = [190 + 8 * (k / 2 % 6), 109 + 10 * (k / 2 % 6), 12];
    for (let i = 1; i <= n; i++) ball(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, FINE, colour);
  }
  for (let k = 0; k + 1 < bones.length; k += 2) { const [a, b] = [spot(bones[k]), spot(bones[k + 1])], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let i = 0; i <= n; i++) ball(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.8 * FINE, BONE); ball(b[0], b[1], 1.8 * FINE, BONE); }
  for (const p of marks) { const [x, y] = spot(p); ball(x, y, 5 * FINE, PAPER); ball(x, y, 4 * FINE, WRONG); }
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) { let sum = 0; for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) sum += dots[((y * FINE + j) * w + x * FINE + i) * 3 + k]; out[(y * width + x) * 3 + k] = sum / FINE ** 2; }
  return colourPng(width, height, out);
}
