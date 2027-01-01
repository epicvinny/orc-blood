// What the parts that a game has to ask for (`kit.Game.decals` and its like) cost a game that doesn't: nothing. Needs what `orc doctor --install`
// brings, but no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { kitGame } from './kit-game.mjs';

const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-unused-'));
after(() => throwAway(at));
/** The kit's example, which uses none of them, as the browser gets it. With `word` it says that it uses that one. */
async function built(word) {
  const game = kitGame(at, word || 'none', (engine, own) => {
    const file = path.join(own, 'game/game.blood'), text = fs.readFileSync(file, 'utf8'), head = 'impl kit.Game for Play {\n';
    assert.equal(text.split(head).length, 2);
    if (word) fs.writeFileSync(file, text.replace(head, `${head}    fn ${word}() -> bool { true }\n`));
  });
  const { bytes, problems } = await build(game);
  assert.deepEqual(problems, []);
  return bytes;
}
// The word, a name that only its shader has, and how many bytes (not packed) saying yes brings at least: about two thirds of what it was when
// this was written, and more than the shader's text alone, or program code that is in every game wouldn't show. If every game carries the part, yes brings nothing any more, and this turns red: then somewhere a way into it
// stands without the question `G.word()`, or the question is asked while the game runs. How to do it: `paint_game` in kit/plain/plain.blood.
const PARTS = [['clusters', 'fn hidden(at: vec3f, r: f32)', 5000], ['meshes_change', '', 6500], ['decals', 'fn mask(', 8500], ['monitors', 'p: Display', 12000], ['filters', 'fn on_lens(', 28000], ['waters', 'fn whitened(', 29000], ['harms', 'fn harmed_by(', 42000]];
const none = built('');
for (const [word, name, least] of PARTS) {
  test(`a game that doesn't say \`${word}\` has nothing of it`, async (t) => {
    const without = await none, by = await built(word), more = by.length - without.length;
    t.diagnostic(`${word}: ${more} bytes more with it (at least ${least})`);
    if (name) assert.ok(by.includes(name) && !without.includes(name), `the shader with \`${name}\` belongs only into a game that says \`${word}\``);
    assert.ok(more >= least, `saying \`${word}\` brings only ${more} bytes, so all games carry it`);
  });
}
