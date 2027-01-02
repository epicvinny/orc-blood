// The encoder is native Blood in a new workspace. It reads one file at a time, never a game's code.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { chunk } from './png.mjs';
import { createHash } from 'node:crypto';
import { apart } from './apart.mjs';
import { pictureSize, readGlb } from './glb.mjs';
import { lay } from './make.mjs';
import { move, remove } from './move.mjs';
import { bringPackages, fromBlood } from './project.mjs';
import { noLink, options, stopped } from './say.mjs';
import { BLOOD, installs, runBlood, systemClang } from './tools.mjs';
import { REPO } from './version.mjs';

export const help = `orc pack INPUT --out FOLDER [--family bc|etc|both] [--max 1024] [--gzip] [--use color|normal|data|mask] [--cut 0.5] [--replace 0=FILE] [--json]
  A PNG, JPEG or a model with pictures inside. Writes a small PNG or GLB and surfaces/ in a new folder.
  Copy both into assets/. Keep the originals elsewhere. Needs clang 16 or newer.
  --family  Desktop BC, mobile ETC2, or both (default). A card without either keeps the small picture.
  --gzip    Compress individual level files with gzip where it saves space. The host restores the same blocks.
  --max     Limit the largest dimension to 256, 512, 1024, 2048 or 4096 (default).
  --use     For one picture. Colour by default. A mask uses red alone. A model says what its pictures are for.
  --replace Use a different PNG or JPEG for this image number of the model, counting from zero. Repeatable.
  --cut     Keep the share of pixels at or above this alpha in smaller sizes. Automatic for MASK materials.
  --cut-grid N  Keep that share separately in each tile of a cutout sheet, N across and down (2, 4, 8 or 16).`;

export async function encoder(cwd) {
  if (systemClang() < 16) throw stopped('packing pictures needs clang 16 or newer', installs('clang'));
  const texture = path.join(REPO, 'packages/texture');
  lay(cwd, {
    'workspace.blood': `Workspace {\n    toolchain: "${BLOOD}"\n    members: ["texture", "blocks"]\n}\n`,
    'package.lock': fs.readFileSync(path.join(REPO, 'package.lock')),
    ...Object.fromEntries(fs.readdirSync(texture).filter((f) => f.endsWith('.blood') && !f.endsWith('_tests.blood')).map((f) => [`texture/${f}`, fs.readFileSync(path.join(texture, f))])),
    'blocks/package.blood': 'Package {\n    name: "blocks"\n    caps: [.Fs, .Stdio]\n    deps: [Dep { name: "texture", caps: [] }]\n}\n',
    'blocks/blocks.blood': fs.readFileSync(path.join(import.meta.dirname, 'pack-blocks.blood')),
    'blocks/sizes.blood': fs.readFileSync(path.join(import.meta.dirname, 'pack-sizes.blood')),
  });
  await bringPackages(cwd);
  const program = path.join(cwd, process.platform === 'win32' ? 'encode.exe' : 'encode');
  const r = await runBlood(['--json', 'build', 'blocks.main', '--release', '-o', program], { cwd });
  if (r.code || !fs.existsSync(program)) return { problems: fromBlood(cwd, r) };
  return { program };
}

const USES = ['color', 'normal', 'data', 'mask'];
const fail = (what) => stopped(what, 'Use a PNG, JPEG or a single binary glTF with embedded pictures. See orc help pack.');
const view = (model, i) => {
  const v = model.json.bufferViews?.[i], at = v?.byteOffset ?? 0;
  if (!v || v.buffer !== 0 || !Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(v.byteLength) || v.byteLength <= 0 || at + v.byteLength > model.bin.length) throw fail(`buffer view ${i} is missing or out of bounds`);
  return model.bin.subarray(at, at + v.byteLength);
};

function pictures(model, cut) {
  const j = model.json, chosen = new Set();
  const list = (j.images ?? []).map(({ bufferView: i }) => {
    if (chosen.has(i) || !Number.isInteger(i) || j.accessors?.some((a) => a.bufferView === i)) throw fail(`picture shares buffer view ${i}`);
    chosen.add(i);
    return { bytes: view(model, i) };
  });
  if (!list.length) throw fail('the model has no pictures inside');
  const add = (item, use, threshold = 0) => {
    if (!item) return;
    const i = j.textures?.[item.index]?.source, p = list[i];
    if (!Number.isInteger(i) || !p) throw fail(`missing picture for texture ${item.index}`);
    if (p.use && (p.use !== use || p.cut !== threshold)) throw fail(`picture ${i} needs different filters in two materials. Give each its own picture`);
    Object.assign(p, { use, cut: threshold });
    return i;
  };
  for (const m of j.materials ?? []) {
    const a = m.pbrMetallicRoughness;
    add(a?.baseColorTexture, 'color', cut ?? (m.alphaMode === 'MASK' ? m.alphaCutoff ?? 0.5 : 0));
    add(m.emissiveTexture, 'color');
    add(m.occlusionTexture, 'data');
    const normal = add(m.normalTexture, 'normal'), orm = add(a?.metallicRoughnessTexture, 'data');
    if (orm !== undefined && normal !== undefined) {
      if (list[orm].normal !== undefined && list[orm].normal !== normal) throw fail(`roughness picture ${orm} has different normal maps`);
      list[orm].normal = normal;
    }
  }
  return list;
}

