// The studio of orc pose: which figure stands in which field, from which side, with which lines over it, and the curves below. The page (page.js) and the sheets that orc writes
// both draw through this.
import { Draw, LineList, WALL } from './draw.js';
import { CURVES, measured, reach, scaleOf } from './measure.js';
import { model } from './model.js';
import { add, both, cross, placed, point, seenAt, sub, times, unit, view, wayOf } from './space.js';

/** The ten sides: a name, and how far round he is seen, in degrees to his left. */
export const SIDES = { front: 0, 'front left': 45, left: 90, 'back left': 135, back: 180, 'back right': 225, right: 270, 'front right': 315, above: null, low: null };
export const LEFT = '#4cc9f0', RIGHT = '#f72585', MIDDLE = '#ffd166';
export const LENS = 20;
const DOWN = [90, 220, 120, 255], UP = [255, 160, 60, 255];
/** So high is a row below the curves, in points. */
export const ROW = 15;
/** The parts of its making that move the hips, each in its colour. */
const STAGE = { clips: '#8d99ae', 'limbs over it': '#adb5bd', 'what is left of a cut': '#90be6d', 'low in the knees': '#ff6b6b', 'hips turned to the way': '#c77dff', leans: '#b5e48c', 'feet of the clip on the ground': '#f4a261', 'down for a short leg': '#4cc9f0', 'tipped about the hips, and down for a short leg': '#4cc9f0', 'what he did before goes': '#90be6d' };
/** How many steps lie between two of the last poses. */
export const GAP = 5;
const sideOf = (name) => (/(^|[._\- ])l($|[._\- ])|left/i.test(name) ? LEFT : /(^|[._\- ])r($|[._\- ])|right/i.test(name) ? RIGHT : MIDDLE);

export const PLAIN = { bones: false, axes: false, feet: true, path: false, ghosts: 0, skin: true, held: true, clip: false, lines: true };

/** From where a side is seen: { eye, at, up }. `feet`: where he stands, `tall` his height; `aspect` of the field. */
export function camera(side, feet, yaw, tall, aspect, { zoom = 1, aim = 0.5 } = {}) {
  const half = tall * 0.60 / zoom, far = Math.max(half, half * 0.72 / aspect) / Math.tan(LENS * Math.PI / 360), at = [feet[0], feet[1] + tall * aim, feet[2]];
  if (side === 'above') return { eye: add(at, [0, far, 0]), at, up: wayOf(yaw) };
  if (side === 'low') return { eye: add([feet[0], feet[1] + tall * 0.10, feet[2]], times(wayOf(yaw + Math.PI * 0.75), far)), at: add(feet, [0, tall * 0.42, 0]), up: [0, 1, 0] };
  const way = typeof side === 'number' ? side : SIDES[side] * Math.PI / 180;
  return { eye: add(at, add(times(wayOf(yaw + way), far), [0, far * 0.10, 0])), at, up: [0, 1, 0] };
}

