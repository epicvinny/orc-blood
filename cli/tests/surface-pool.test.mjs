import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { SurfacePool, surfaceSizes, wanted } from '../web/surfaces.js';
import { streamInfo } from '../web/host.js';

function scene({ level = 3, tool = true, fail = false, space = 0, family = 'bc' } = {}) {
  const changes = [], problems = [], reads = [], writes = [], copies = [];
  const live = new Set(), objects = new Map(), original = { group: { first: true } };
  const device = {
    features: new Set(['texture-compression-' + family]),
    createTexture(desc) {
      const t = { desc, createView: () => ({ t }), destroy() { assert.ok(live.delete(t)); } };
      live.add(t);
      return t;
    },
    createSampler: (opts) => opts,
    createBindGroup(desc) {
      assert.ok(changes.length < 512, 'these few materials should settle without repeated size changes');
      changes.push(desc);
      return desc;
    },
    createCommandEncoder: () => ({ copyTextureToTexture(...args) { copies.push(args); }, finish() {} }),
    queue: { writeTexture(place, data, layout, [w, h]) {
      assert.equal(w % 4 + h % 4, 0);
      assert.ok(layout.offset + w * h <= data.length);
      assert.equal(layout.bytesPerRow, w * 4);
      writes.push(w * h);
    }, submit() {} },
  };
  const host = { device, objects, textureBytes: space, get: (id) => objects.get(id), onProblem: (p) => problems.push(p) };
  objects.set(1, original);
  objects.set(2, { layout: {} });
  objects.set(3, { sampler: {} });
  const words = new Uint32Array(32);
  words.set([1, 2, 0, 4096]);
  for (let i = 0; i < 4; i++) {
    objects.set(4 + i, { texture: { width: 128 }, view: {} });
    words.set([4 + i, i === 3 ? 0 : 769 + (i << 16), (4096 << 16) + 4096, i + 10], 4 + i * 7);
  }
  const sizes = surfaceSizes(4096, 4096);
  const pool = new SurfacePool(host, { tool, level: () => level, read: async (file) => {
    reads.push(file);
    const mip = Number(file.split('.')[2]);
    return new ArrayBuffer(fail ? 42 : mip === 4 ? sizes[mip].total : sizes[mip].bytes);
  } });
  pool.ask(words);
  return { pool, words, host, live, original, changes, problems, reads, writes, copies };
}

test('surface hints can be replayed and the same distance keeps the same size', () => {
  assert.equal(streamInfo(new Uint8Array(new Uint32Array([42, 32, ...new Array(32).fill(0)]).buffer)).lifecycleOps.length, 0);
  assert.equal(wanted(800, 1024, 4096), 2048);
  assert.equal(wanted(600, 2048, 4096), 2048);
  assert.equal(wanted(0, 2048, 4096), 128);
  assert.equal(wanted(1800, 128, 128), 128);
});

test('the largest packed level waits for a full view and stays through a small retreat', () => {
  assert.equal(wanted(1600, 128, 4096), 2048);
  assert.equal(wanted(2048, 2048, 4096), 2048);
  assert.equal(wanted(2049, 2048, 4096), 4096);
  assert.equal(wanted(1900, 4096, 4096), 4096);
  assert.equal(wanted(1600, 4096, 4096), 2048);
  assert.equal(wanted(3000, 2048, 2048), 2048);
});

test('the four levels stop at different sizes and need no second download for a smaller view', async () => {
  globalThis.GPUTextureUsage = { TEXTURE_BINDING: 4, COPY_SRC: 1, COPY_DST: 2 };
  for (const level of [0, 1, 2, 3]) {
    const { pool, words, live, original, changes, reads, writes, copies } = scene({ level, family: level ? 'bc' : 'etc2' });
    pool.tick();
    assert.ok(original.group.first);
    await pool.settle();
    const size = 512 << level;
    assert.equal(pool.bytes, 3 * surfaceSizes(size, size)[0].total);
    assert.equal(writes.reduce((a, b) => a + b), pool.bytes);
    assert.ok(copies.length);
    assert.equal(live.size, 3);
    assert.equal(changes.at(-1).entries[4].resource.maxAnisotropy, [2, 4, 8, 16][level]);
    assert.ok(reads[0].endsWith(level ? '.bc.4.bin' : '.etc.4.bin'));
    const before = reads.length;
    words[3] = 0;
    pool.ask(words);
    pool.tick();
    await pool.settle();
    assert.equal(reads.length, before);
    assert.equal(pool.bytes, 0);
    assert.equal(live.size, 0);
    assert.ok(original.group.first);
  }
});

