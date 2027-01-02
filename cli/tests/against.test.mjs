// Is it slower than before? Only what can surely be told is told, and who else used the computer is named.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compared, filed, paired, surely, told, toldInWords, undisturbed } from '../lib/against.mjs';
import { inWords, othersOf, processesOf, secondsOf, sharesOf } from '../lib/company.mjs';
import { streamPasses } from '../web/host.js';
import { game } from './kit.mjs';

test('the span in which a middle surely lies needs six numbers and leaves out more at the ends the more there are', () => {
  assert.equal(surely([1, 2, 3, 4, 5]), null);
  assert.deepEqual(surely([6, 1, 5, 2, 4, 3]), [1, 6]);
  assert.deepEqual(surely([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), [2, 9]);
  assert.deepEqual(surely(Array.from({ length: 30 }, (_, i) => i + 1)), [10, 21]);
  assert.equal(undisturbed([9, 1, 2, 3, 30]), 2);
});

test('slower, quicker, the same and nobody knows are four answers', () => {
  const around = (mid, wide) => Array.from({ length: 10 }, (_, i) => mid + (i - 4.5) / 4.5 * wide);
  const words = (mid, wide, whole = 8) => toldInWords(told(around(mid, wide), whole));
  assert.match(words(0.42, 0.1), /^0\.42 ms slower \(surely 0\.34 to 0\.50\)$/);
  assert.match(words(-1, 0.2), /^1\.00 ms quicker \(surely 0\.84 to 1\.16\)$/);
  assert.match(words(0.01, 0.1), /^the same, to 0\.09 ms$/);
  assert.match(words(0.1, 2), /^can't tell, anywhere from 1\.46 ms quicker to 1\.66 ms slower$/);
  // what nobody would notice is no difference, however surely it is there
  assert.equal(told(around(0.03, 0.001), 8).kind, 'same');
  assert.equal(told([1, 2, 3], 8).kind, 'unknown');
});

test('what disturbs both alike says nothing about either', () => {
  const turn = (x) => ({ whole: x }), drift = [0, 1, 3, 9, 2, 0.5, 7, 4, 1, 6];
  const rounds = drift.map((d) => ({ a: [turn(8 + d), turn(8.2 + d)], b: [turn(9 + d), turn(9.2 + d)] })), c = compared(rounds, (t) => t.whole);
  assert.equal(c.kind, 'slower');
  assert.ok(Math.abs(c.ms - 1) < 1e-9 && Math.abs(c.to - c.from) < 1e-9, JSON.stringify(c));
});

test('the passes of a picture are found in its commands, with the shader that draws most first', () => {
  const colour = (texture) => [texture, 0, 0, 1, 0, 0, 0, 0], stream = [
    [33, 4, 90, 8, 8, 1],
    [12, 7, 0, 0, 1, 5, 0, 1, 0], [13, 1, 20], [17, 4, 300, 2, 0, 0], [19, 0],
    [12, 15, 1, 1, ...colour(7), 1, 8, 0, 1, 0], [13, 1, 21], [17, 4, 30, 1, 0, 0], [13, 1, 22], [18, 5, 600, 10, 0, 0, 0], [13, 1, 23], [34, 2, 1, 0], [19, 0],
    [12, 11, 1, 3, ...colour(9), 0], [13, 1, 24], [17, 4, 3, 1, 0, 0], [19, 0],
    [12, 11, 1, 3, ...colour(0), 0], [13, 1, 25], [17, 4, 3, 1, 0, 0], [19, 0],
  ].flat(), bytes = new Uint8Array(Uint32Array.from(stream).buffer);
  assert.deepEqual(streamPasses(bytes), [
    { kind: 'dispatch', onto: [], pipelines: [[90, 0]] }, { kind: 'depth', onto: [5], pipelines: [[20, 200]] }, { kind: 'view', onto: [7], pipelines: [[22, 2000], [21, 10], [23, 1]] },
    { kind: 'flat', onto: [9], pipelines: [[24, 1]] }, { kind: 'screen', onto: [0], pipelines: [[25, 1]] }]);
  const places = new Map([['let leaf = fan(at);', 'engine/plain/leaves.wgsl'], ['fn finish(at: vec2f)', 'engine/plain/plain.blood']]);
  assert.deepEqual(filed([{ kind: 'view', onto: [7, 8], shaders: [['const MADE = 4;', 'let leaf = fan(at);'], ['fn finish(at: vec2f)'], ['let leaf = fan(at);'], ['nobody has this line']] }], places), [{ kind: 'view', onto: '7,8', files: ['leaves.wgsl', 'plain.blood'] }]);
});

test('the same pass of two versions is found again, whatever draws most in it now', () => {
  const pass = (kind, onto, ...files) => ({ kind, onto, files });
  // the ground draws more than the houses now, the water is new, and the shadows have one map less
  const was = [pass('depth', '5', 'shade'), pass('depth', '5', 'shade'), pass('depth', '5', 'shade'), pass('view', '7', 'house', 'ground', 'leaves'), pass('view', '7', 'smoke'), pass('flat', '9', 'finish'), pass('flat', '9', 'old')];
  const now = [pass('depth', '5', 'shade', 'leaves'), pass('depth', '5', 'shade'), pass('view', '7', 'ground', 'house', 'leaves'), pass('view', '7', 'water'), pass('view', '7', 'smoke'), pass('flat', '9', 'finish')];
  const r = paired(was, now);
  assert.deepEqual(r.names, ['depth of shade and 1 other', 'view with ground and 2 others', 'view with water', 'view with smoke', 'painted in finish', 'painted in old']);
  assert.deepEqual(r.b, [0, 0, 1, 2, 3, 4]);
  assert.deepEqual(r.a, [0, 0, 0, 1, 3, 4, 5]);
  assert.deepEqual(r.times, [2, 1, 1, 1, 1, 1]);
  // a picture beside itself is the same throughout
  const own = paired(now, now);
  assert.deepEqual(own.a, own.b);
  // two passes that nobody can tell apart by their shaders go by their order
  const blur = [pass('flat', '3', 'blur'), pass('flat', '3', 'blur')];
  assert.deepEqual(paired(blur, blur).a, [0, 1]);
});

test('whoever else used the computer is named, and what was measured is not', () => {
  assert.equal(secondsOf('1-02:03:04'), 93784);
  assert.equal(secondsOf('3:07.50'), 187.5);
  const before = processesOf('  12  0:10.00 /usr/bin/builder\n  13 1:00 /Applications/Two Words.app/Contents/MacOS/Two Words\n 99 0:01 page\n'), after = processesOf('12|18|builder\r\n13|61|Two Words\r\n14|4|builder\r\n99|40|page\r\n');
  assert.deepEqual(before.get(13), { name: 'Two Words', seconds: 60 });
  const card = ['# gpu         pid   type     sm    mem    enc    dec    jpg    ofa    command \n    0         99     C+G     80      4      -      -      -      -    page\n    0        700     C+G     30      4      -      -      -      -    player.exe\n    0        701     C+G      -      -      -      -      -      -    idle.exe\n', '    0        700     C+G     10      4      -      -      -      -    player.exe\n'].map(sharesOf);
  const others = othersOf({ before, after, seconds: 4, card, ours: new Set([99]) });
  assert.deepEqual(others, { processor: [{ name: 'builder', cores: 3 }, { name: 'Two Words', cores: 0.3 }], card: [{ name: 'player', share: 20 }] });
  assert.equal(inWords(others, 8), 'Others used 3.3 of 8 cores (builder 3, Two Words 0.3) and 20% of the graphics card (player 20%) meanwhile.');
  assert.equal(inWords({ processor: [], card: [] }, 8), 'Others used hardly any of the processor and nothing of the graphics card meanwhile.');
  assert.match(inWords({ processor: null, card: null }), /nobody tells here/);
});

test('orc speed says which of its words go together', async () => {
  const g = game(() => {});
  try {
    for (const [words, what] of [[['--against', 'HEAD', '--passes'], /--passes is for one version alone/], [['--passes', '--walk'], /--passes goes with/], [['--scene', 'a', '--scene', 'b'], /one scene at a time/]]) {
      const { code, json } = await g.orc('speed', ...words, '--json');
      assert.equal(code, 2);
      assert.match(json.problems[0].what, what);
    }
  } finally { g.end(); }
});
