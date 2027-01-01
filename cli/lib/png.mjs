// Writes a picture as a PNG, grey or in colours.
import zlib from 'node:zlib';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const sum = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export const chunk = (kind, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(kind, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(sum(b.subarray(4, data.length + 8)), data.length + 8); return b; };
const whole = (width, height, kind, raw) => {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = kind;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
/** `grey(x, y)` gives 0 to 255. */
export function png(width, height, grey) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = grey(x, y);
  return whole(width, height, 0, raw);
}
/** `dots`: red, green and blue of each, row after row. */
export function colourPng(width, height, dots) {
  const long = width * 3, raw = Buffer.alloc((long + 1) * height);
  for (let y = 0; y < height; y++) raw.set(dots.subarray(y * long, (y + 1) * long), y * (long + 1) + 1);
  return whole(width, height, 2, raw);
}
/** The points of a picture as a browser takes it of a page, { data, width, height } with four bytes each. Only that kind: eight bits, with or without see-through, not interlaced. */
export function pointsOf(bytes) {
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20), [deep, kind, , , laced] = bytes.subarray(24, 29), many = { 2: 3, 6: 4 }[kind];
  if (bytes.toString('latin1', 1, 4) !== 'PNG' || deep !== 8 || !many || laced) throw Error('this is not a PNG as a browser writes it');
  const parts = [];
  for (let p = 8; p < bytes.length;) { const long = bytes.readUInt32BE(p), name = bytes.toString('latin1', p + 4, p + 8); if (name === 'IDAT') parts.push(bytes.subarray(p + 8, p + 8 + long)); if (name === 'IEND') break; p += long + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = width * many, data = new Uint8ClampedArray(width * height * 4);
  let was = new Uint8Array(row), now = new Uint8Array(row);
  for (let y = 0, p = 0; y < height; y++) {
    const filter = raw[p++];
    for (let x = 0; x < row; x++, p++) {
      const left = x >= many ? now[x - many] : 0, up = was[x], corner = x >= many ? was[x - many] : 0;
      let add = 0;
      if (filter === 1) add = left; else if (filter === 2) add = up; else if (filter === 3) add = (left + up) >> 1; else if (filter === 4) { const a = Math.abs(up - corner), b = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner); add = a <= b && a <= c ? left : b <= c ? up : corner; }
      now[x] = raw[p] + add;
    }
    for (let x = 0, q = y * width * 4; x < width; x++, q += 4) { data[q] = now[x * many]; data[q + 1] = now[x * many + 1]; data[q + 2] = now[x * many + 2]; data[q + 3] = many === 4 ? now[x * many + 3] : 255; }
    [was, now] = [now, was];
  }
  return { data, width, height };
}
