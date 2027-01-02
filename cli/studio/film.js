// A figure beside a film of somebody else, each moment of the one beside the same moment of the other: first as fast as it was, then once more slowly. Draws both, codes them, and makes a
// sheet of some moments for whoever can't watch a film.
import { camera, LENS, PLAIN } from './scene.js';
import { seenAt, view } from './space.js';

const FONT = 'system-ui, "Segoe UI", sans-serif', GAP = 8, even = (x) => Math.round(x / 2) * 2, SOFT = 15;

/** Where a camera goes that follows somebody softly: the middle of where he is in a quarter of a second before and after. So it neither shakes nor loses him. */
export function following(f, from, many) {
  const at = (i) => { for (let d = 0; d < f.frames; d++) for (const k of [i - d, i + d]) if (f.there(k)) return f.feet(k); return [0, 0, 0]; };
  return Array.from({ length: many }, (_, k) => {
    const sum = [0, 0, 0];
    let all = 0;
    for (let d = -SOFT; d <= SOFT; d++) { const much = 1 + Math.cos(Math.PI * d / (SOFT + 1)), p = at(Math.max(0, Math.min(f.frames - 1, from + k + d))); all += much; for (const n of [0, 1, 2]) sum[n] += p[n] * much; }
    return sum.map((x) => x / all);
  });
}

/** How close the camera may go so that nobody leaves the picture at any of these moments, and not closer than one likes to see somebody go. */
function closeness({ f, yaw, way }, side, from, shape) {
  let far = 0;
  for (let k = 0; k < way.length; k += 3) if (f.there(from + k)) {
    const c = camera(side, way[k], yaw, f.tall, shape, { zoom: 1 }), m = view(c.eye, c.at, LENS, shape, 0.05, c.up);
    for (const [n, yes] of f.bony.entries()) if (yes) { const p = seenAt(m, f.joint(from + k, n)); if (p) far = Math.max(far, Math.abs(p[0] - 0.5) * 2, Math.abs(p[1] - 0.5) * 2); }
  }
  return Math.min(0.88, 0.90 / Math.max(0.1, far));
}

async function opened(url) {
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'auto';
  await new Promise((done, fail) => { v.onloadeddata = done; v.onerror = () => fail(Error(v.error?.message || 'this browser doesn\'t know the kind of film')); v.src = url; });
  return v;
}
/** The film stands at a second, and its picture is up: that comes a little after the browser says that it is there, and much later on a busy computer. A little behind the second, or the
 *  picture before would be taken for the one that begins there. */
const standsAt = (v, second) => new Promise((done, fail) => {
  let there = false, up = false;
  const over = () => { if (there && up) done(); };
  v.requestVideoFrameCallback(() => { up = true; over(); });
  v.onseeked = () => { there = true; over(); setTimeout(done, 5000); };
  v.onerror = () => fail(Error(v.error?.message || 'the film can\'t be read there'));
  v.currentTime = Math.max(0, Math.min(v.duration - 0.001, second + 0.0005));
});

