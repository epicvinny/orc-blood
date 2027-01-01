import assert from 'node:assert/strict';
import { test } from 'node:test';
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
    createBindGroup(desc) { changes.push(desc); return desc; },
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
