// What a picture is like in numbers that a person understands, and what changed between two of the same view: how fine its edges are, how bright it is, its hue, whether leaves, grass or cloth
// melted into lumps, and which outlines of large things are gone or new. Plain arrays of bytes, no browser.

/** A field is so wide and high, in points. Numbers belong to fields, so that what changed has a place. */
export const FIELD = 32;
/** Finer than this nobody misses: in steps of brightness out of 255. */
const FAINT = 1.2;
/** The outlines of large things are looked at in every so many points. Each is as strong as the brightness changes there over a dozen points, for how bright it is. */
const EVERY = 4, STRONG = 0.16;

/** The mean over a square of 2r + 1 points round each point. */
function soft(from, width, height, r) {
  const mid = new Float32Array(from.length), out = new Float32Array(from.length), n = 2 * r + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += from[row + Math.max(0, Math.min(width - 1, x))];
    for (let x = 0; x < width; x++) { mid[row + x] = sum / n; sum += from[row + Math.min(width - 1, x + r + 1)] - from[row + Math.max(0, x - r)]; }
  }
  const sums = new Float32Array(width);
  for (let y = -r; y <= r; y++) { const row = Math.max(0, Math.min(height - 1, y)) * width; for (let x = 0; x < width; x++) sums[x] += mid[row + x]; }
  for (let y = 0; y < height; y++) {
    const row = y * width, next = Math.min(height - 1, y + r + 1) * width, last = Math.max(0, y - r) * width;
    for (let x = 0; x < width; x++) { out[row + x] = sums[x] / n; sums[x] += mid[next + x] - mid[last + x]; }
  }
  return out;
}
/** The outlines of a softened picture: { lines, wide, high }. `round`: the same, softened further. */
function outlined(from, round, width, height) {
  const wide = Math.floor(width / EVERY), high = Math.floor(height / EVERY), lines = new Float32Array(wide * high);
  for (let y = 2; y < high - 2; y++) for (let x = 2; x < wide - 2; x++) { const i = (y * EVERY + 2) * width + x * EVERY + 2; lines[y * wide + x] = Math.hypot(from[i + 6] - from[i - 6], from[i + 6 * width] - from[i - 6 * width]) / (round[i] + 16); }
  return { lines, wide, high };
}
/** The strongest outline within eight points of each place: a thing that moved by less has not gone. */
function nearby({ lines, wide, high }) {
  const along = new Float32Array(lines.length), out = new Float32Array(lines.length);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) for (let u = Math.max(0, x - 2); u <= Math.min(wide - 1, x + 2); u++) along[y * wide + x] = Math.max(along[y * wide + x], lines[y * wide + u]);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) for (let v = Math.max(0, y - 2); v <= Math.min(high - 1, y + 2); v++) out[y * wide + x] = Math.max(out[y * wide + x], along[v * wide + x]);
  return out;
}
const linear = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
/** Lightness 0 to 100, green to red, blue to yellow: equal steps look equally large. */
function lab(r, g, b) {
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** What a picture is like, field by field: { across, down, fine, middle, coarse, light, red, yellow }, and its `outlines`. `fine`: what changes from point to point, `coarse`: what changes over a dozen of them. */
export function looked({ data, width, height }) {
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const a = soft(grey, width, height, 1), b = soft(a, width, height, 3), c = soft(b, width, height, 8), across = Math.ceil(width / FIELD), down = Math.ceil(height / FIELD), many = across * down;
  const out = { across, down, width, height, outlines: outlined(b, c, width, height), ...Object.fromEntries(['fine', 'middle', 'coarse', 'light', 'red', 'yellow'].map((k) => [k, new Float32Array(many)])) }, sums = new Float32Array(many * 7);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, q = (Math.floor(y / FIELD) * across + Math.floor(x / FIELD)) * 7;
    sums[q] += 1;
    sums[q + 1] += Math.abs(grey[i] - a[i]);
    sums[q + 2] += Math.abs(a[i] - b[i]);
    sums[q + 3] += Math.abs(b[i] - c[i]);
    sums[q + 4] += linear[data[i * 4]];
    sums[q + 5] += linear[data[i * 4 + 1]];
    sums[q + 6] += linear[data[i * 4 + 2]];
  }
  for (let k = 0; k < many; k++) {
    const q = k * 7, n = sums[q], [light, red, yellow] = lab(sums[q + 4] / n, sums[q + 5] / n, sums[q + 6] / n);
    out.fine[k] = sums[q + 1] / n; out.middle[k] = sums[q + 2] / n; out.coarse[k] = sums[q + 3] / n;
    out.light[k] = light; out.red[k] = red; out.yellow[k] = yellow;
  }
  return out;
}
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
/** How rich in edges a field is for how bright it is: a darker evening has not lost its leaves. */
const rich = (p, k) => p.fine[k] / (p.light[k] + 8);