/** Joints after one more move, or as they are. */
function moved(m, joints) {
  if (!m) return joints;
  const out = new Float32Array(joints.length);
  for (let q = 0; q < out.length; q += 12) both(m, 0, joints, q, out, q);
  return out;
}
/** So many models stay on the card. */
const MODELS = 16;
export class Studio {
  /** `take` as take.js opens it. `bring(file)`: the bytes of a model. */
  constructor(device, format, take, bring) { Object.assign(this, { device, format, bring, draw: new Draw(device, format), known: new Map() }); this.looksAt(take); }
  looksAt(take) { Object.assign(this, { take, curves: take.figures.map((f) => measured(f)), leads: [0, 1].map((set) => take.figures.findIndex((f) => (f.set ?? 0) === set)).filter((k) => k >= 0) }); }
  /** Everything that is ever seen of a take comes onto the card. What another one had and this one hasn't goes when there is too much of it. */
  async load(take = this.take) {
    const files = new Set(take.figures.flatMap((f) => [f.file, ...f.held.map((h) => h.file)]).filter(Boolean));
    await Promise.all([...files].map(async (file) => { if (this.known.has(file)) return; const m = model(await this.bring(file)); this.known.set(file, m); await this.draw.add(file, m); }));
    for (const file of this.known.keys()) if (this.known.size > MODELS && !files.has(file)) { this.known.delete(file); this.draw.drop(file); }
  }
  /** Another take in the same studio: shown once all of it is there. */
  async change(take) { await this.load(take); this.looksAt(take); }
  /** Who the picture of a set is about: 0 the first version, 1 the other one. */
  lead(set = 0) { return this.take.figures[this.leads[set] ?? 0]; }
  /** What brings the other version onto the place of the first at a step, when both are shown in one: its feet on his feet, looking the same way. */
  onto(f, i, over) {
    if (!over || !(f.set ?? 0)) return null;
    const a = this.lead(0), b = this.lead(1), turn = a.yaw(i) - b.yaw(i), [c, s] = [Math.cos(turn), Math.sin(turn)], [p, q] = [a.feet(i), b.feet(i)];
    return [c, 0, s, p[0] - c * q[0] - s * q[2], 0, 1, 0, p[1] - q[1], -s, 0, c, p[2] + s * q[0] - c * q[2]];
  }
  /** How close one may go so that the figures stay whole in a field of this shape at these steps: 1 for one that stands, less for long strides and for others beside him. */
  fits(frames, aspect) {
    const need = this.lead().tall * 0.60, wide = this.leads.map((_, set) => reach(this.take.figures.filter((f) => (f.set ?? 0) === set), frames));
    return need / Math.max(need, (Math.max(...wide) + this.lead().tall * 0.10) / aspect);
  }

  /** What stands in a field at step `i`, as bodies: the figures, what they hold, their last poses and their clip. Gives their numbers in `bodies`. */
  stand(i, set, show, bodies, made) {
    const key = `${i} ${set}`;
    if (made.has(key)) return made.get(key);
    const out = [];
    for (const f of this.take.figures) {
      if (!f.there(i) || !f.file || (set !== null && (f.set ?? 0) !== set)) continue;
      const m = this.onto(f, i, set === null), high = (m ? this.lead(0) : f).feet(i)[1], put = (b) => { out.push(bodies.length); bodies.push({ high, at: 0, ...b }); }, ghost = (joints, tint) => put({ model: f.file, joints: moved(m, joints), ghost: true, shadow: false, tint });
      // laid over the first one, the other version is only hinted at
      if (show.skin && m) ghost(f.joints(i), [1.0, 0.55, 0.3, 0.6]);
      else if (show.skin) put({ model: f.file, joints: f.joints(i), plain: f.plain });
      else ghost(f.joints(i), [0.75, 0.78, 0.82, 0.16]);
      if (show.held && show.skin && !m) for (const h of f.holds(i)) if (h.file) put({ model: h.file, joints: placed(h.at, h.turn, h.size), plain: f.plain });
      for (let k = show.ghosts; k > 0; k--) if (f.there(i - k * GAP)) ghost(f.joints(i - k * GAP), [0.45, 0.65, 0.95, 0.42 * (1 - (k - 1) / (show.ghosts + 1))]);
      if (show.clip && f.clip(i)) ghost(f.joints(i, true), [1.0, 0.72, 0.25, 0.5]);
    }
    made.set(key, out);
    return out;
  }

