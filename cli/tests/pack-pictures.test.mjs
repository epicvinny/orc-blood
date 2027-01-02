import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { apart } from '../lib/apart.mjs';
import zlib from 'node:zlib';
import { chunk, png } from '../lib/png.mjs';
import { jpeg } from '../lib/jpeg.mjs';
import { encoder, packPictures, sizesOf } from '../lib/pack-pictures.mjs';
import { systemClang } from '../lib/tools.mjs';

test('each compressed size covers whole blocks right down to a single texel', () => {
  for (const [use, bytes] of [['color', 22369648], ['normal', 22369648], ['mask', 11184824]]) {
    const sizes = sizesOf(4096, 4096, use);
    assert.equal(sizes.length, 13);
    assert.equal(sizes.at(-1).offset + sizes.at(-1).bytes, bytes);
  }
  assert.deepEqual(sizesOf(5, 3, 'mask').map((s) => s.bytes), [16, 8, 8]);
});

test('a bad source cannot replace the original', async () => {
  await assert.rejects(packPictures(['one.png', '--out', '.']), /exists/);
  await assert.rejects(packPictures(['one.png', '--out', 'two', '--max', '1600']), /expected --max/);
  await assert.rejects(packPictures(['one.png', '--out', 'two', '--cut', '2']), /check --use/);
  await assert.rejects(packPictures(['one.png', '--out', 'two', '--cut-grid', '3']), /expected --cut-grid/);
});

// Separate readers: compare actual field order and standard interpolation weights against the source.
function bc7(b, i, channel) {
  const bits = b.readBigUInt64LE() | (b.readBigUInt64LE(8) << 64n);
  const get = (at, n) => Number((bits >> BigInt(at)) & ((1n << BigInt(n)) - 1n));
  assert.equal(get(0, 7), 64);
  const end = (k) => 2 * get(7 + 14 * channel + 7 * k, 7) + get(63 + k, 1);
  const w = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64][i ? get(64 + i * 4, 4) : get(65, 3)];
  return ((64 - w) * end(0) + w * end(1) + 32) >> 6;
}
function bc4(b, i) {
  const k = Number((b.readBigUInt64LE() >> BigInt(16 + 3 * i)) & 7n);
  return k < 2 ? b[k] : Math.round(((8 - k) * b[0] + (k - 1) * b[1]) / 7);
}
const clamp = (n) => Math.min(255, Math.max(0, n));
function eac(b, i) {
  const order = (i % 4) * 4 + Math.floor(i / 4);
  const k = Number((b.readBigUInt64BE() >> BigInt(45 - 3 * order)) & 7n);
  const delta = (b[1] & 15 ? [-3, -5, -7, -9, 2, 4, 6, 8] : [-3, -6, -9, -15, 2, 5, 8, 14])[k];
  const m = b[1] >> 4;
  return clamp(Math.round((b[0] * 8 + 4 + (m ? m * 8 : 1) * delta) * 255 / 2047));
}
function etc(b, i, c) {
  const at = (i % 4) * 4 + Math.floor(i / 4);
  const second = (b[11] & 1 ? i : at) >= 8;
  const t = (b[11] >> (second ? 2 : 5)) & 7;
  const paint = b[8 + c], delta = (paint & 7) - (paint & 4 ? 8 : 0);
  const v = (paint >> 3) + (second ? delta : 0);
  if (b[11] & 2) assert.ok(v >= 0 && v < 32);
  const base = b[11] & 2 ? (v << 3) + (v >> 2) : ((paint >> (second ? 0 : 4)) & 15) * 17;
  const offset = (b.readUInt16BE(14) >> at) & 1 ? [8, 17, 29, 42, 60, 80, 106, 183] : [2, 5, 9, 13, 18, 24, 33, 47];
  return clamp(base + ((b.readUInt16BE(12) >> at) & 1 ? -1 : 1) * offset[t]);
}
function psnr(data, size, read, expected, min) {
  let error = 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = ((y >> 2) * 8 + (x >> 2)) * size;
    const p = read(data.subarray(i, i + size), (y % 4) * 4 + x % 4, x % 3);
    error += (expected(x, y) - p) ** 2;
  }
  const db = 10 * Math.log10(255 ** 2 * 1024 / error);
  console.log(read.name, db.toFixed(2), 'dB');
  assert.ok(db >= min, `${db} below ${min} dB`);
}

