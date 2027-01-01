import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speed } from '../lib/speed.mjs';
import { smooth } from '../lib/start.mjs';

test('the smooth second starts again after a slow picture and includes the very first gap', () => {
  const frames = Array.from({ length: 41 }, (_, i) => 150 + 25 * i);
  assert.equal(smooth(125, frames), 125);
  assert.equal(smooth(100, frames), 150);
  assert.equal(smooth(100, frames.slice(0, 40)), null);
  assert.equal(smooth(100, [110, 131, ...frames.slice(1), 1175]), 175);
  assert.equal(smooth(0, []), null);
});

test('measuring the start needs no play or moment', async () => {
  for (const args of [['win'], ['--prices'], ['--walk'], ['--at', '0'], ['--least', '60'], ['--whole']]) {
    await assert.rejects(speed(['--start', ...args]), /--start measures/);
  }
});