  /** The lines of a field: bones, axes, feet, ways and heights. `right`: to the right of the picture, in the world. */
  lines(i, set, show, list, right) {
    for (const f of this.take.figures) {
      if (!f.there(i) || (set !== null && (f.set ?? 0) !== set)) continue;
      const m = this.onto(f, i, set === null), on = (p) => (m ? point(m, 0, p) : p), r = f.roles, at = (k, n = i, raw = false) => on(f.joint(n, k, raw)), feet = on(f.feet(i)), size = f.tall / 1.8;
      if (show.bones || !f.file) {
        f.nodes.forEach((n, k) => { if (n.parent >= 0 && f.bony[k]) list.add(at(n.parent), at(k), m ? '#ff8c4d' : sideOf(n.name), f.file ? 2.4 : 5, f.file ? 1.6 : 3); });
        if (show.clip) f.nodes.forEach((n, k) => { if (n.parent >= 0 && f.bony[k]) list.add(at(n.parent, i, true), at(k, i, true), [255, 184, 64, 190], 1.2); });
      }
      if (show.axes) for (const k of new Set(Object.values(r))) {
        const j = f.joints(i), q = k * 12, from = at(k);
        for (const [c, colour] of [[0, '#ff5050'], [1, '#60e060'], [2, '#5090ff']]) list.add(from, add(from, times(unit([j[q + c], j[q + 4 + c], j[q + 8 + c]]), 0.075 * size)), colour, 1.8);
      }
      const legs = f.legs(i);
      if (show.feet && legs && legs.much > 0.02) for (const s of ['left', 'right']) {
        const t = legs[s], up = unit(t.up), a = unit(cross(up, [0, 0, 1]), [1, 0, 0]), b = cross(up, a), c = t.beat <= 1 ? DOWN : UP, mid = add(on(t.at), times(up, 0.006)), toe = r[s === 'left' ? 'toeL' : 'toeR'] ?? r[s === 'left' ? 'heelL' : 'heelR'];
        for (let n = 0; n < 12; n++) { const p = (x) => add(mid, add(times(a, Math.cos(x) * 0.06 * size), times(b, Math.sin(x) * 0.06 * size))), q = n * Math.PI / 6; list.add(p(q), p(q + Math.PI / 6), c, 1.6); }
        if (toe !== undefined) list.add(mid, at(toe), c, 1);
      }
      // where the game has him whose recordings lead his body, and how far that is
      const w = show.feet && f.walker(i);
      if (w) {
        const mid = add(on(w), [0, 0.01, 0]), p = (x, far) => add(mid, [Math.cos(x) * far * size, 0, Math.sin(x) * far * size]);
        for (let n = 0; n < 16; n++) list.add(p(n * Math.PI / 8, 0.11), p((n + 1) * Math.PI / 8, 0.11), MIDDLE, 1.8);
        for (const x of [0, Math.PI / 2]) list.add(p(x, 0.05), p(x + Math.PI, 0.05), MIDDLE, 1.8);
        list.add(mid, add(feet, [0, 0.01, 0]), MIDDLE, 1.2);
      }
      if (show.path) {
        const way = (k, colour, wide) => { for (let n = Math.max(1, i - 60); n <= Math.min(f.frames - 1, i + 45); n++) if (f.there(n) && f.there(n - 1)) { const near = n <= i; list.add(at(k, n - 1), at(k, n), [...[1, 3, 5].map((c) => parseInt(colour.slice(c, c + 2), 16)), near ? 230 : 80], near ? wide : 1); } };
        for (const [k, colour, wide] of [['hips', MIDDLE, 2.2], ['handL', LEFT, 1.3], ['handR', RIGHT, 1.3], ['toeL', LEFT, 1.3], ['toeR', RIGHT, 1.3]]) if (r[k] !== undefined) way(r[k], colour, wide);
      }
      if (show.lines && f.stands > 0 && right) {
        // how high the hips are when he stands, and how high they are now
        const high = add(feet, [0, f.stands, 0]), hips = at(r.hips);
        for (let n = -4; n < 4; n++) list.add(add(high, times(right, (n + 0.15) * 0.115 * size)), add(high, times(right, (n + 0.75) * 0.115 * size)), [255, 255, 255, 120], 1);
        const edge = add([feet[0], hips[1], feet[2]], times(right, 0.46 * size));
        list.add(edge, add(edge, times(right, 0.10 * size)), MIDDLE, 3);
      }
    }
  }