test('a cutout keeps all its levels and uses the same short filter in every pass', async () => {
  const { pool, host, words, live, original, problems } = scene();
  const cut = { group: {} };
  host.objects.set(8, cut);
  const hint = Uint32Array.from([...words, 1]);
  hint[0] = 8;
  hint[5] |= 1 << 24;
  pool.ask(hint);
  pool.tick();
  await pool.settle();
  assert.equal(pool.groups.get(8).side, 4096);
  assert.equal(cut.group.entries[4].resource.maxAnisotropy, 2);
  assert.equal(cut.group.entries[4].resource.mipmapFilter, 'linear');
  assert.equal(cut.group.entries.find((e) => e.binding === 8).resource.maxAnisotropy, 16);
  assert.equal(original.group.entries[4].resource.maxAnisotropy, 16);
  assert.deepEqual(problems, []);
  pool.clear();
  assert.equal(live.size, 0);
});

test('the cutout flag belongs to the colour slot and has no other bits', () => {
  for (const [word, bit] of [[12, 24], [5, 25]]) {
    const { pool, words, problems } = scene();
    pool.clear();
    words[word] |= 1 << bit;
    pool.ask(words);
    assert.match(problems[0].text, /bad packed picture description/);
  }
});

test('a corrupt level, a late answer or no room keeps the previous group', async () => {
  for (const options of [{ fail: true }, { space: 1250000000 }, {}]) {
    const { pool, original, live, problems, reads } = scene(options);
    pool.tick();
    if (!options.space && !options.fail) pool.clear();
    await pool.settle();
    assert.equal(live.size, 0);
    assert.ok(original.group.first);
    assert.equal(problems.length, Number(!!options.fail));
    assert.equal(pool.bytes, 0);
    if (options.space) assert.deepEqual(reads, []);
  }
});

test('a change on the page changes the filter even when the desired size stays the same', async () => {
  const { pool, words, reads, original } = scene({ level: 1 });
  const hint = Uint32Array.from([...words, 0, 3]);
  hint[3] = 800;
  pool.ask(hint);
  pool.tick();
  await pool.settle();
  assert.equal(pool.groups.get(1).side, 2048);
  assert.equal(original.group.entries.length, 5);
  assert.equal(original.group.entries[4].resource.maxAnisotropy, 16);
  const initial = reads.length;
  hint[33] = 2;
  pool.ask(hint);
  pool.tick();
  assert.equal(original.group.entries[4].resource.maxAnisotropy, 8);
  hint[33] = 0;
  pool.ask(hint);
  pool.tick();
  await pool.settle();
  assert.equal(pool.groups.get(1).side, 512);
  assert.equal(reads.length, initial);
  hint[33] = 8;
  assert.throws(() => pool.ask(hint), /quality/);
  pool.clear();
  assert.equal(pool.level, 1);
});

test('in play each upload is bounded and the sampler fades in the new size', async () => {
  const { pool, live, writes, changes } = scene({ tool: false, level: 1 });
  for (let i = 0; i < 80; i++) {
    const first = writes.length;
    pool.tick();
    assert.ok(writes.slice(first).reduce((a, b) => a + b, 0) <= 524288);
    if (pool.pending) await pool.pending.done;
  }
  assert.equal(pool.groups.get(1).side, 1024);
  assert.deepEqual(changes.slice(0, 9).map((d) => d.entries[4].resource.lodMinClamp), [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125, 0]);
  pool.clear();
  assert.equal(pool.bytes, 0);
  assert.equal(live.size, 0);
});

