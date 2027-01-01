// What a built module says of its own code: the names of its functions, where each one lies in the file, and which function is called with which whole number at which place.

/** A reader that knows the packed numbers of a module. */
class Bytes {
  constructor(b, at = 0) { this.b = b; this.at = at; }
  count() { let r = 0, s = 0, x; do { x = this.b[this.at++]; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return r; }
  whole() { let r = 0n, s = 0n, x; do { x = this.b[this.at++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return x & 64 ? r - (1n << s) : r; }
  word() { const n = this.count(), t = Buffer.from(this.b.buffer, this.b.byteOffset + this.at, n).toString(); this.at += n; return t; }
  skip(n) { this.at += n; }
}
/** Goes over what one instruction carries with it, after its first byte. */
function carried(r, op) {
  if (op === 2 || op === 3 || op === 4) { r.whole(); return; }                                                                      // what a block gives
  if (op === 12 || op === 13 || op === 16 || (op >= 32 && op <= 38) || op === 210 || op === 208) { r.count(); return; }             // one number: a depth, a function, a local
  if (op === 14) { for (let n = r.count() + 1; n > 0; n--) r.count(); return; }
  if (op === 17 || (op >= 40 && op <= 62)) { r.count(); r.count(); return; }                                                        // a table, or a place in the memory
  if (op === 28) { for (let n = r.count(); n > 0; n--) r.skip(1); return; }
  if (op === 63 || op === 64) { r.skip(1); return; }
  if (op === 65 || op === 66) { r.whole(); return; }
  if (op === 67) { r.skip(4); return; }
  if (op === 68) { r.skip(8); return; }
  if (op === 252) { const k = r.count(); for (let n = [0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 2, 1, 2, 1, 2, 1, 1, 1][k] ?? 0; n > 0; n--) r.count(); return; }
  if (op === 253) { const k = r.count(); if (k <= 11 || k === 92 || k === 93) { r.count(); r.count(); } else if (k === 12 || k === 13) r.skip(16); else if (k >= 21 && k <= 34) r.skip(1); else if (k >= 84 && k <= 91) { r.count(); r.count(); r.skip(1); } }
}

/** { names: Map of numbers to names, body(name): [from, to, parameters], calls(body, which): [{ at, number }] in their order }. */
export function codeOf(bytes) {
  const b = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), r = new Bytes(b, 8), names = new Map(), types = [], kinds = [], bodies = [];
  let brought = 0;
  while (r.at < b.length) {
    const id = b[r.at++], long = r.count(), end = r.at + long;
    if (id === 1) for (let n = r.count(); n > 0; n--) { r.skip(1); const list = () => Array.from({ length: r.count() }, () => b[r.at++]); types.push({ takes: list(), gives: list() }); }
    if (id === 2) brought = r.count();      // a game has none
    if (id === 3) for (let n = r.count(); n > 0; n--) kinds.push(r.count());
    if (id === 10) for (let n = r.count(); n > 0; n--) { const size = r.count(); bodies.push([r.at, r.at + size]); r.skip(size); }
    if (id === 0 && r.word() === 'name') while (r.at < end) { const kind = b[r.at++], stop = r.count() + r.at; if (kind === 1) for (let n = r.count(); n > 0; n--) { const k = r.count(); names.set(k, r.word()); } r.at = stop; }
    r.at = end;
  }
  const KIND = { 0x7f: 'i32', 0x7e: 'i64', 0x7d: 'f32', 0x7c: 'f64' }, numbers = new Map([...names].map(([k, n]) => [n, k]));
  return {
    names,
    body(name) { const k = numbers.get(name), at = bodies[k - brought]; return at && { from: at[0], to: at[1], takes: types[kinds[k - brought]].takes.map((t) => KIND[t] ?? 'other') }; },
    /** Where in a body a function whose name fits is called, and the whole number that was written right before it. */
    calls({ from, to }, fits) {
      const c = new Bytes(b, from), out = [];
      for (let n = c.count(); n > 0; n--) { c.count(); c.skip(1); }
      let last = null;
      while (c.at < to) {
        const at = c.at, op = b[c.at++];
        if (op === 65) { last = Number(c.whole()); continue; }
        if (op === 16) { const k = c.count(); if (fits(names.get(k) ?? '')) out.push({ at, number: last }); } else carried(c, op);
        last = null;
      }
      return out;
    },
  };
}
