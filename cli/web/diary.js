// All that went into a game since it began, for the key F8 on a page with ?stats (marks.js): the input of each step, the words and messages from
// outside, and the save it went on from. The same once more gives the same game, to the bit. No page and no files in here: the page
// writes with it, and `orc` reads with it in Node and in the page.
import { GameError, STEPS } from './game.js';

/** So many seconds before the key a mark is about. */
export const BEFORE = 15;
/** How a mark is written. Another number is another way, and an orc that doesn't know it says so. */
export const FORM = 1;
/** Numbers that a row of inputs has: for how many steps, what is held, look and point in two directions each, and the wheel. */
const ROW = 7;
const KINDS = ['words', 'line', 'message'];

/** A short sum of a text, for finding the second in which two runs part. */
export function sumOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Written along with a game: `game.diary = new Diary()` before its first step. It costs a few numbers a step and never touches the game. */
export class Diary {
  constructor() {
    this.room(1 << 12);
    this.rows = 0;
    /** What came from outside: { at: the step it came before, kind, bytes }. */
    this.told = [];
    this.hears = null;
    this.save = null;
    /** A sum of the game's numbers for each second, and the numbers themselves of the last ones. */
    this.sums = [];
    this.seconds = [];
    /** Of the last pictures: at which step, and how many milliseconds after the one before. */
    this.pictures = [];
  }
  room(rows) {
    const old = this.whole, bytes = new ArrayBuffer(rows * ROW * 4);
    this.whole = new Uint32Array(bytes);
    this.parts = new Float32Array(bytes);
    if (old) this.whole.set(old);
  }
  /** What the next step gets. Said before the step, so that one in which the game falls is in here, too. */
  step({ held, look, point, wheel }) {
    const now = [look[0], look[1], point[0], point[1], wheel], at = (this.rows - 1) * ROW, { whole, parts } = this;
    // the wheel counts in the first step of a row
    if (this.rows && !wheel && whole[at + 1] === held >>> 0 && [0, 1, 2, 3].every((k) => Object.is(parts[at + 2 + k], Math.fround(now[k])))) { whole[at] += 1; return; }
    if ((this.rows + 1) * ROW > whole.length) this.room(this.rows * 2);
    this.whole.set([1, held >>> 0], this.rows * ROW);
    this.parts.set(now, this.rows * ROW + 2);
    this.rows += 1;
  }
  /** Just after a step. `game.numbersText` only reads. */
  stepped(game) {
    if (game.steps % STEPS) return;
    const text = game.numbersText();
    this.sums.push(sumOf(text));
    this.seconds.push({ step: game.steps, text });
    if (this.seconds.length > BEFORE + 1) this.seconds.shift();
  }
  words(at, text) {
    // that somebody hears is said before every step, and written down when it changes
    if (text.startsWith('hears ')) { if (text === this.hears) return; this.hears = text; }
    this.told.push({ at, kind: 'words', bytes: new TextEncoder().encode(text) });
  }
  line(at, how) { this.told.push({ at, kind: 'line', bytes: new TextEncoder().encode(how) }); }
  message(at, bytes) { this.told.push({ at, kind: 'message', bytes: bytes.slice() }); }
  /** A picture was painted. Only what belongs to the last seconds stays. */
  painted(step, ms) {
    this.pictures.push([step, Math.round(ms * 10) / 10]);
    if (this.pictures.length > 2 * BEFORE * 240) this.pictures = this.pictures.filter(([s]) => s > step - BEFORE * STEPS);
  }
  /** The inputs as bytes, and what came from outside as others. */
  inputs() { return new Uint8Array(this.whole.buffer, 0, this.rows * ROW * 4).slice(); }
  outside() {
    const size = this.told.reduce((n, t) => n + 7 + t.bytes.length, 0), out = new Uint8Array(size), view = new DataView(out.buffer);
    let at = 0;
    for (const t of this.told) {
      view.setUint32(at, t.at, true);
      view.setUint8(at + 4, KINDS.indexOf(t.kind));
      view.setUint16(at + 5, t.bytes.length, true);
      out.set(t.bytes, at + 7);
      at += 7 + t.bytes.length;
    }
    return out;
  }
  /** Pictures that took much longer than the others in the last seconds, the longest first. */
  slow(step) {
    const all = this.pictures.filter(([s, ms]) => s > step - BEFORE * STEPS && ms > 0), ms = all.map((p) => p[1]).sort((a, b) => a - b), median = ms[ms.length >> 1] ?? 0;
    return { many: all.length, median, slow: all.filter((p) => p[1] > Math.max(2 * median, median + 4)).sort((a, b) => b[1] - a[1]).slice(0, 24) };
  }
}