// Rebuild each view at a four-byte boundary. No original full-size pictures trail the small ones.
function smallModel(model, previews) {
  const j = model.json, parts = [], byView = new Map();
  j.images.forEach((image, i) => { image.mimeType = 'image/png'; byView.set(image.bufferView, previews[i]); });
  let at = 0;
  j.bufferViews.forEach((v, i) => {
    const b = byView.get(i) ?? view(model, i), pad = Buffer.alloc((4 - b.length % 4) % 4);
    v.byteOffset = at;
    v.byteLength = b.length;
    parts.push(b, pad);
    at += b.length + pad.length;
  });
  j.buffers = [{ byteLength: at }];
  const json = Buffer.from(JSON.stringify(j)), desc = Buffer.alloc((json.length + 3) & ~3, 32), head = Buffer.alloc(20), bin = Buffer.alloc(8);
  json.copy(desc);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + desc.length + at, 8);
  head.writeUInt32LE(desc.length, 12);
  head.write('JSON', 16);
  bin.writeUInt32LE(at);
  bin.write('BIN', 4);
  return Buffer.concat([head, desc, bin, ...parts]);
}

export function sizesOf(width, height, use) {
  const list = [];
  let offset = 0;
  for (;;) {
    if (Math.max(width, height) <= 4096) {
      const bytes = Math.ceil(width / 4) * Math.ceil(height / 4) * (use === 'mask' ? 8 : 16);
      list.push({ width, height, offset, bytes });
      offset += bytes;
    }
    if (width === 1 && height === 1) return list;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
}

function preview(raw, sizes, key, use, family) {
  const { width, height } = sizes.find((s) => Math.max(s.width, s.height) <= 128);
  if (raw.length !== width * height * 4) throw fail('the encoder returned the wrong number of pixels');
  const head = Buffer.alloc(13), rows = Buffer.alloc((width * 4 + 1) * height), hint = Buffer.alloc(24);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 6;
  hint.set([1, family, USES.indexOf(use), 0]);
  hint.writeUInt16LE(sizes[0].width, 4);
  hint.writeUInt16LE(sizes[0].height, 6);
  hint.set(key, 8);
  for (let y = 0; y < height; y++) raw.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('orCT', hint), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function inspect(p, maximum) {
  const dims = pictureSize(p.bytes);
  if (!dims || dims.some((v) => v < 1 || v > 8192)) throw fail('the picture is missing, broken or over 8192 on a side');
  if (p.bytes.toString('ascii', 37, 41) === 'orCT') throw fail('this is a packed preview. Start with the full-size original');
  if (!Number.isFinite(p.cut ?? 0) || p.cut < 0 || p.cut > 1) throw fail('alpha cutoff outside 0 to 1');
  p.use ??= 'color';
  p.sizes = sizesOf(...dims, p.use).filter((s) => Math.max(s.width, s.height) <= maximum);
}

export async function packPictures(argv) {
  const { plain, named } = options(argv, { out: true, family: true, max: true, gzip: false, use: true, cut: true, 'cut-grid': true, replace: 'many' });
  const grid = named['cut-grid'] === undefined ? 0 : Number(named['cut-grid']);
  if (![0, 2, 4, 8, 16].includes(grid) || grid === 0 && named['cut-grid'] !== undefined) throw fail('expected --cut-grid 2, 4, 8 or 16');
  const family = ['', 'bc', 'etc', 'both'].indexOf(named.family ?? 'both'), cut = named.cut === undefined ? undefined : Number(named.cut);
  if (plain.length !== 1 || !named.out || family < 1 || !USES.includes(named.use ?? 'color')) throw fail('expected one file, a new --out folder and a known family and use');
  const maximum = Number(named.max ?? 4096);
  if (![256, 512, 1024, 2048, 4096].includes(maximum)) throw fail('expected --max 256, 512, 1024, 2048 or 4096');
  const source = plain[0], to = path.resolve(named.out), glb = /\.glb$/i.test(source);
  if (glb && named.use || !glb && named.replace || named.cut && !(cut > 0 && cut <= 1) || named.cut && named.use && named.use !== 'color') throw fail('check --use, --cut and --replace for this kind of file');
  noLink(process.cwd(), to);
  if (fs.existsSync(to)) throw stopped('the output folder already exists', 'Give --out a new name. The old files stay as they are.', named.out);
  const load = (f) => {
    const stat = fs.statSync(f, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > 134217728) throw fail(`${f} is missing or over 128 MiB`);
    return fs.readFileSync(f);
  };
  const bytes = load(source), model = glb ? readGlb(bytes) : null;
  const list = model ? pictures(model, cut) : [{ bytes, use: named.use ?? 'color', cut }];
  for (const value of named.replace ?? []) {
    const [, i, f] = /^(\d+)=(.+)$/.exec(value) ?? [];
    if (!list[i]) throw fail(`no such replacement picture: ${value}`);
    list[i].bytes = load(f);
  }
  list.forEach((p) => inspect(p, maximum));
  if (grid) {
    if (!list.some((p) => p.cut)) throw fail('--cut-grid needs --cut or a MASK material with a positive cutoff');
    for (const [i, p] of list.entries()) {
      if (p.cut && pictureSize(p.bytes).some((n) => n < grid || (n & (n - 1)) !== 0)) {
        throw fail(`picture ${i}: --cut-grid needs power-of-two sides at least ${grid} pixels long`);
      }
    }
  }
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-pack-')), hints = [], packed = [], previews = [];
  let stage;
  try {
    const built = await encoder(cwd);
    if (built.problems) return { verdict: 'fail', problems: built.problems };
    fs.mkdirSync(path.dirname(to), { recursive: true });
    stage = fs.mkdtempSync(to + '-');
    const folder = path.join(stage, 'surfaces');
    fs.mkdirSync(folder);
    const work = (name) => path.join(cwd, name);
    const order = list.map((_, i) => i).sort((a, b) => Number(list[a].use !== 'normal') - Number(list[b].use !== 'normal'));
    for (const i of order) {
      const { bytes, use, cut, normal, sizes } = list[i], { width, height } = sizes[0];
      const n = list[normal]?.sizes[0];
      const paired = n !== undefined && n.width === width && n.height === height && n.offset === sizes[0].offset;
      if (normal !== undefined && !paired) hints.push({ where: `picture ${i}`, what: 'roughness and normal have different sizes. No variance was added', fix: 'Give both the same size.' });
      if (paired) fs.copyFileSync(work(`variance-${normal}`), work('variance'));
      const filter = cut ? grid : Number(paired);
      fs.writeFileSync(work('picture'), Buffer.concat([Buffer.from([USES.indexOf(use), Math.ceil((cut ?? 0) * 255), family, filter]), bytes]));
      const ran = await apart(built.program, [], { cwd, seconds: 120 });
      if (ran.code !== 0) throw fail(`picture ${i}: ${ran.late ? 'encoding took over two minutes' : ran.err.trim() || 'encoder stopped'}`);
      if (use === 'normal') move(work('variance'), work(`variance-${i}`));
      const hash = createHash('sha256').update(`1/${width}/${height}/${use}/${family}`), blocks = [];
      const length = sizes.at(-1).offset + sizes.at(-1).bytes;
      for (const type of ['bc', 'etc']) {
        if (!(family & (type === 'bc' ? 1 : 2))) continue;
        const data = fs.readFileSync(work(type));
        if (data.length !== length) throw fail(`wrong number of bytes for ${type} picture ${i}`);
        hash.update(data.subarray(sizes[0].offset));
        blocks.push({ type, data });
      }
      const key = hash.digest().subarray(0, 16), name = key.toString('hex');
      previews[i] = preview(fs.readFileSync(work('preview')), sizes, key, use, family);
      for (const { type, data } of blocks) {
        for (const [mip, s] of sizes.entries()) {
          const tail = Math.max(s.width, s.height) <= 256;
          const raw = data.subarray(s.offset, tail ? length : s.offset + s.bytes);
          const small = named.gzip ? zlib.gzipSync(raw, { level: 4 }) : raw;
          fs.writeFileSync(path.join(folder, `${name}.${type}.${mip}.bin`), small.length < raw.length ? small : raw);
          if (tail) break;
        }
      }
      if (width % 4 || height % 4) hints.push({ where: `picture ${i}`, what: 'the card needs whole blocks at the largest size', fix: 'Use powers of two for streaming.' });
      packed[i] = { name, width, height, use, levels: sizes.length, bytesPerFamily: length - sizes[0].offset, paired };
    }
    const file = model ? path.basename(source) : path.parse(source).name + '.png';
    const small = model ? smallModel(model, previews) : previews[0];
    fs.writeFileSync(path.join(stage, file), small, { flag: 'wx' });
    move(stage, to);
    stage = null;
    return { verdict: 'pass', file, packed, hints, previewBytes: small.length, lines: [`${file}: ${small.length} bytes to start`, ...packed.map((p) => `${p.use} ${p.width} x ${p.height}, ${p.levels} sizes, ${p.bytesPerFamily} bytes per family`)] };
  } finally { remove(cwd); if (stage) remove(stage); }
}
