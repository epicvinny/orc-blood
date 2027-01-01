import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { kitGame } from './kit-game.mjs';

test('a still traces the same paths twice and leaves game numbers alone', () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-photo-'));
  try {
    const cwd = kitGame(at, 'still');
    function see(...args) {
      const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'see', '--no-words',
        '--size', '160x96', '--level', 'low', '--json', ...args], { cwd, encoding: 'utf8' });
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
