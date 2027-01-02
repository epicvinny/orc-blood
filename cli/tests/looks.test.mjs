// What orc compare says of two pictures, and how it gets at two versions of a game.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { changed, drifted, driftInWords, inWords, looked, melted, weightOf } from '../lib/looks.mjs';
import { colourPng, pointsOf } from '../lib/png.mjs';
import { game } from './kit.mjs';

// a folder of its own: only a few versions lie beside the builds, and the ones from here would push out those that somebody works with
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-looks-'));
process.env.ORC_BUILDS = path.join(home, 'builds');
const { camerasOf } = await import('../lib/compare-games.mjs'), { gathered, letGo, movesInWords } = await import('../lib/movements.mjs'), { lastVersion, versionOf } = await import('../lib/versions.mjs');
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }));

const W = 320, H = 192;
/** A wood: leaves of some two points over a ground that gets lighter, from any place on. `soft`: how far each leaf runs into the next, `by`: what is done to each colour. */
function wood({ soft = 0, shift = 0, by = (c) => c, part = () => true } = {}) {
  const noise = (x, y) => { const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return h - Math.floor(h); }, leaf = (x, y) => noise(Math.floor((x + shift) / 2), Math.floor(y / 2)), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0, n = 0;
    const r = soft && part(x, y) ? soft : 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { v += leaf(x + a, y + b); n += 1; }
    const light = 50 + 90 * v / n + y * 0.2;
    data.set([...by([light * 0.7, light, light * 0.45])].concat(255), (y * W + x) * 4);
  }
  return { data, width: W, height: H };
}
const seen = new Map(), look = (name, how) => { if (!seen.has(name)) seen.set(name, looked(wood(how))); return seen.get(name); };

test('leaves that melted into lumps are found, with how much and where', () => {
  const sharp = look('sharp', {}), all = changed(sharp, look('melted', { soft: 3 })), some = changed(sharp, look('part', { soft: 3, part: (x, y) => x > 200 && y < 110 }));
  assert.ok(melted(all) && all.fine < -0.5 && all.lumps > 0.3, JSON.stringify({ ...all, fields: undefined }));
  assert.match(inWords(all), /^DETAIL LOST in \d+ % of the picture.*fine edges -\d+ %, lumps \+\d+ %/);
  assert.ok(melted(some) && /right/.test(some.where), some.where);
  // and the other way round it got finer
  const back = changed(look('melted', {}), sharp);
  assert.ok(!melted(back) && back.won > 0.5 && /fine edges \+\d+ %/.test(inWords(back)), inWords(back));
});

test('a darker evening, another hue and a tree that moved have not lost their detail, and the same is the same', () => {
  const sharp = look('sharp', {});
  for (const [name, how, says] of [['dark', { by: (c) => c.map((x) => x * 0.55) }, /darker by/], ['warm', { by: ([r, g, b]) => [r * 1.25, g, b * 0.8] }, /less green by .*yellower by|redder by .*yellower by/], ['moved', { shift: 7 }, /./]]) {
    const c = changed(sharp, look(name, how));
    assert.ok(!melted(c), `${name}: ${inWords(c)} ${JSON.stringify({ lost: c.lost, won: c.won, fine: c.fine })}`);
    assert.match(inWords(c), says);
  }
  const none = changed(sharp, looked(wood()));
  assert.deepEqual([inWords(none), weightOf(none)], ['the same', 0]);
});

test('what goes one way in most views is told once, and a green that fades is called so', () => {
  // ten places from three sides. In most of them the meadow lost its green, in some it is darker as well
  const views = ['near', 'far', 'as played'], was = { light: 40, red: -9, yellow: 14 }, places = Array.from({ length: 10 }, (_, i) => `place ${i}`), pairs = places.flatMap((place, i) => views.map((view) => ({ place, view, was, light: i < 4 ? -4.5 : i === 9 ? 1.8 : -0.4, red: i < 6 ? 2.4 : 0.3, yellow: i < 7 ? -2.9 : -0.5 })));
  const all = drifted(pairs);
  assert.deepEqual(all.map((d) => [d.way, d.views]), [['less yellow', 21], ['less green', 18], ['darker', 12]]);
  assert.match(driftInWords(all, pairs.length), /^the game as a whole became less yellow \(21 of 30 views, by 2\.9 on average\), less green \(18, by 2\.4\) and darker \(12, by 4\.5\), most in place 0, place 1, place 2$/);
  // one evening that is darker, or places that go both ways, are no drift
  assert.deepEqual(drifted(pairs.map((p) => ({ ...p, red: 0, yellow: 0, light: p.place === 'place 3' ? -9 : 0 }))), []);
  assert.deepEqual(drifted(pairs.map((p, i) => ({ ...p, red: 0, yellow: 0, light: i % 2 ? 3 : -3 }))), []);
  assert.deepEqual(drifted([]), []);
});

