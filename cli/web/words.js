// The text, boxes, icons and images on top of the picture, as `orc_words` writes them (CONTRACT.md). Only as plain text, safe SVG paths and asset images, never as HTML.
import { GameError } from './game.js';
import { Hands } from './typing.js';

const SVG = 'http://www.w3.org/2000/svg';
const CORNERS = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5], bl: [0, 1], b: [0.5, 1], br: [1, 1] };
// Each line was cut at its line end already, so with `s` a point stands for every sign that is left.
const BOX = /^box (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([0-9a-fA-F]{8})$/;
const TEXT = /^text (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([0-9a-fA-F]{8}) (.*)$/s;
const ICON = /^icon (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([0-9a-fA-F]{8}) ([MLHVCSQTAZmlhvcsqtaz0-9 ,.-]{1,1500})$/;
const IMAGE = /^image (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) ([a-z0-9_/-]+\.(?:webp|jpg|png))(?: ([\d.]+))?$/;
const FIELD = /^field (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) ([A-Za-z0-9_.]{1,64}) (.*)$/s;
const TAP = /^tap (tl|tr|bl|br|[tlcrb]) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) (\d{1,2}) (.*)$/s;
const finite = (...ns) => ns.every(Number.isFinite);

export function readWords(text) {
  return readLines(text.split('\n').filter(Boolean));
}
function readLines(lines, last) {
  return lines.map((line, i) => {
    // Most lines stand still while a score or a name over a head moves.
    // Remember only the last picture, never all the scores a game has shown.
    if (last && last.lines[i] === line) return last.all[i];
    let m = BOX.exec(line);
    if (m && finite(+m[2], +m[3], +m[4], +m[5], +m[6])) return { corner: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], round: +m[6], colour: `#${m[7]}` };
    m = TEXT.exec(line);
    if (m && finite(+m[2], +m[3], +m[4])) return { corner: m[1], x: +m[2], y: +m[3], size: +m[4], colour: `#${m[5]}`, says: m[6] };
    m = ICON.exec(line);
    if (m && finite(+m[2], +m[3], +m[4])) return { corner: m[1], x: +m[2], y: +m[3], size: +m[4], colour: `#${m[5]}`, path: m[6] };
    m = IMAGE.exec(line);
    if (m && !m[6].startsWith('/') && !m[6].includes('//') && !m[6].endsWith('/.webp') && !m[6].endsWith('/.jpg') && !m[6].endsWith('/.png')) {
      const dim = m[7] === undefined ? 1 : +m[7];
      if (finite(+m[2], +m[3], +m[4], +m[5], dim) && dim >= 0 && dim <= 1) {
        return { corner: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], file: m[6], dim };
      }
    }
    m = FIELD.exec(line);
    if (m && finite(+m[2], +m[3], +m[4], +m[5])) return { hands: 'field', corner: m[1], x: +m[2], y: +m[3], w: +m[4], size: +m[5], who: m[6], says: m[7] };
    m = TAP.exec(line);
    if (m && finite(+m[2], +m[3], +m[4], +m[5]) && +m[6] < 32) return { hands: 'tap', corner: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], action: +m[6], says: m[7] };
    throw new GameError(
      `orc_words wrote a line that can't be read: ${JSON.stringify(line)}`,
      'Write `box CORNER X Y W H ROUND RRGGBBAA`, `text CORNER X Y SIZE RRGGBBAA the words`, `icon CORNER X Y SIZE RRGGBBAA PATH` (MLHVCSQTAZ, digits, space, comma, point, minus, at most 1,500 signs), `image CORNER X Y W H FILE [DIM]` (FILE matching [a-z0-9_/-]+.(webp|jpg|png), DIM 0 to 1), `field CORNER X Y W SIZE WHO the hint`, or `tap CORNER X Y W H ACTION what it does` (ACTION 0 to 31).',
    );
  });
}

/** What a box is for tell its height and its colour: a low one is a bar or a mark, and other things lie on a high dark one.
 *  Never its width, for a bar that runs out would change its looks on the way. */
export const kindOf = ({ h, colour }) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16));
  return h <= 3 ? 'strip' : h >= 5 && r * 0.3 + g * 0.59 + b * 0.11 < 90 ? 'panel' : 'box';
};