/** How much of the outlines of `a` is not in `b`, as a share, and in each field how many. */
function goneFrom(a, b) {
  const { lines, wide } = a.outlines, near = nearby(b.outlines), fields = new Float32Array(a.fine.length), each = FIELD / EVERY;
  let all = 0, gone = 0;
  for (let i = 0; i < lines.length; i++) if (lines[i] > STRONG) { all += 1; if (near[i] < lines[i] * 0.5) { gone += 1; fields[Math.floor(Math.floor(i / wide) / each) * a.across + Math.floor(i % wide / each)] += 1; } }
  return { share: all ? gone / all : 0, fields };
}

/** What changed from `a` to `b`, both of `looked`: { differs, fine, lumps, light, red, yellow, lost, won, gone, fresh, at, where }. Shares are of 1: `fine` -0.3 is a third less of fine edges, `lost`
 *  the share of the picture where detail went, `gone` and `fresh` the share of outlines that only one of them has. `at`: the part that changed most, [x, y, w, h] in points. */
export function changed(a, b) {
  const many = a.fine.length, far = new Float32Array(many), lost = new Uint8Array(many), won = new Uint8Array(many);
  let [fineA, fineB, lumpsA, lumpsB, had] = [0, 0, 0, 0, 0];
  for (let k = 0; k < many; k++) {
    far[k] = Math.hypot(a.light[k] - b.light[k], a.red[k] - b.red[k], a.yellow[k] - b.yellow[k]);
    fineA += a.fine[k]; fineB += b.fine[k];
    if (a.fine[k] < FAINT && b.fine[k] < FAINT) continue;
    had += 1;
    const ratio = (rich(b, k) + 0.01) / (rich(a, k) + 0.01), less = (b.fine[k] + 0.4) / (a.fine[k] + 0.4);
    lumpsA += (a.middle[k] + a.coarse[k]) / (a.fine[k] + 0.5); lumpsB += (b.middle[k] + b.coarse[k]) / (b.fine[k] + 0.5);
    // less for its brightness and less by itself: neither a darker place nor one that only got brighter
    if (ratio < 0.68 && less < 0.75) lost[k] = 1; else if (ratio > 1.47 && less > 1.33) won[k] = 1;
  }
  const gone = goneFrom(a, b), fresh = goneFrom(b, a);
  const weight = (k) => far[k] + lost[k] * 14 + won[k] * 6 + Math.abs(a.fine[k] - b.fine[k]) * 2 + (gone.fields[k] + fresh.fields[k]) * 0.3, count = (v) => v.reduce((n, x) => n + x, 0);
  // the part of some six by five fields in which most of it lies
  const [w, h] = [Math.min(a.across, 7), Math.min(a.down, 5)];
  let best = -1, at = [0, 0];
  for (let y = 0; y + h <= a.down; y++) for (let x = 0; x + w <= a.across; x++) { let sum = 0; for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) sum += weight(v * a.across + u); if (sum > best) { best = sum; at = [x, y]; } }
  const inside = (p) => { let sum = 0; for (let v = at[1]; v < at[1] + h; v++) for (let u = at[0]; u < at[0] + w; u++) sum += b[p][v * a.across + u] - a[p][v * a.across + u]; return sum / (w * h); }, there = { light: inside('light'), red: inside('red'), yellow: inside('yellow') };
  const box = [at[0] * FIELD, at[1] * FIELD, Math.min(w * FIELD, a.width - at[0] * FIELD), Math.min(h * FIELD, a.height - at[1] * FIELD)], tone = (k) => mean(b[k]) - mean(a[k]);
  return {
    differs: mean(far), fine: fineA > 0 ? fineB / fineA - 1 : 0, lumps: lumpsA > 0 ? lumpsB / lumpsA - 1 : 0, light: tone('light'), red: tone('red'), yellow: tone('yellow'), was: { light: mean(a.light), red: mean(a.red), yellow: mean(a.yellow) },
    lost: had ? count(lost) / many : 0, won: had ? count(won) / many : 0, gone: gone.share, fresh: fresh.share, at: box, where: placeOf(box, a), there, fields: { lost, won, far },
  };
}
function placeOf([x, y, w, h], { width, height }) {
  const u = (x + w / 2) / width, v = (y + h / 2) / height, high = v < 0.38 ? 'upper' : v > 0.62 ? 'lower' : '', side = u < 0.38 ? 'left' : u > 0.62 ? 'right' : '';
  return high || side ? [high, side || (high ? 'middle' : '')].filter(Boolean).join(' ') : 'middle';
}
/** Detail went: in a good part of the picture, and not only moved elsewhere. */
export const melted = (c) => c.lost > 0.05 && c.lost > c.won * 2.5 && c.fine < -0.06;
/** How much it changed, to put what changed most first. */
export const weightOf = (c) => c.differs + Math.abs(c.fine) * 14 + c.lost * 40 + c.won * 12 + (c.gone + c.fresh) * 25 + (melted(c) ? 12 : 0);
/** Which way a tone went, as one sees it: a green meadow that gets redder has less green. `was`: what it was before. */
const TONES = { light: () => ['brighter', 'darker'], red: (was) => [was < -2 ? 'less green' : 'redder', was > 2 ? 'less red' : 'greener'], yellow: (was) => [was < -2 ? 'less blue' : 'yellower', was > 2 ? 'less yellow' : 'bluer'] };
const toneOf = (key, by, was) => TONES[key](was?.[key] ?? 0)[by > 0 ? 0 : 1];
/** What went one way in most views, which nobody reads out of thirty lines: [{ way, views, by, places }], the widest spread first. A whole game gets darker when several changes add up that
 *  are right by themselves. */
