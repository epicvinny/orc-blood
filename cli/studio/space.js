// Places and turns for the studio of orc pose, in Node and in its page. A joint is twelve numbers: three rows of four, the place last in each, as
// mode 3 of orc_inspect has them. What goes to the graphics card as a whole view is sixteen, by columns.
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], length = (a) => Math.hypot(a[0], a[1], a[2]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a, or = [0, 1, 0]) => { const l = length(a); return l > 1e-9 ? times(a, 1 / l) : or; };
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** The level way at a yaw: 0 is ahead, -z, as in the kit. */
export const wayOf = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
/** Degrees between two limbs at the joint `b`: 0 stretched, 90 a right angle. */
export function bend(a, b, c) {
  const u = sub(a, b), v = sub(c, b), n = length(u) * length(v);
  return n > 1e-9 ? 180 - Math.acos(Math.max(-1, Math.min(1, dot(u, v) / n))) * 180 / Math.PI : 0;
}

export const NOWHERE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
/** a after b, written into `out` from `at` on. */
export function both(a, ai, b, bi, out = new Float64Array(12), at = 0) {
  for (let r = 0; r < 3; r++) {
    const [x, y, z, w] = [a[ai + r * 4], a[ai + r * 4 + 1], a[ai + r * 4 + 2], a[ai + r * 4 + 3]];
    for (let c = 0; c < 4; c++) out[at + r * 4 + c] = x * b[bi + c] + y * b[bi + 4 + c] + z * b[bi + 8 + c] + (c === 3 ? w : 0);
  }
  return out;
}
export const point = (m, i, p) => [0, 1, 2].map((r) => m[i + r * 4] * p[0] + m[i + r * 4 + 1] * p[1] + m[i + r * 4 + 2] * p[2] + m[i + r * 4 + 3]);
/** Place, turn (x y z w) and size as twelve numbers. */
export function placed([px, py, pz] = [0, 0, 0], [x, y, z, w] = [0, 0, 0, 1], [sx, sy, sz] = [1, 1, 1]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y - z * w) * sy, 2 * (x * z + y * w) * sz, px,
    2 * (x * y + z * w) * sx, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z - x * w) * sz, py,
    2 * (x * z - y * w) * sx, 2 * (y * z + x * w) * sy, (1 - 2 * (x * x + y * y)) * sz, pz,
  ];
}
/** The way back of one that turns, moves and stretches. */
export function undone(m, i = 0) {
  const [a, b, c, d, e, f, g, h, k] = [m[i], m[i + 1], m[i + 2], m[i + 4], m[i + 5], m[i + 6], m[i + 8], m[i + 9], m[i + 10]];
  const A = e * k - f * h, B = f * g - d * k, C = d * h - e * g, det = a * A + b * B + c * C, q = det ? 1 / det : 0;
  const r = [A * q, (c * h - b * k) * q, (b * f - c * e) * q, B * q, (a * k - c * g) * q, (c * d - a * f) * q, C * q, (b * g - a * h) * q, (a * e - b * d) * q], p = [m[i + 3], m[i + 7], m[i + 11]];
  const back = (n) => -(r[n] * p[0] + r[n + 1] * p[1] + r[n + 2] * p[2]);
  return [r[0], r[1], r[2], back(0), r[3], r[4], r[5], back(3), r[6], r[7], r[8], back(6)];
}

/** What a camera sees as sixteen numbers: from `eye` to `at`, `lens` degrees up and down; depth goes from 1 near by to 0 far off. */
export function view(eye, at, lens, aspect, near = 0.05, up = [0, 1, 0]) {
  const f = unit(sub(at, eye), [0, 0, -1]), r = unit(cross(f, Math.abs(dot(f, up)) > 0.999 ? [0, 0, -1] : up), [1, 0, 0]), u = cross(r, f), k = 1 / Math.tan(lens * Math.PI / 360), x = k / aspect;
  const [er, eu, ef] = [-dot(r, eye), -dot(u, eye), -dot(f, eye)];
  return [x * r[0], k * u[0], 0, f[0], x * r[1], k * u[1], 0, f[1], x * r[2], k * u[2], 0, f[2], x * er, k * eu, near, ef];
}
/** Where a place lies in such a view: across and down, 0 to 1, or null behind the eye. */
export function seenAt(m, p) {
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 1e-6) return null;
  return [(1 + (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) / 2, (1 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) / 2];
}
