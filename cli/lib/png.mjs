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