  /**
   * Fields of one picture. `fields`: [{ i, side, field: [x, y, w, h], zoom?, eye?, at? }]. Draws into `target` and gives for each field how it is seen: { to, i, side, field }.
   */
  render(target, width, height, fields, show) {
    const bodies = [], made = new Map(), lines = new LineList(), cells = [], out = [];
    for (const f of fields) {
      const set = f.set === undefined ? 0 : f.set, lead = this.lead(set ?? 0), [, , w, h] = f.field, feet = lead.feet(f.i), c = f.eye ? { eye: f.eye, at: f.at, up: [0, 1, 0] } : camera(f.side, f.centre ?? feet, lead.yaw(f.i), lead.tall, w / h, f), to = view(c.eye, c.at, f.lens ?? LENS, w / h, 0.05, c.up);
      const from = lines.many, right = f.side === 'above' ? null : unit(cross(unit(sub(c.at, c.eye)), [0, 1, 0]), [1, 0, 0]);
      this.lines(f.i, set, show, lines, right);
      cells.push({ field: f.field, to, eye: c.eye, ground: feet, thick: f.thick ?? 1, bodies: this.stand(f.i, set, show, bodies, made), lines: [from, lines.many] });
      out.push({ ...f, to, right });
    }
    this.draw.render(target, width, height, { bodies, cells, lines });
    return out;
  }