export function drifted(pairs) {
  const all = Object.keys(TONES).map((key) => {
    const moved = pairs.filter((p) => Math.abs(p[key]) >= 1.2), up = moved.filter((p) => p[key] > 0), down = moved.filter((p) => p[key] < 0), [many, few] = up.length > down.length ? [up, down] : [down, up], sum = (of) => many.reduce((n, p) => n + of(p), 0) / Math.max(1, many.length);
    const by = new Map();
    for (const p of many) by.set(p.place, (by.get(p.place) ?? 0) + Math.abs(p[key]));
    return { way: many.length ? toneOf(key, many[0][key], { [key]: sum((p) => p.was?.[key] ?? 0) }) : '', views: many.length, by: sum((p) => Math.abs(p[key])), against: few.length, places: [...by].sort((a, b) => b[1] - a[1]).map(([place]) => place) };
  }).filter((d) => d.views >= 5 && d.views >= pairs.length * 0.25 && d.against <= d.views / 4).sort((a, b) => b.views - a.views);
  return all.some((d) => d.views >= pairs.length * 0.4) ? all : [];
}
/** The same as a sentence. */
export function driftInWords(all, many) {
  const parts = all.map((d, i) => `${d.way} (${d.views}${i ? '' : ` of ${many} views`}, by ${d.by.toFixed(1)}${i ? '' : ' on average'})`);
  return `the game as a whole became ${[parts.slice(0, -1).join(', '), parts.at(-1)].filter(Boolean).join(' and ')}, most in ${[...new Set(all.flatMap((d) => d.places.slice(0, 3)))].slice(0, 4).join(', ')}`;
}
const percent = (x) => `${x > 0 ? '+' : x < 0 ? '-' : ''}${Math.abs(Math.round(x * 100))} %`;
/** The same in words, without what nobody would see. */
export function inWords(c) {
  if (c.differs < 0.25 && Math.abs(c.fine) < 0.01 && c.gone + c.fresh < 0.01) return 'the same';
  const out = [], tones = (by, least) => Object.keys(TONES).filter((k) => Math.abs(by[k]) >= least).map((k) => `${toneOf(k, by[k], c.was)} by ${Math.abs(by[k]).toFixed(Math.abs(by[k]) < 9.5 ? 1 : 0)}`);
  if (melted(c)) out.push(`DETAIL LOST in ${Math.round(c.lost * 100)} % of the picture, most at the ${c.where}`);
  if (Math.abs(c.fine) >= 0.03) out.push(`fine edges ${percent(c.fine)}`);
  if (Math.abs(c.lumps) >= 0.08) out.push(`lumps ${percent(c.lumps)}`);
  if (c.gone + c.fresh >= 0.03) out.push(`outlines of things: ${[c.gone >= 0.01 && `${Math.round(c.gone * 100)} % gone`, c.fresh >= 0.01 && `${Math.round(c.fresh * 100)} % new`].filter(Boolean).join(' and ')}`);
  out.push(...tones(c, 0.8));
  if (!melted(c) && c.lost + c.won > 0.04) out.push(c.won > c.lost ? `finer in ${Math.round(c.won * 100)} %` : `coarser in ${Math.round(c.lost * 100)} %`);
  const here = tones(c.there, 4);
  if (here.length) out.push(`${c.where}: ${here.join(' and ')}`);
  if (!out.length) out.push(`changed a little, most at the ${c.where}`);
  return out.join(', ');
}
