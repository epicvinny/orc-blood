// What passed once with the very same files is known, and nothing else is. Without Blood and without a game.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orc-known-')));
after(() => fs.rmSync(home, { recursive: true, force: true }));
process.env.ORC_BUILDS = path.join(home, 'builds');
const { passed, sums, went } = await import('../lib/known.mjs'), { FOLDER } = await import('../lib/builds.mjs');

test('what passed is known for the same kind and the same parts only', () => {
  assert.equal(passed('types', ['a']), null);
  went('types', ['a'], true, { steps: 7 });
  assert.deepEqual(passed('types', ['a']), { steps: 7 });
  for (const [kind, parts] of [['types', ['b']], ['types', ['a', 'a']], ['unit tests', ['a']], ['types', []]]) assert.equal(passed(kind, parts), null);
});

test('what went wrong is never kept, and takes away what passed before', () => {
  went('types', ['c'], false, {});
  assert.equal(passed('types', ['c']), null);
  went('types', ['a'], false);
  assert.equal(passed('types', ['a']), null);
});

test('a note that somebody changed says nothing', () => {
  went('play', ['d'], true, { verdict: 'pass' });
  const folder = path.join(FOLDER, 'passed'), [file] = fs.readdirSync(folder), at = path.join(folder, file), text = fs.readFileSync(at, 'utf8');
  for (const wrong of ['', '{}', 'null', text.replace('pass', 'past')]) { fs.writeFileSync(at, wrong); assert.equal(passed('play', ['d']), null, wrong); }
});

test('it holds only while the files that were read are the same', () => {
  const file = path.join(home, 'stone.glb'), names = new Map([['stone.glb', file]]);
  fs.writeFileSync(file, 'grey');
  const first = sums(names);
  went('play', ['e'], true, { read: first.all(['stone.glb', 'none.glb']) });
  const still = (s) => passed('play', ['e'], (r) => s.same(r.read)) !== null;
  assert.ok(still(first) && still(sums(names)));
  fs.writeFileSync(file, 'green');
  assert.ok(!still(sums(names)), 'another stone');
  fs.writeFileSync(file, 'grey');
  assert.ok(still(sums(names)), 'the old one again');
  // one that was missing is there now
  assert.ok(!still(sums(new Map([...names, ['none.glb', file]]))));
});