/** Codes pictures of a size, and gives { add(canvas, seconds, key), end() }. */
function coder(width, height, rate) {
  const out = [];
  let wrong = null;
  const c = new VideoEncoder({ output: (chunk, about) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); const colour = about?.decoderConfig?.colorSpace; out.push({ at: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key', data: btoa(s), ...(colour && { colour: colour.toJSON?.() ?? colour }) }); }, error: (e) => { wrong = e.message; } });
  c.configure({ codec: 'vp8', width, height, bitrate: Math.max(2e6, width * height * rate * 0.16), framerate: rate });
  return {
    async add(canvas, seconds, key) {
      while (c.encodeQueueSize > 6 && !wrong) await new Promise((done) => { setTimeout(done, 4); });
      if (wrong) throw Error(wrong);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(seconds * 1e6) });
      c.encode(frame, { keyFrame: key });
      frame.close();
    },
    async end() { await c.flush(); if (wrong) throw Error(wrong); return out; },
  };
}

/**
 * `at`: the frame of the take that belongs to `second` of the film, and `many` pictures from there on, sixty a second. `crop`: [x, y, width, height] of the film, or all of it. `slow`: after
 * that once more so many times as slow, or not with 1. `columns`: so many moments on the sheet.
 */
export async function film(studio, { url, name, at, second, many, crop = null, high = 720, side, slow = 3, columns = 10, title, show = {} }) {
  const v = await opened(url).catch((e) => ({ wrong: e.message }));
  if (v.wrong) return { unread: v.wrong };
  const whole = { wide: v.videoWidth, high: v.videoHeight, long: v.duration }, [cx, cy, cw, ch] = crop ?? [0, 0, whole.wide, whole.high];
  if (cx + cw > whole.wide || cy + ch > whole.high || !(cw > 7 && ch > 7)) return { ...whole, outside: true };
  if (!(second < whole.long)) return { ...whole, late: true };
  many = Math.min(many, Math.ceil((whole.long - second) * 60));
  // as large as asked for, and no wider than a screen
  const sets = studio.leads.map((_, k) => k), shape = Math.max(0.62, cw / ch), together = cw / ch + sets.length * shape;
  high = even(Math.min(high, (1920 - sets.length * GAP) / together));
  const wide = even(high * cw / ch), own = even(high * shape), width = even(wide + sets.length * (own + GAP)), paper = new OffscreenCanvas(width, high), g = paper.getContext('2d');
  const views = sets.map((set) => { const f = studio.lead(set); return { f, yaw: f.yaw(at), way: following(f, at, many) }; }), zoom = Math.min(...views.map((v) => closeness(v, side, at, own / high)));
  const fast = coder(width, high, 60), slowly = slow > 1 ? coder(width, high, 60 / slow) : null, rows = 1 + sets.length, small = 300, cells = [wide, ...sets.map(() => own)].map((w) => Math.round(w * small / high)), column = Math.max(...cells) + 4;
  columns = Math.min(columns, many);
  const sheet = new OffscreenCanvas(columns * column, 46 + rows * (small + 4)), s = sheet.getContext('2d'), shown = Array.from({ length: columns }, (_, n) => (columns > 1 ? Math.round(n * (many - 1) / (columns - 1)) : 0));
  s.fillStyle = '#12151b';
  s.fillRect(0, 0, sheet.width, sheet.height);
  const says = (c, text, x, y, size, colour = '#fff') => { c.font = `600 ${size}px ${FONT}`; c.textBaseline = 'top'; c.lineWidth = size / 5; c.strokeStyle = '#000c'; c.lineJoin = 'round'; c.strokeText(text, x, y); c.fillStyle = colour; c.fillText(text, x, y); };
  for (let k = 0; k < many; k++) {
    const i = at + k, t = second + k / 60;
    await standsAt(v, t);
    const fields = views.map(({ f, yaw, way }, set) => { const c = camera(side, way[k], yaw, f.tall, own / high, { zoom }); return { i: Math.min(i, f.frames - 1), side, set, field: [set * (own + GAP), 0, own, high], eye: c.eye, at: c.at, thick: 1 }; });
    const { canvas } = await studio.picture(fields, sets.length * (own + GAP) - GAP, high, { ...PLAIN, lines: false, feet: false, ...show });
    g.fillStyle = '#12151b';
    g.fillRect(0, 0, width, high);
    g.drawImage(v, cx, cy, cw, ch, 0, 0, wide, high);
    g.drawImage(canvas, wide + GAP, 0);
    const big = Math.max(13, Math.round(high / 38)), lines = (x, set) => { const f = views[set].f, c = f.clip(i), step = i + studio.take.first; says(g, `step ${step}, ${(step / 60).toFixed(2)} s`, x, 8, big); if (c) says(g, `${c.name} ${c.second.toFixed(2)} s`, x, 12 + big, Math.round(big * 0.8), '#ffd166'); if (sets.length > 1) says(g, f.label, x, high - big - 12, big); };
    says(g, `${name}   ${t.toFixed(2)} s`, 10, 8, big);
    for (const set of sets) lines(wide + GAP + set * (own + GAP) + 10, set);
    await fast.add(paper, k / 60, k % 120 === 0);
    if (slowly) { says(g, `1/${slow}`, width - big * 2.6, high - big - 12, big); await slowly.add(paper, k * slow / 60, k % 60 === 0); }
    shown.forEach((n, c) => {
      if (n !== k) return;
      const x = c * column;
      s.drawImage(v, cx, cy, cw, ch, x, 46, cells[0], small);
      for (const set of sets) s.drawImage(canvas, set * (own + GAP), 0, own, high, x, 46 + (set + 1) * (small + 4), cells[set + 1], small);
      const step = i + studio.take.first, clip = views[0].f.clip(i);
      says(s, `${t.toFixed(2)} s | step ${step}`, x + 3, 26, 12, '#c9d1de');
      if (clip) says(s, `${clip.name} ${clip.second.toFixed(2)}`, x + 4, 46 + rows * (small + 4) - 20, 10, '#ffd166');
    });
  }
  says(s, `${name}, and below it ${title}`, 6, 4, 14);
  const long = many / 60, first = await fast.end(), then = (await slowly?.end() ?? []).map((p) => ({ ...p, at: p.at + Math.round(long * 1000) })), bytes = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let png = '';
  for (let i = 0; i < bytes.length; i += 32768) png += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { ...whole, pictures: [...first, ...then], width, height: high, seconds: long * (slowly ? 1 + slow : 1), many, sheet: btoa(png), sheetSize: [sheet.width, sheet.height] };
}
