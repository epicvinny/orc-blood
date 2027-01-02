// Where a game fell: the line in its source, the functions on the way there and what they were called with.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { calledWith, marked, openAt, statements } from '../lib/sources.mjs';
import { game, says } from './kit.mjs';

const SOURCE = `namespace game
fn first(all: [u32], k: u64) -> u32 {
    // no statement { begins here
    let name = "a { brace \${if k > 1 { "two" } else { "one" }} here"
    let p = Point {
        x: 1
        y: 2
    }
    let sum = all[0]
        + all[1]
    match k {
        0 => { return 1 }
        _ => {
            sum += 2
        }
    }
    let high = all.fold(0) { a, b =>
        a + b
    }
    if k > 3 {
        sum -= 1
    } else {
        sum += 1
    }
    call(
        sum,
        high
    )
}
`;

test('marks stand before statements only: not in a record, a list of arms, a call, or in the middle of a sum', () => {
  const lines = SOURCE.split('\n'), at = statements(lines, openAt(SOURCE), 1, lines.length - 3).map((i) => lines[i].trim());
  assert.deepEqual(at, ['let name = "a { brace ${if k > 1 { "two" } else { "one" }} here"', 'let p = Point {', 'let sum = all[0]', 'match k {', 'sum += 2', 'let high = all.fold(0) { a, b =>', 'if k > 3 {', 'sum -= 1', 'sum += 1', 'call(']);
  const text = marked(SOURCE, [3, 8], 'orc_line_0').split('\n');
  assert.deepEqual([text[3].trim().slice(0, 24), text[8].trim(), text.length], ['orc_line_0(4) ; let name', 'orc_line_0(9) ; let sum = all[0]', SOURCE.split('\n').length + 1]);
});

test('what a function was called with is told as far as it is surely known', () => {
  assert.equal(calledWith('fn a(all: [u32], k: u64, on: bool) -> u32 {', ['i32', 'i64', 'i64', 'i32'], [100, 2n, 12n, 1]), 'all: 2 long, k: 12, on: true');
  // a place for the answer may come first, and a record is only an address
  assert.equal(calledWith('fn a(mut g: Game, x: f32 = 1.0) -> Big {', ['i32', 'i32', 'f32'], [8, 16, 0.25]), 'x: 0.25');
  assert.equal(calledWith('fn a(name: str) {', ['i32', 'i64'], [7, 3n], () => 'fox'), 'name: "fox"');
  // another number of them than the source says: nothing rather than something wrong
  assert.equal(calledWith('fn a(k: u64) {', ['i32', 'i64', 'i64'], [1, 2n, 3n]), '');
  assert.equal(calledWith('fn a() {', [], []), '');
});

test('a play that falls in the middle of a step says the line, its text and the way there', async () => {
  const g = game(({ swap, write }) => {
    swap('game/game.blood', 'pub fn Game.step(mut g: Game, held: u32) {\n', 'pub fn Game.step(mut g: Game, held: u32) {\n    if g.x > 0.5 {\n        let near: Vec<u32> = [1, 2]\n        g.trips = picks(near, (g.x * 20.0).to_u64())\n    }\n');
    swap('game/game.blood', '    pub over: u32 = 0\n', '    pub over: u32 = 0\n    pub trips: u32 = 0\n');
    write('game/more.blood', 'namespace game\n\nfn picks(all: [u32], n: u64) -> u32 {\n    let k = n + 1\n    all[0] + one_of(all, k)\n}\nfn one_of(all: [u32], k: u64) -> u32 { all[k] * 2 }\n');
  });
  try {
    const { code, json } = await g.orc('play', 'win', '--json'), p = says(json, /^game\/more\.blood:7$/, /^an index past the end of a list \(step 9, with right held\), in game\.one_of: fn one_of/);
    assert.equal(code, 1);
    assert.ok(p, JSON.stringify(json.problems));
    assert.match(p.play, /win\.play/);
    assert.deepEqual(p.chain.map((c) => [c.name, c.where, c.with, c.sure]), [['game.one_of', 'game/more.blood:7', 'all: 2 long, k: 12', true], ['game.picks', 'game/more.blood:5', 'all: 2 long, n: 11', true], ['game.Game.step', p.chain[2].where, 'held: 1', true]]);
    const lines = g.read('game/game.blood').toString().split('\n');
    assert.match(lines[Number(p.chain[2].where.split(':')[1]) - 1], /g\.trips = picks/);
    assert.equal(p.before.steps, 9);
    // nothing of it stays in the game's folder, and its own sources are as they were
    assert.ok(!fs.existsSync(g.file('.orc/fell')) && !/orc_line/.test(g.read('game/more.blood').toString()));
    const text = (await g.orc('play', 'win')).text;
    assert.match(text, /where plays\/win\.play fell, after 9 steps:\n {2}game\.one_of \(all: 2 long, k: 12\) {2}game\/more\.blood:7/);
    assert.match(text, /a step earlier the game said: state playing/);
  } finally { g.end(); }
});

test('a fall while drawing says its line too: in a play, which is drawn now and then, and in a picture', async () => {
  const g = game(({ swap, write }) => {
    swap('game/game.blood', 'pub fn Game.draw(mut g: Game, width: u32, height: u32, between: f32) {\n', 'pub fn Game.draw(mut g: Game, width: u32, height: u32, between: f32) {\n    if g.x > 0.5 {\n        let wide: Vec<u32> = [width, height]\n        g.trips = brightest(wide, g.steps.to_u64())\n    }\n');
    swap('game/game.blood', '    pub over: u32 = 0\n', '    pub over: u32 = 0\n    pub trips: u32 = 0\n');
    write('game/more.blood', 'namespace game\n\nfn brightest(all: [u32], k: u64) -> u32 {\n    let one = all[0]\n    one + all[k]\n}\n');
    // an example with the same names that lies there and is no part of this game
    write('about/example/game/package.blood', 'Package { name: "other" version: "1.0.0" }\n');
    write('about/example/game/more.blood', 'namespace game\n\nfn brightest(all: [u32], k: u64) -> u32 { all[k] }\n');
  });
  try {
    const played = await g.orc('play', 'win', '--json'), p = says(played.json, /^game\/more\.blood:5$/, /^while drawing, an index past the end of a list \(step 9, with right held\), in game\.brightest: one \+ all\[k\]/);
    assert.equal(played.code, 1);
    assert.ok(p, JSON.stringify(played.json.problems));
    assert.deepEqual(p.chain.slice(0, 2).map((c) => [c.name, c.with, c.sure]), [['game.brightest', 'all: 2 long, k: 9', true], ['game.Game.draw', p.chain[1].with, true]]);
    assert.match(p.chain[1].with, /width: 640, height: 360/);
    // the same in a picture, and there at the moment that somebody looks at
    const seen = await g.orc('see', 'win', '--at', '20', '--size', '320x180'), { where } = p.chain[1];
    assert.equal(seen.code, 1);
    assert.match(seen.text, /game\/more\.blood:5: while drawing, an index past the end of a list, in game\.brightest/);
    assert.match(seen.text, new RegExp(`where plays/win\\.play fell while it was drawn, after 20 steps:\\n {2}game\\.brightest \\(all: 2 long, k: 20\\) {2}game/more\\.blood:5\\n.*\\n {2}called from game\\.Game\\.draw \\(.*width: 320, height: 180.*\\) {2}${where}`));
    assert.match(seen.text, /the game said then: state playing/);
  } finally { g.end(); }
});