test('native modes, gradient PSNR, JPEG, normal variance and malformed bytes', { skip: systemClang() < 16 && 'needs clang 16' }, async (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const { program, problems } = await encoder(cwd);
  assert.equal(problems, undefined, JSON.stringify(problems));
  const get = (name) => fs.readFileSync(path.join(cwd, name));
  const run = async (bytes, mode, paired = 0, ok = true, cut = 0) => {
    fs.writeFileSync(path.join(cwd, 'picture'), Buffer.concat([Buffer.from([mode, cut, 3, paired]), bytes]));
    const r = await apart(program, [], { cwd, seconds: 15 });
    assert.equal(r.code === 0, ok, r.err);
  };
  const ramp = (x, y) => 5 * x + 3 * y, source = png(32, 32, ramp);
  // Each tile has the same pattern. The faint strokes on the right
  // fall below the common cut when four pixels become one.
  const head = Buffer.alloc(13), sheet = Buffer.alloc(256 * 1025);
  head.writeUInt32BE(256);
  head.writeUInt32BE(256, 4);
  head[8] = 8;
  head[9] = 6;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const on = x % 8 < 2 ? x % 2 + y % 2 < 2 : x % 8 < 4 && y % 2 === 0;
    if (on) sheet[1025 * y + 4 * x + 4] = x < 128 ? 255 : 144;
  }
  const atlas = Buffer.concat([source.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(sheet)), chunk('IEND', Buffer.alloc(0))]);
  const covered = (x) => get('preview').subarray(4 * x, 4 * (x + 64)).filter((a, i) => i % 4 === 3 && a >= 128).length;
  await run(atlas, 0, 0, true, 128);
  assert.ok(covered(0) > covered(64));
  await run(atlas, 0, 2, true, 128);
  assert.equal(covered(0), 16);
  assert.equal(covered(64), 16);
  await run(source, 0);
  psnr(get('bc'), 16, bc7, ramp, 43);
  psnr(get('etc'), 16, etc, ramp, 31);
  const bands = (_, y) => y & 2 ? 220 : 39;
  await run(png(32, 32, bands), 0);
  assert.equal(get('etc')[11] & 1, 1);
  psnr(get('etc'), 16, etc, bands, 38);
  await run(source, 3);
  psnr(get('bc'), 8, bc4, ramp, 41);
  psnr(get('etc'), 8, eac, ramp, 39);
  // Both axes vary independently. Exchanging the channels or one wrong block stride must fail.
  const header = Buffer.alloc(13), slopes = Buffer.alloc(32 * 129);
  header.writeUInt32BE(32);
  header.writeUInt32BE(32, 4);
  header[8] = 8;
  header[9] = 6;
  const axis = (x) => 65 + 4 * x;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const up = Math.sqrt(127.5 ** 2 - (axis(x) - 127.5) ** 2 - (axis(y) - 127.5) ** 2);
    slopes.set([axis(x), axis(y), Math.round(127.5 + up), 255], y * 129 + 1 + x * 4);
  }
  await run(Buffer.concat([source.subarray(0, 8), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(slopes)), chunk('IEND', Buffer.alloc(0))]), 1);
  const bc5 = (b, i, c) => bc4(b.subarray(8 * (c & 1)), i);
  const eacRG = (b, i, c) => eac(b.subarray(8 * (c & 1)), i);
  const tilt = (x, y) => axis(x % 3 === 1 ? y : x);
  psnr(get('bc'), 16, bc5, tilt, 40);
  psnr(get('etc'), 16, eacRG, tilt, 38);
  const rgb = Buffer.alloc(32 * 32 * 3);
  for (let i = 0; i < rgb.length; i += 3) rgb.set([i % 2 ? 230 : 26, 128, 204], i);
  await run(jpeg(rgb, 32, 32, 'relief'), 1);
  assert.equal(get('bc').length, sizesOf(32, 32, 'normal').reduce((n, s) => n + s.bytes, 0));
  assert.ok(get('variance').at(-1) > 50);
  await run(png(32, 32, () => 60), 2, 1);
  assert.ok(bc7(get('bc').subarray(-16), 0, 1) > 100);
  const rows = Buffer.alloc(32 * 129);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    rows.set([60, 82, 52, x < 13 ? 255 : 0], y * 129 + 1 + x * 4);
  }
  await run(Buffer.concat([source.subarray(0, 8), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]), 0, 0, true, 128);
  for (const s of sizesOf(32, 32, 'color').slice(0, 4)) {
    let covered = 0;
    const mip = get('bc').subarray(s.offset, s.offset + s.bytes);
    for (let at = 0; at < mip.length; at += 16) for (let i = 0; i < 16; i++) {
      if (bc7(mip.subarray(at), i, 3) >= 128) covered++;
    }
    assert.ok(Math.abs(covered / s.width / s.height - 13 / 32) <= 1 / s.width);
  }
  await run(Buffer.from('bad'), 0, 0, false);
});

test('gzip changes only the stored bytes of a small level file', { skip: systemClang() < 16 && 'needs clang 16' }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'packed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'flat.png');
  fs.writeFileSync(input, png(256, 256, () => 120));
  const pack = async (folder, flags) => {
    const out = path.join(root, folder);
    const result = await packPictures([input, '--family', 'bc', '--out', out, ...flags]);
    assert.equal(result.verdict, 'pass');
    return { png: fs.readFileSync(path.join(out, 'flat.png')), data: fs.readFileSync(path.join(out, 'surfaces', result.packed[0].name + '.bc.0.bin')) };
  };
  const raw = await pack('raw', []), small = await pack('small', ['--gzip']);
  assert.deepEqual(small.png, raw.png);
  assert.ok(small.data.length < raw.data.length);
  assert.deepEqual(zlib.gunzipSync(small.data), raw.data);
});