test('a tighter pool can cancel a large level and release even a visible material', async () => {
  const { pool, host, words, live, problems, original } = scene({ tool: false });
  const hint = Uint32Array.from([...words, 0, 7]);
  pool.ask(hint);
  for (let i = 0; i < 80 && pool.upload?.side !== 1024; i++) {
    pool.tick();
    if (pool.pending) await pool.pending.done;
  }
  assert.equal(pool.upload.side, 1024);
  pool.tick();
  assert.equal(live.size, 4);
  hint[33] = 4;
  pool.ask(hint);
  pool.tick();
  assert.equal(pool.upload, null);
  assert.equal(live.size, 3);
  assert.equal(original.group.entries.length, 8);
  host.textureBytes = 250000000;
  pool.tick();
  await pool.settle();
  assert.equal(pool.bytes, 0);
  assert.equal(live.size, 0);
  assert.equal(problems.length, 0);
});

test('an outstanding read cannot allocate over a reduced limit, even when the source ignores cancellation', async () => {
  const { pool, host, live, problems } = scene();
  pool.tick();
  const request = pool.pending;
  host.textureBytes = 1250000000;
  pool.tick();
  assert.equal(request.controller.signal.aborted, true);
  await request.done;
  assert.equal(pool.upload, null);
  assert.equal(live.size, 0);
  assert.deepEqual(problems, []);
});

test('walls borrow a single ground pair and follow its lifetime, even when the ground is invisible', async () => {
  const { pool, host, words, reads, live, problems } = scene({ level: 2 });
  host.objects.set(3, { buffer: {} });
  const wall = { group: { empty: true } };
  host.objects.set(8, wall);
  // The source is not in the camera. Only the wall asks for more pixels.
  const source = Uint32Array.from([...words, 0]);
  source.set([3, 0], 2);
  const other = source.slice();
  other[0] = 8;
  other[3] = 1800;
  other[32] = 1;
  for (let i = 0; i < 4; i++) other.fill(0, 5 + 7 * i, 11 + 7 * i);
  pool.ask(other);
  pool.ask(source);
  pool.tick();
  await pool.settle();
  const first = pool.groups.get(1);
  assert.equal(pool.groups.get(8).side, 128);
  assert.equal(first.side, 2048);
  assert.equal(reads.length, 12);
  assert.equal(live.size, 3);
  assert.equal(wall.group.entries[6].resource, first.maps[0].live.view);
  assert.equal(wall.group.entries[7].resource, first.maps[2].live.view);
  assert.equal(wall.group.entries[8].resource.maxAnisotropy, 8);
  assert.equal(problems.length, 0);
  pool.drop(first);
  assert.equal(wall.group.empty, true);
  assert.equal(live.size, 0);
  // A replacement group with the same number must supply the new views.
  host.objects.set(1, { group: {} });
  pool.ask(source);
  pool.tick();
  await pool.settle();
  assert.equal(wall.group.entries[6].resource, pool.groups.get(1).maps[0].live.view);
  pool.clear();
  assert.equal(pool.bytes, 0);
});

test('a capture still settles when the last draw completed an upload', async () => {
  globalThis.GPUTextureUsage = { TEXTURE_BINDING: 4, COPY_SRC: 1, COPY_DST: 2 };
  for (const pixels of [100, 4096]) {
    const { pool, words, live } = scene();
    words[3] = pixels;
    pool.ask(words);
    pool.tick();
    await pool.pending.done;
    pool.tick();
    assert.equal(pool.groups.get(1).side, 256);
    assert.equal(pool.pending, null);
    assert.equal(pool.upload, null);
    assert.equal(await pool.settle(), true);
    assert.equal(pool.groups.get(1).side, pixels === 100 ? 256 : 4096);
    assert.equal(await pool.settle(), false);
    pool.clear();
    assert.equal(live.size, 0);
  }
});

test('a smaller gzip level must restore the exact number of blocks', async () => {
  globalThis.GPUTextureUsage = { TEXTURE_BINDING: 4, COPY_SRC: 1, COPY_DST: 2 };
  for (const offset of [0, -1, 1, null]) {
    const { pool, words, problems, live } = scene();
    words[3] = 80;
    pool.ask(words);
    const size = surfaceSizes(256, 256)[0].total;
    const raw = new Uint8Array(size + (offset ?? 0));
    raw.set([31, 139]);
    pool.settings.read = async () => offset === null ? raw.buffer : gzipSync(raw);
    pool.tick();
    await pool.settle();
    const reject = offset === 1 || offset === -1;
    assert.equal(problems.length, reject ? 1 : 0);
    assert.equal(pool.bytes, reject ? 0 : 3 * size);
    pool.clear();
    assert.equal(live.size, 0);
  }
});