// A bar can come and go above a whole menu. Keep the unchanged end of its
// pool in place on the page, so the browser need not paint all of it again.
function keepEnd(pool, used, lines, kind, painted) {
  const next = lines.filter((line) => line.startsWith(kind));
  const change = next.length - used;
  if (!change) return;
  let end = 0;
  while (end < used && end < next.length && painted.get(pool[used - end - 1]) === next.at(-end - 1)) end++;
  if (!end) return;
  if (change < 0) {
    for (const e of pool.splice(next.length - end, -change)) { e.remove(); pool.push(e); }
  } else {
    // Make a gap with spare elements, leaving any missing ones for takeBox and friends.
    const spare = pool.slice(used, next.length);
    pool.length = Math.max(pool.length, next.length);
    pool.copyWithin(next.length - end, used - end, used);
    for (let i = 0; i < change; i++) pool[used - end + i] = spare[i];
  }
}

/** Shows them in `place`. Nothing changes on the page while the words stay the same, and DOM elements are reused across pictures. */
export class Words {
  constructor(place, { url = (f) => `assets/${f}`, note = () => {} } = {}) {
    this.place = place;
    this.url = url;
    this.note = note;
    this.shown = '';
    this.edges = null;      // how far the picture goes under a notch or a home bar: { left, top, right, bottom } in pixels
    this.epoch = 0;
    this.boxes = [];
    this.texts = [];
    this.icons = [];
    this.images = new Map();    // file -> HTMLImageElement[]
    this.srcs = new Map();      // file -> string | Promise<string | null> | null
    this.hands = new Hands(place);
    this.broken = new Set();    // missing or unreadable image files, told once
  }
  clear() {
    this.epoch += 1;
    this.place.replaceChildren();
    this.hands.clear();
    this.shown = '';
    this.counts = null;
    this.last = null;
    this.nodes = null;
    this.imgUsed = null;
    this.boxes.length = 0;
    this.texts.length = 0;
    this.icons.length = 0;
    this.images.clear();
    this.srcs.clear();
    this.broken.clear();
  }
  miss(file, epoch) {
    if (epoch !== this.epoch || this.broken.has(file)) return;
    this.broken.add(file);
    for (const img of this.images.get(file) ?? []) { img.style.display = 'none'; img.remove(); }
    this.note({ kind: 'file', text: `assets/${file} didn't come`, fix: 'Put a valid .webp, .jpg or .png file there, or take its name out of the game. Capitals count.' });
  }
  source(file) {
    if (this.srcs.has(file)) return this.srcs.get(file);
    const epoch = this.epoch;
    const got = this.url(file);
    if (got && typeof got.then === 'function') {
      const p = Promise.resolve(got).then((resolved) => {
        if (epoch !== this.epoch) return null;
        this.srcs.set(file, resolved ?? null);
        if (!resolved) { this.miss(file, epoch); return null; }
        for (const img of this.images.get(file) ?? []) {
          if (!this.broken.has(file)) { img.src = resolved; img.style.visibility = ''; }
        }
        return resolved;
      }, () => {
        if (epoch !== this.epoch) return null;
        this.srcs.set(file, null);
        this.miss(file, epoch);
        return null;
      });
      this.srcs.set(file, p);
      return p;
    }
    this.srcs.set(file, got ?? null);
    if (!got) this.miss(file, epoch);
    return got ?? null;
  }
  takeBox(i) { return this.boxes[i] ?? (this.boxes[i] = document.createElement('div')); }
  takeText(i) { return this.texts[i] ?? (this.texts[i] = document.createElement('div')); }
  takeIcon(i) {
    if (this.icons[i]) return this.icons[i];
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(p);
    return (this.icons[i] = svg);
  }
  takeImage(file, idx) {
    let list = this.images.get(file);
    if (!list) { list = []; this.images.set(file, list); }
    let img = list[idx];
    if (!img) {
      const epoch = this.epoch;
      img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.className = 'image';
      img.dataset.file = file;
      img.addEventListener('error', () => this.miss(file, epoch), { once: true });
      list.push(img);
      const src = this.source(file);
      if (typeof src === 'string') img.src = src;
      else if (src && typeof src.then === 'function') img.style.visibility = 'hidden';
    }
    return img;
  }
  /** Waits for any currently shown `<img>` elements to load and decode (or fail cleanly), used by `orc see`. */
  async ready() {
    const epoch = this.epoch;
    const wait = [];
    for (const p of this.srcs.values()) if (p && typeof p.then === 'function') wait.push(p);
    if (wait.length) await Promise.all(wait);
    if (epoch !== this.epoch) return;
    const imgs = [...this.place.querySelectorAll('img.image')];
    await Promise.all(imgs.map(async (img) => {
      if (!img.src) return;
      if (!img.complete) {
        await new Promise((done) => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); });
      }
      if (epoch !== this.epoch) return;
      if (img.naturalWidth === 0) {
        this.miss(img.dataset.file, epoch);
      } else if (typeof img.decode === 'function') {
        await img.decode().catch(() => { this.miss(img.dataset.file, epoch); });
      }
    }));
  }
  /** The browser can compile new drawing code for a map or a shadow on the
   *  first sign. Paint the game's own sample before taking away the curtain. */
  async prepare(text, width, height, curtain = null) {
    if (!text || document.hidden) return;
    if (readWords(text).some((w) => w.hands || w.file)) {
      throw new GameError('orc_first_words gave a control or an image', 'Use only text, box and icon lines for the first signs.');
    }
    const previous = this.last?.lines.join('\n') ?? '', epoch = this.epoch;
    const opacity = curtain?.style.opacity;
    try {
      // A fully opaque cover lets the browser skip painting underneath.
      if (curtain) curtain.style.opacity = '0.996';
      this.show(text, width, height);
      await new Promise((done) => {
        // A tab hidden between callbacks must not hold up loading.
        let frame, left = 3;
        const end = () => { cancelAnimationFrame(frame); clearTimeout(limit); done(); };
        const limit = setTimeout(end, 250);
        const next = () => { if (--left) frame = requestAnimationFrame(next); else end(); };
        frame = requestAnimationFrame(next);
      });
    } finally {
      if (curtain) curtain.style.opacity = opacity;
      if (this.epoch === epoch) this.show(previous, width, height);
    }
  }
  show(text, width, height) {
    const { left, top, right: rim, bottom } = this.edges ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const layout = `${width} ${height} ${left} ${top} ${rim} ${bottom} ${this.scale} ${this.contrast}`, key = `${layout} ${text}`;
    if (key === this.shown) return;
    if (layout !== this.layout) { this.layout = layout; this.painted = new WeakMap(); }
    const unit = Math.min(width, height) / 100;
    this.place.style.setProperty('--unit', `${unit}px`);
    let boxN = 0, textN = 0, iconN = 0;
    const imgUsed = this.imgUsed ??= new Map(), nodes = this.nodes ??= [];
    imgUsed.clear();
    nodes.length = 0;
    const lines = text.split('\n').filter(Boolean), all = readLines(lines, this.last);
    if (this.counts && this.counts.total !== lines.length) {
      keepEnd(this.boxes, this.counts.boxes, lines, 'box ', this.painted);
      keepEnd(this.texts, this.counts.texts, lines, 'text ', this.painted);
      keepEnd(this.icons, this.counts.icons, lines, 'icon ', this.painted);
    }
    const put = (s, w) => {
      const [right, down] = CORNERS[w.corner];
      // Inwards from an edge, and past a notch there; from a middle to the right and down, where the picture is what it is.
      if (right === 1) { s.left = ''; s.right = `${w.x * unit + rim}px`; } else { s.right = ''; s.left = right ? `calc(50% + ${w.x * unit}px)` : `${w.x * unit + left}px`; }
      if (down === 1) { s.top = ''; s.bottom = `${w.y * unit + bottom}px`; } else { s.bottom = ''; s.top = down ? `calc(50% + ${w.y * unit}px)` : `${w.y * unit + top}px`; }
      s.transform = `translate(${right === 0.5 ? -50 : 0}%, ${down === 0.5 ? -50 : 0}%)`;
    };
    this.hands.lay(all.find((w) => w.hands === 'field') ?? null, all.filter((w) => w.hands === 'tap'), put, { unit, scale: this.scale, width, height, edges: { left, top, right: rim, bottom } });
    for (let i = 0; i < all.length; i++) {
      const w = all[i];
      if (w.hands) continue;
      const [right] = CORNERS[w.corner];
      let e;
      if (w.file !== undefined) {
        if (this.broken.has(w.file)) continue;
        const idx = imgUsed.get(w.file) ?? 0;
        imgUsed.set(w.file, idx + 1);
        e = this.takeImage(w.file, idx);
        if (this.broken.has(w.file)) continue;
      } else if (w.path !== undefined) {
        e = this.takeIcon(iconN++);
      } else if (w.says === undefined) {
        e = this.takeBox(boxN++);
      } else {
        e = this.takeText(textN++);
      }
      // A moving label need not restyle every box behind it. Follow the
      // element, not its place in the list: the order can change too.
      nodes.push(e);
      if (this.painted.get(e) === lines[i]) continue;
      const s = e.style;
      put(s, w);
      if (w.file !== undefined) {
        Object.assign(s, {
          width: `${w.w * unit}px`,
          height: `${w.h * unit}px`,
          display: 'block',
          objectFit: 'contain',
          pointerEvents: 'none',
          filter: w.dim < 1 ? `brightness(${+w.dim.toFixed(3)}) saturate(${+(0.15 + 0.85 * w.dim).toFixed(3)})` : '',
        });
      } else if (w.path !== undefined) {
        Object.assign(s, { width: `${w.size * unit}px`, height: `${w.size * unit}px`, display: 'block' });
        const p = e.firstElementChild;
        if (p.getAttribute('d') !== w.path) p.setAttribute('d', w.path);
        if (p.getAttribute('fill') !== w.colour) p.setAttribute('fill', w.colour);
      } else if (w.says === undefined) {
        Object.assign(s, { width: `${w.w * unit}px`, height: `${w.h * unit}px`, borderRadius: `${(kindOf(w) === 'strip' ? Math.max(w.round, w.h / 2) : w.round) * unit}px`, backgroundColor: w.colour });
        e.className = kindOf(w);
      } else {
        Object.assign(s, {
          fontSize: `${w.size * unit * (this.scale ?? 1)}px`,
          color: this.contrast ? '#fff' : w.colour,
          backgroundColor: this.contrast ? '#111' : '',
          maxWidth: this.scale > 1 ? `${Math.max(1, width - left - rim - Math.abs(w.x * unit) * (right === 0.5 ? 2 : 1))}px` : '',
          whiteSpace: this.scale > 1 ? 'pre-wrap' : '',
          overflowWrap: this.scale > 1 ? 'anywhere' : '',
        });
        e.className = w.size >= 7 ? 'text title' : 'text';
        if (e.textContent !== w.says) e.textContent = w.says;
      }
      this.painted.set(e, lines[i]);
    }
    for (let i = 0; i < nodes.length; i++) {
      const cur = this.place.children[i];
      if (cur !== nodes[i]) this.place.insertBefore(nodes[i], cur ?? null);
    }
    while (this.place.childElementCount > nodes.length) this.place.lastElementChild.remove();
    // Bound detached pools when file names or counts rotate over long play sessions.
    if (this.images.size > 64) {
      for (const f of this.images.keys()) {
        if (this.images.size <= 64) break;
        if (!imgUsed.has(f)) { this.images.delete(f); this.srcs.delete(f); }
      }
    }
    for (const [f, list] of this.images) {
      const keep = Math.max(imgUsed.get(f) ?? 0, 1);
      if (list.length > keep + 4) list.length = keep + 4;
    }
    if (this.boxes.length > boxN + 32) this.boxes.length = boxN + 32;
    if (this.texts.length > textN + 32) this.texts.length = textN + 32;
    if (this.icons.length > iconN + 32) this.icons.length = iconN + 32;
    this.counts = { total: lines.length, boxes: boxN, texts: textN, icons: iconN };
    this.last = { lines, all };
    this.shown = key;      // last, so that a line that can't be read is told again
  }
}