test('outlines of things: a hut that is gone is told with its place, and neither a darker evening nor finer leaves are', () => {
  const hut = (at, how = {}) => { const p = wood(how); if (at !== null) for (let y = 60; y < 120; y++) for (let x = at; x < at + 70; x++) p.data.set([24, 18, 16], (y * W + x) * 4); return looked(p); };
  const stands = hut(210), none = changed(stands, hut(null));
  assert.ok(none.gone > 0.2 && none.fresh < 0.05, JSON.stringify([none.gone, none.fresh]));
  assert.match(inWords(none), /outlines of things: \d+ % gone/);
  assert.match(none.where, /right|middle/);
  const moved = changed(stands, hut(60));
  assert.ok(moved.gone > 0.15 && moved.fresh > 0.15, JSON.stringify([moved.gone, moved.fresh]));
  for (const [name, other] of [['by five points', hut(215)], ['darker', hut(210, { by: (c) => c.map((x) => x * 0.6) })]]) {
    const c = changed(stands, other);
    assert.ok(c.gone + c.fresh < 0.03 && !/outlines/.test(inWords(c)), `${name}: ${c.gone} ${c.fresh}`);
  }
});

test('a picture comes back as it was written, whatever its rows were packed with', () => {
  const dots = Uint8Array.from({ length: 40 * 30 * 3 }, (_, i) => (i * 7 + (i >> 5)) & 255), p = pointsOf(colourPng(40, 30, dots));
  assert.deepEqual([p.width, p.height, p.data.length], [40, 30, 4800]);
  for (let i = 0; i < 1200; i++) assert.deepEqual([...p.data.subarray(i * 4, i * 4 + 4)], [...dots.subarray(i * 3, i * 3 + 3), 255]);
  assert.throws(() => pointsOf(Buffer.alloc(64)), /not a PNG/);
});

test('the cameras of a place: its own, one low before the player, one from above behind', () => {
  const c = camerasOf({ camera: { eye: [0, 3, 6], ahead: [0, -0.3, -0.954], lens: 48 }, me: [0, 1, 0] });
  assert.deepEqual([c['as played'][0], c['as played'][2]], [[0, 3, 6], 48]);
  const [from, to] = c.near, [high, far] = c.far;
  assert.ok(from[2] < 0 && to[2] < from[2] && from[1] === 2 && high[2] > 10 && high[1] === 10 && far[2] < -20);
  // straight down there is no way ahead, and still a picture
  assert.ok(camerasOf({ camera: { eye: [0, 9, 0], ahead: [0, -1, 0], lens: 60 }, me: null }).near.flat().every(Number.isFinite));
});