  /** Fields drawn onto a canvas: { canvas, seen }. */
  async picture(fields, width, tall, show) {
    const { device } = this, size = [width, tall], target = device.createTexture({ size, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }), seen = this.render(target, width, tall, fields, show);
    const row = Math.ceil(width * 4 / 256) * 256, back = device.createBuffer({ size: row * tall, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), work = device.createCommandEncoder();
    work.copyTextureToBuffer({ texture: target }, { buffer: back, bytesPerRow: row }, size);
    device.queue.submit([work.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const all = new Uint8Array(back.getMappedRange()), image = new ImageData(width, tall), canvas = new OffscreenCanvas(width, tall);
    for (let y = 0; y < tall; y++) image.data.set(all.subarray(y * row, y * row + width * 4), y * width * 4);
    back.destroy();
    target.destroy();
    canvas.getContext('2d').putImageData(image, 0, 0);
    return { canvas, seen };
  }

  /** The height of the hips beside its mark, and whatever else is written into a field. */
  label(g, seen, show, { name = true, small = false } = {}) {
    const [x, y, w, h] = seen.field, k = this.leads[seen.set ?? 0] ?? 0, f = this.take.figures[k], m = this.curves[k], at = (p) => { const s = seenAt(seen.to, p); return s && [x + s[0] * w, y + s[1] * h]; };
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.font = `${small ? 11 : 13}px system-ui, "Segoe UI", sans-serif`;
    g.textBaseline = 'top';
    if (name) { const text = name === true ? seen.side : name; g.fillStyle = '#0b0d1299'; g.fillRect(x, y, g.measureText(text).width + 10, small ? 16 : 19); g.fillStyle = '#e8ecf2'; g.fillText(text, x + 5, y + 3); }
    if (show.lines && f.there(seen.i) && m.hips[seen.i] !== null && seen.right) {
      const size = f.tall / 1.8, feet = f.feet(seen.i), hips = f.joint(seen.i, f.roles.hips), p = at(add([feet[0], hips[1], feet[2]], times(seen.right, 0.58 * size)));
      if (p) { const v = m.hips[seen.i]; g.textBaseline = 'middle'; g.fillStyle = v < 80 ? '#ff6b6b' : v < 90 ? '#ffb347' : '#d6dce6'; const text = `${Math.round(v)}%`; g.fillText(text, Math.min(p[0], x + w - g.measureText(text).width - 3), p[1]); }
    }
    g.restore();
  }

  /** What goes on meanwhile, in rows below the curves: which clip leads, and what the game says of itself. [{ name, spans: [[i, text], ..] }], each until the next one. */
  rows(from, to) {
    const key = `${from} ${to}`;
    if (this.kept?.take === this.take && this.kept.key === key) return this.kept.rows;
    const f = this.lead(0), clips = [];
    for (let i = from; i <= to; i++) { const name = f.clip(i)?.name ?? ''; if (clips.at(-1)?.[1] !== name) clips.push([i, name]); }
    const rows = [...(clips.length > 1 ? [{ name: 'clip', spans: clips }] : []), ...(this.take.said ?? []).filter(({ spans }) => spans.some(([i]) => i > from && i <= to))];
    this.kept = { take: this.take, key, rows };
    return rows;
  }

  /** The curves, each in a lane of its own, and below them the rows, `most` of them: `shown`: the steps that are marked; `from` and `to`: the steps there are to see. `traces`: lanes of orc trace. */
  lanes(g, [x, y, w, h], { from, to, shown = [], keys = ['hips', 'knees', 'lean', 'speed', 'down'], now = null, most = Infinity }) {
    const { making } = this.take;
    if (making) keys = keys.toSpliced(keys.indexOf('hips') + 1, 0, 'making');
    if (this.leads.some((k) => this.curves[k].apart.slice(from, to + 1).some((v) => v !== null))) keys = keys.toSpliced(keys.indexOf('speed') + 1, 0, 'apart');
    // the height of the hips says most, so it has the highest lane
    const WEIGHT = { hips: 2.4, making: 2.4, knees: 1.5, elbows: 1.2, lean: 1, speed: 0.9, apart: 0.9, down: 1.3 }, whole = keys.reduce((n, k) => n + WEIGHT[k], 0), rows = this.rows(from, to).slice(0, most), deep_ = h;
    h -= rows.length * ROW;
    const all = this.leads.map((k) => this.curves[k]), m = all[0], left = 100, wide = w - left - 8, at = (i) => x + left + (to > from ? (i - from) / (to - from) : 0.5) * wide, font = 'system-ui, "Segoe UI", sans-serif';
    g.save();
    g.fillStyle = '#12151b'; g.fillRect(x, y, w, h);
    const lane = { hips: { of: ['hips', 'clipHips'], lo: 55, hi: 105, marks: [60, 70, 80, 90, 100] }, knees: { of: ['kneeL', 'kneeR'], lo: 0, hi: 130, marks: [45, 90] }, elbows: { of: ['elbowL', 'elbowR'], lo: 0, hi: 140, marks: [45, 90] }, lean: { of: ['lean', 'clipLean'], lo: -20, hi: 50, marks: [0, 25] }, speed: { of: ['speed'], lo: 0, hi: 7, marks: [2, 4, 6] }, apart: { of: ['apart'], lo: 0, hi: 42, marks: [20, 40] } };
    let top = y, high = 0;
    keys.forEach((key, k) => {
      top += high;
      high = h * WEIGHT[key] / whole;
      const l = lane[key] && scaleOf(key, lane[key], all.flatMap((c) => lane[key].of.flatMap((n) => c[n].slice(from, to + 1))));
      g.fillStyle = k % 2 ? '#171b22' : '#1b2028'; g.fillRect(x, top, w, high);
      g.font = `11px ${font}`; g.textBaseline = 'middle';
      if (key === 'making') {
        // what each part took from the height of the hips hangs down from the line, and what it gave stands on it
        const names = Object.keys(making.names).filter((n) => STAGE[n]), few = names.filter((n) => making.steps.slice(from, to + 1).some((s) => Math.abs(s?.by[n] ?? 0) >= 1)), deep = Math.max(10, ...making.steps.slice(from, to + 1).map((s) => -Object.values(s?.by ?? {}).filter((v) => v < 0).reduce((a, b) => a + b, 0))), tall = Math.max(3, ...making.steps.slice(from, to + 1).map((s) => Object.values(s?.by ?? {}).filter((v) => v > 0).reduce((a, b) => a + b, 0))), one = (high - 8) / (deep + tall), zero = top + 4 + tall * one;
        for (let i = from; i <= to; i++) {
          let [down, up] = [0, 0];
          const a = Math.max(x + left, at(i - 0.5)), b = Math.min(x + w - 8, at(i + 0.5));
          for (const n of few) { const v = making.steps[i]?.by[n] ?? 0; if (!v) continue; g.fillStyle = STAGE[n]; if (v < 0) { g.fillRect(a, zero + down * one, Math.max(1, b - a + 0.3), -v * one); down -= v; } else { g.fillRect(a, zero - (up + v) * one, Math.max(1, b - a + 0.3), v * one); up += v; } }
        }
        g.fillStyle = '#ffffff40'; g.fillRect(x + left, zero, wide, 1);
        g.fillStyle = '#8a93a3'; const apart = [5, 10, 20, 50].find((v) => v * one >= 11) ?? 50; for (let v = apart; v <= deep; v += apart) { const t = `-${v}`; g.fillRect(x + left, zero + v * one, wide, 0.5); g.fillText(t, x + left - 4 - g.measureText(t).width, zero + v * one); }
        g.fillStyle = '#d6dce6'; g.fillText('what did it', x + 6, top + 10); g.fillStyle = '#8a93a3'; g.fillText('cm of hips', x + 6, top + 24);
        let right = x + w - 14;
        for (const n of few.toReversed()) { const t = n; right -= g.measureText(t).width; g.fillStyle = '#12151bcc'; g.fillRect(right - 15, top + high - 16, g.measureText(t).width + 20, 14); g.fillStyle = STAGE[n]; g.fillRect(right - 12, top + high - 13, 8, 8); g.fillStyle = '#d6dce6'; g.fillText(t, right, top + high - 9); right -= 26; }
        return;
      }
      if (key === 'down') {
        for (const [n, s] of ['L', 'R'].entries()) {
          const q = top + high * (n ? 0.56 : 0.12), tall = high * 0.32 / all.length;
          g.fillStyle = n ? RIGHT : LEFT;
          all.forEach((c, v) => { g.globalAlpha = v ? 0.5 : 1; for (let i = from; i <= to; i++) if (c.down[s][i]) { const a = Math.max(x + left, at(i - 0.5)); g.fillRect(a, q + v * tall, Math.max(1, Math.min(x + w - 8, at(i + 0.5)) - a + 0.5), tall * 0.9); } });
          g.globalAlpha = 1;
          g.fillText(n ? 'right foot down' : 'left foot down', x + 6, q + high * 0.16);
        }
        return;
      }
      const put = (v) => top + high - 3 - Math.max(0, Math.min(1, (v - l.lo) / (l.hi - l.lo))) * (high - 6), name = l.of.map((n) => CURVES.find((c) => c.key === n));
      g.strokeStyle = '#ffffff14'; g.fillStyle = '#8a93a3';
      for (const v of l.marks) { g.beginPath(); g.moveTo(x + left, put(v)); g.lineTo(x + w - 8, put(v)); g.stroke(); if (high > 34) { const t = `${v}`; g.fillText(t, x + left - 4 - g.measureText(t).width, put(v)); } }
      name.forEach((c, n) => { g.fillStyle = c.colour; g.fillText(`${c.name} ${n === name.length - 1 ? c.unit : ''}`, x + 6, top + high / 2 + (name.length > 1 ? (n * 2 - 1) * Math.min(8, high * 0.22) : 0), left - 26); });
      // the other version is thin and pale behind the first
      for (const [m, c] of all.toReversed().flatMap((m) => name.map((c) => [m, c]))) {
        const other = m !== all[0];
        const alone = /^clip/.test(c.key);
        if (other && alone) continue;
        g.globalAlpha = other ? 0.5 : 1;
        g.strokeStyle = c.colour; g.lineWidth = alone ? 1 : 1.7; g.setLineDash(alone ? [4, 3] : []); g.beginPath();
        let pen = false;
        for (let i = from; i <= to; i++) { const v = m[c.key][i]; if (v === null || v === undefined) { pen = false; continue; } if (pen) g.lineTo(at(i), put(v)); else g.moveTo(at(i), put(v)); pen = true; }
        g.stroke(); g.setLineDash([]); g.lineWidth = 1; g.globalAlpha = 1;
      }
    });
    rows.forEach(({ name, spans }, k) => {
      const q = y + h + k * ROW, end = x + w - 8;
      g.fillStyle = (keys.length + k) % 2 ? '#171b22' : '#1b2028'; g.fillRect(x, q, w, ROW);
      g.font = `11px ${font}`; g.textBaseline = 'middle'; g.fillStyle = '#8a93a3'; g.fillText(name, x + 6, q + ROW / 2 + 0.5, left - 12);
      spans.forEach(([i, v], n) => {
        const a = Math.max(x + left, at(i - 0.5)), b = Math.min(end, at((spans[n + 1]?.[0] ?? to + 1) - 0.5));
        if (v === '' || v === false || b <= a) return;
        g.fillStyle = v === true ? '#ffd166b0' : n % 2 ? '#2f3b52' : '#3b4a66'; g.fillRect(a, q + 1, Math.max(1, b - a - 0.5), ROW - 2);
        if (v === true || b - a < 12) return;
        g.save(); g.beginPath(); g.rect(a, q, b - a - 1, ROW); g.clip(); g.fillStyle = '#e8ecf2'; g.fillText(`${v}`, a + 3, q + ROW / 2 + 0.5); g.restore();
      });
    });
    h = deep_;
    // seconds and steps along the top, and the moments that are shown
    g.fillStyle = '#aeb6c4'; g.textBaseline = 'top'; g.font = `10px ${font}`;
    const every = [1, 2, 5, 10, 20, 30, 60, 120, 300, 600].find((n) => (to - from) / n <= 16) ?? 1200;
    for (let i = Math.ceil((from + this.take.first) / every) * every - this.take.first; i <= to; i += every) { g.fillStyle = '#ffffff10'; g.fillRect(at(i), y, 1, h); g.fillStyle = '#8a93a3'; g.fillText(`${i + this.take.first}`, at(i) + 2, y + 1); }
    for (const i of shown) { g.fillStyle = '#ffffff55'; g.fillRect(at(i), y, 1, h); }
    if (now !== null) { g.fillStyle = '#fff'; g.fillRect(at(now) - 0.5, y, 2, h); }
    g.restore();
    return { at: (px) => Math.round(from + (px - x - left) / wide * (to - from)) };
  }

  /** One sentence about a step. */
  words(i, set = 0) {
    const f = this.lead(set), m = this.curves[this.leads[set] ?? 0], c = f.clip(i), step = i + this.take.first, n = (v, d = 0) => (v === null || v === undefined ? '–' : v.toFixed(d));
    return `step ${step} (${(step / 60).toFixed(2)} s)  ${c ? `${c.name} at ${c.second.toFixed(2)} s${c.share < 0.995 ? ` (${Math.round(c.share * 100)}%)` : ''}` : 'no clip'}   hips ${n(m.hips[i])}% of standing (${n(m.hips[i] === null ? null : m.hips[i] / 100 * f.stands, 2)} m), in the clip ${n(m.clipHips[i])}%   knees ${n(m.kneeL[i])}° ${n(m.kneeR[i])}°   lowest knee ${n(m.low[i], 2)} m   trunk ${n(m.lean[i])}°, in the clip ${n(m.clipLean[i])}°   ${n(m.speed[i], 1)} m/s`;
  }
  /** What leads him at a step, or nothing. */
  led(i, set = 0) { return this.lead(set).led?.[i] ?? ''; }
}
export { WALL };