/** The inputs back from their bytes: [{ n, held, look, point, wheel }]. Throws when they aren't whole. */
export function readInputs(bytes) {
  if (bytes.length % (ROW * 4)) throw Error('the inputs are cut off');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), out = [];
  for (let at = 0; at < bytes.length; at += ROW * 4) {
    const f = (k) => view.getFloat32(at + 8 + k * 4, true), n = view.getUint32(at, true);
    if (!n || ![0, 1, 2, 3, 4].every((k) => Number.isFinite(f(k)))) throw Error('the inputs hold a number that is none');
    out.push({ n, held: view.getUint32(at + 4, true), look: [f(0), f(1)], point: [f(2), f(3)], wheel: f(4) });
  }
  return out;
}
/** And what came from outside: [{ at, kind, bytes }]. */
export function readOutside(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), out = [];
  for (let at = 0; at < bytes.length;) {
    if (at + 7 > bytes.length) throw Error('what came from outside is cut off');
    const long = view.getUint16(at + 5, true), kind = KINDS[view.getUint8(at + 4)];
    if (!kind || at + 7 + long > bytes.length) throw Error('what came from outside is cut off');
    out.push({ at: view.getUint32(at, true), kind, bytes: bytes.slice(at + 7, at + 7 + long) });
    at += 7 + long;
  }
  return out;
}

/** Hands a game what came from outside while somebody played, before the same steps. It stands where a game has its `talks`, and nobody else answers. */
export class Told {
  constructor(game, all) { Object.assign(this, { game, all: all.map((t) => (typeof t.bytes === 'string' ? { ...t, bytes: Uint8Array.from(atob(t.bytes), (c) => c.charCodeAt(0)) } : t)), next: 0, now: null, said: [], asked: new Set(), hears: true }); }
  before() {
    const { game, all } = this, due = [];
    while (all[this.next]?.at <= game.steps) due.push(all[this.next++]);
    for (const { kind, bytes } of due) if (kind === 'line') game.wire(new TextDecoder().decode(bytes)); else if (kind === 'message') game.receive(bytes);
    const words = due.filter((t) => t.kind === 'words').map((t) => new TextDecoder().decode(t.bytes)), hears = words.findLast((t) => t.startsWith('hears '));
    if (hears) this.now = hears;
    if (this.now) game.tell(this.now);
    for (const text of words) if (!text.startsWith('hears ')) game.tell(text);
  }
  after() {}
  end() {}
}
/** Before its first step a game gets what a marked one had: the save that it went on from, and all that came from outside. */
export function asMarked(game, { save = null, told = [] }) {
  if (save && !game.load(save)) throw new GameError('the game refuses the save that the marked one went on from', 'Another version may read saves otherwise. Look at it with the build that was played: --as-played.', 'play');
  if (told.length) { game.talks?.end(); game.talks = new Told(game, told); }
}
/** Holds a game that plays a mark again against what was played. Call `look` after every step: null, or the first second in which they part. */
export class Same {
  constructor({ sums = [], seconds = [] }) { Object.assign(this, { sums, seconds, held: 0, parts: null }); }
  look(game) {
    const k = game.steps / STEPS - 1;
    if (this.parts || !Number.isInteger(k) || k < 0 || k >= this.sums.length) return this.parts;
    const text = game.numbersText();
    if (sumOf(text) === this.sums[k]) { this.held += 1; return null; }
    const was = this.seconds.find((s) => s.step === game.steps)?.text.split('\n'), now = text.split('\n'), at = was ? now.findIndex((l, i) => l !== was[i]) : -1;
    return (this.parts = { step: game.steps, ...(at >= 0 && { name: now[at].split(' ')[0], was: was[at]?.split(' ').slice(1).join(' ') ?? '', now: now[at].split(' ').slice(1).join(' ') }) });
  }
}