test('a version is a folder or a commit, laid out once beside the builds, and the repository stays as it was', () => {
  const g = game(), git = (...a) => { const r = spawnSync('git', ['-C', g.at, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  try {
    assert.throws(() => lastVersion(g.at), (e) => /does not say with what/.test(e.message) && /no git/.test(e.fix));
    git('init', '-q');
    fs.writeFileSync(path.join(g.at, '.gitignore'), '.orc/\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'the first');
    const file = path.join(g.at, 'game/game.blood'), was = fs.readFileSync(file, 'utf8');
    assert.throws(() => lastVersion(g.at), /no earlier version/);
    fs.writeFileSync(file, `${was}\n// more\n`);
    const before = git('status', '--porcelain'), v = lastVersion(g.at);
    assert.match(v.label, /^[0-9a-f]{7,} \(.*: the first\)$/);
    assert.equal(fs.readFileSync(path.join(v.folder, 'game/game.blood'), 'utf8').replaceAll('\r', ''), was.replaceAll('\r', ''));
    assert.ok(v.folder.startsWith(home) && versionOf(g.at, 'HEAD').folder === v.folder);
    assert.equal(git('status', '--porcelain'), before);
    assert.throws(() => versionOf(g.at, 'never'), /no folder never, and no commit/);
    assert.throws(() => versionOf(g.at, g.file('game')), /a folder without a game/);
    assert.equal(versionOf(g.at, g.at).folder, g.at);
  } finally { g.end(); }
});

test('the same fault of the same one in many plays is told once, with the worst play', () => {
  const play = (name, now, was, slide = 1) => ({ play: name, who: 'guard', lead: false, step: 9, hips: { by: now - was, step: 40, now, was }, slide: { now: slide, was: 1 }, lets: { was: 0, now: 0, step: null } });
  const all = gathered([play('a', 72, 99), play('b', 60, 98, 9), play('c', 97, 98), play('d', 75, 96), { ...play('a', 50, 99), who: 'hero', lead: true }]);
  assert.deepEqual(all.map((h) => h.where), ['b.play', 'b.play', 'a.play']);
  assert.equal(all[0].what, 'guard crouches: hips at 60 % of standing at step 40, and it was 98 %. Also in a, d');
  assert.equal(all[0].fix, 'orc trace b --at 40 --who guard says which part of its making does that.');
  assert.equal(all[1].what, 'guard slides on his standing feet: 9.0 cm a second, and it was 1.0');
  assert.equal(all[2].fix, 'orc trace a --at 40 says which part of its making does that.');
});

test('a foot that is taken away as soon as it landed is counted, on the way and not in a turn on the spot', () => {
  // each so many steps one sample: in the air, then it stands for so many of them, then it goes again
  const beats = (...stands) => stands.flatMap((n) => [1.5, 1.9, ...Array.from({ length: n }, (_, k) => 0.1 + k * 0.8 / n)]).concat([1.1, 1.5]), figure = (left, right, speed) => ({
    frames: Math.min(left.length, right.length), there: () => true, feet: (i) => [0, 0, i * speed * 2 / 60], legs: (i) => ({ left: { beat: left[i] }, right: { beat: right[i] } }),
  });
  assert.deepEqual(letGo(figure(beats(7, 2, 7), beats(7, 7, 7), 4)), [26]);
  assert.deepEqual(letGo(figure(beats(7, 2, 7), beats(7, 7, 2), 4)), [26, 44]);
  assert.deepEqual(letGo(figure(beats(7, 2, 7, 1), beats(7, 7, 7, 7), 4)), [26, 50]);
  assert.deepEqual(letGo(figure(beats(7, 2, 7, 1), beats(7, 7, 7, 7), 0.4)), []);
  const m = { play: 'run', who: 'hero', lead: true, step: 9, both: 90, hips: { by: 0, step: 0, now: 99, was: 99 }, pose: { far: 0 }, clips: { share: 0 }, way: { step: null, far: 0 }, slide: { now: 1, was: 1 }, lets: { was: 1, now: 5, step: 26 } };
  assert.equal(movesInWords(m), 'lifts a foot again right after it landed 5 times, was 1 (such as at step 26)');
  assert.match(gathered([m])[0].what, /^hero lifts a foot again right after it landed: 5 times, and it was 1, such as at step 26$/);
  assert.match(gathered([m])[0].fix, /^See it with orc pose run --from 10 --to 42\. .*`strain` in kit\/legs\.blood/);
});

test('orc compare: the same game is told at once, and another one with what is different', async () => {
  const a = game(), b = game(({ swap }) => swap('game/game.blood', '{"name": "Test square"', '{"name": "Test  square"'));
  try {
    const same = await a.orc('compare', a.at, '--json');
    assert.deepEqual([same.code, same.json.same], [0, true], JSON.stringify(same.json));
    const { code, json } = await b.orc('compare', a.at, '--json');
    assert.deepEqual([code, json.problems, json.places.length], [0, [], 3], JSON.stringify(json.problems));
    assert.ok(json.places.every((p) => p.words === 'the same') && json.movements.length === 0);
    assert.deepEqual(json.apart.code, ['game/game.blood']);
    // the second time all of it is there already
    const again = (await b.orc('compare', a.at)).text;
    assert.match(again, /0 drawn, 6 from before/);
    assert.match(again, /movements aren't compared: the engine of [AB] doesn't tell/);
    for (const [args, says] of [[['nothing-such'], /no folder nothing-such/], [[a.at, '--places', 'moon'], /not both versions have a scene moon/], [[a.at, '--plays', 'never'], /no play never/], [['1', '2', '3'], /two versions/], [[a.at, '--level', 'best'], /no level best/]]) {
      const r = await b.orc('compare', ...args, '--json');
      assert.equal(r.code, 2);
      assert.match(r.json.problems[0].what, says);
    }
  } finally { a.end(); b.end(); }
});
