import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { casters, indirect, photoPasses, strips } from '../lib/rays-page.mjs';
import { kitGame } from './kit-game.mjs';

test('a large still covers every pixel once with bounded passes and distinct averages', () => {
  for (const [width, height] of [[1, 1], [513, 135], [6257, 1760], [8192, 8192]]) {
    let y = 0;
    for (const { tiles, bytes } of strips(width, height)) {
      const rows = tiles[0][3];
      assert.equal(bytes, width * rows * 16);
      assert.ok(bytes <= 16 * 1024 * 1024);
      const starts = new Set();
      for (let r = 0; r < rows; r++) starts.add((y + r) * width % (bytes / 16));
      assert.equal(starts.size, rows);
      let x = 0;
      for (const [left, top, w, h] of tiles) {
        assert.deepEqual([left, top, h], [x, y, rows]);
        assert.ok(w * h > 0 && w * h <= 32768);
        x += w;
      }
      assert.equal(x, width);
      y += rows;
    }
    assert.equal(y, height);
  }
});

test('a still keeps the lens and restores the moving picture without feeding it back', () => {
  const pass = (target) => [12, 11, 1, 3, target, 0, 0, 1, 0, 0, 0, 0, 0, 19, 0];
  const image = [3, 15, 98100, 0, 48, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const stream = (...words) => new Uint8Array(new Uint32Array([0, ...words]).buffer, 4);
  const screen = pass(0), keep = pass(98001), scene = pass(51), resolve = pass(98101);
  const frame = stream(...scene, ...image, ...resolve, ...screen, ...keep);
  const before = frame.slice();
  const { tail, restore } = photoPasses(frame);
  assert.deepEqual(restore, stream(...scene, ...image, ...resolve));
  assert.deepEqual(frame, before);
  image[11] = image[15] = 0;
  assert.deepEqual(tail, stream(...scene, ...image, ...resolve, ...screen));
  const ordinary = stream(...scene, ...screen);
  assert.deepEqual(photoPasses(ordinary).tail, ordinary);
  assert.deepEqual(photoPasses(stream(...scene, ...keep, ...screen)), { tail: ordinary });
  assert.throws(() => photoPasses(stream(...image, ...keep, ...screen)), /finish/);
});

test('only the moving picture gets the local light passes, including its restored history', () => {
  const pass = (target, pipeline) => [12, 11, 1, 5, target, 0, 0, 1, 0, 0, 0, 0, 0, 13, 1, pipeline, 17, 4, 3, 1, 0, 0, 19, 0];
  const stream = (...words) => new Uint8Array(new Uint32Array(words).buffer);
  const water = pass(51, 80035), screen = pass(0, 234), resolve = pass(98101, 200);
  const setup = [3, 15, 98100, 0, 48, ...Array(12).fill(0)];
  for (const light of [98421, 98431]) {
    const local = [...pass(98400, 98420), ...pass(98406, light), ...pass(51, 98422)];
    const plain = photoPasses(stream(...local, ...water, ...screen));
    assert.deepEqual(plain.tail, stream(...water, ...screen));
    const temporal = photoPasses(stream(...local, ...water, ...setup, ...resolve, ...screen));
    assert.deepEqual(temporal.tail, stream(...water, ...setup, ...resolve, ...screen));
    assert.deepEqual(temporal.restore, stream(...local, ...water, ...setup, ...resolve));
  }
});

test('a still at a new size reuses the water group made by the first draw', () => {
  const free = [2, 1, 80008], group = [10, 4, 80008, 80007, 1, 80000];
  const pass = [12, 11, 1, 3, 0, 0, 0, 1, 0, 0, 0, 0, 0, 14, 2, 2, 80008, 17, 4, 3, 1, 0, 0, 19, 0];
  const stream = (...words) => new Uint8Array(new Uint32Array(words).buffer);
  for (const first of [group, [...free, ...group]]) {
    assert.deepEqual(photoPasses(stream(...first, ...pass)).tail, stream(...pass));
  }
});

test('a shadow caster needs a known material and appears only once across cascades', () => {
  const draw = { slots: [[1000, 0], [7, 0]], key: 1001, first: 0, n: 1 };
  const things = new Uint32Array(4 * 20);
  // The first and third have identical transforms. The fourth is the second again.
  things[20 + 3] = things[60 + 3] = 1;
  const one = casters([draw], things, [[1001, 0, 2], [1001, 2, 2], [1101, 1, 1]]);
  assert.equal(one.length, 1);
  assert.equal(one[0].n, 1);
  assert.deepEqual(one[0].extra, things.slice(20, 40));
  assert.deepEqual(casters([draw], things, [[1001, 2, 1]]), []);
  assert.throws(() => casters([draw], things, [[1001, 4, 1]]), /shadow instance/);
});

test('an indirect shadow bin keeps the planted copies outside the eye exactly once', () => {
  const args = new Uint32Array([6, 1, 0, 0, 0, 6, 2, 0, 0, 0]);
  const list = new Uint32Array(4 * 20);
  list[20] = list[40] = 5;
  list[60] = 9;
  const card = new Map([[16, args], [17, list]]);
  const draw = { slots: [[1000, 0], [17, 80]], key: 1001, first: 0, n: 1 };
  const bin = [1001, 2, 0, 17, 16, 20];
  const extra = casters([draw], null, [bin, bin], card);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].n, 1);
  assert.deepEqual(extra[0].extra, list.slice(60));
  assert.deepEqual(indirect(card, 16, 20), args.slice(5));
  assert.throws(() => indirect(card, 16, 24), /Missing indirect/);
  assert.throws(() => indirect(card, 18, 0), /Missing indirect/);
});

test('a still traces the same paths twice and leaves game numbers alone', () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-photo-'));
  try {
    const cwd = kitGame(at, 'still', (_, game) => {
      const file = path.join(game, 'game/game.blood');
      const source = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(file, source
        .replace('impl kit.Game for Play {', '$&\n    fn temporal() -> bool { true }\n    fn indirect() -> bool { true }')
        .replace('fn draw(g: Self, mut p: kit.Picture) {', '$&\n        p.indirect = .Some(kit.Indirect {})'));
    });
    function see(...args) {
      const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'see', '--no-words',
        '--size', '272x144', '--level', 'low', '--json', ...args], { cwd, encoding: 'utf8' });
      return { code: r.status, ...JSON.parse(r.stdout) };
    }
    assert.notEqual(see('--samples', '1').code, 0);
    assert.notEqual(see('--truth', '--samples', '0').code, 0);
    assert.notEqual(see('--truth', '--strip', '2').code, 0);
    const base = see('--out', 'ordinary.png');
    assert.equal(base.code, 0, JSON.stringify(base.problems));
    assert.equal(base.drawn.truth, undefined);
    const still = (...more) => {
      const s = see('--truth', '--samples', '2', ...more);
      assert.equal(s.code, 0, JSON.stringify(s.problems));
      assert.equal(s.drawn.truth.samples, 2);
      assert.ok(s.drawn.truth.triangles > 0);
      assert.deepEqual(s.camera, base.camera);
      assert.deepEqual(s.numbers, base.numbers);
    };
    still('--out', 'first.png');
    assert.ok(!fs.readFileSync(path.join(cwd, 'ordinary.png')).equals(fs.readFileSync(path.join(cwd, 'first.png'))));
    still('--out', 'next.png', '--compare', 'first.png');
  } finally { throwAway(at); }
});
