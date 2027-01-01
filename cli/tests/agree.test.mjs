// A page that draws a game whose engine draws differently says so instead of drawing something wrong.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { apart, mustAgree, saysOf } from '../lib/agree.mjs';
import { CLI } from '../lib/browser.mjs';
import { game } from './kit.mjs';

const OURS = fs.readFileSync(path.join(CLI, 'CONTRACT.md'), 'utf8');

test('only what the contract says of pictures counts, however its lines are broken', () => {
  assert.ok(saysOf(OURS).size >= 6, [...saysOf(OURS).keys()].join(', '));
  assert.deepEqual(apart(OURS, OURS.replaceAll('\n\n', '\r\n\r\n')), []);
  assert.deepEqual(apart(OURS.replace('### Saves\n', '### Saves\nA new word about saves.\n'), OURS), []);
  assert.deepEqual(apart(OURS, OURS.replace('### Saves\n', '### Saves\nA new word about saves.\n')), []);
  const more = OURS.replace('### Pictures\n', '### Pictures\nThere is a fifth kind.\n');
  assert.deepEqual(apart(more, OURS), ['Pictures']);
  // a page may know more than an older game asks for
  assert.deepEqual(apart(OURS, more), []);
  // how a play is timed is no picture, wherever it stands
  assert.deepEqual(apart(OURS.replace('### Timing a moving play\n\n', '').replace('`traffic` counts', '`traffic` tells'), OURS), []);
});

test('an engine that draws differently is refused with what to do, and can be drawn all the same', async () => {
  const g = game(({ write }) => { write('engine/cli/CONTRACT.md', OURS.replace('### Pictures\n', '### Pictures\nThere is a fifth kind.\n')); write('engine/sums.json', '{"commit": "0123456789abcdef0123456789abcdef01234567"}'); });
  try {
    const { code, json } = await g.orc('see', '--json');
    assert.equal(code, 2);
    assert.match(json.problems[0].what, /this orc draw differently.*\(Pictures in the contract\)/);
    assert.match(json.problems[0].fix, /of commit 0123456789ab.*orc upgrade/);
    assert.doesNotThrow(() => mustAgree(g.at, { env: { ORC_OTHER_ENGINE: '1' } }));
    fs.writeFileSync(g.file('engine/cli/CONTRACT.md'), OURS);
    assert.doesNotThrow(() => mustAgree(g.at, { env: {} }));
    assert.doesNotThrow(() => mustAgree(null));
  } finally { g.end(); }
});
