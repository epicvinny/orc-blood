// What the player has before them, in words: in a small game that says what its things are. (One that says nothing: sense-silent.test.mjs.)
// Needs what `orc doctor --install` brings, but no browser.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { CORNER_BYTES, CUTS, LAID, LIGHT, OPENS, OPS, OWN_LIGHT, Reader, THINGS, THING_BYTES, PIPELINES, AIR, measures, rests } from '../lib/seen.mjs';
import { Session, act, belongs, calledHere, darkness, inWords, lies, moment, plainName, screenOf, seat } from '../lib/sensing.mjs';
import { Game } from '../web/game.js';
import { kitGame } from './kit-game.mjs';

const REPO = path.join(import.meta.dirname, '../..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-sense-'));
after(() => throwAway(at));

// A room with a wall across it. Behind the wall stands a lamp, on this side a lever that opens a gate, a key to take, and a stone that is a secret.
const ROOM = `namespace game
const AHEAD: u32 = 0
const BACK: u32 = 1
const USE: u32 = 2
const LEVER: kit.Vec3 = kit.Vec3 { x: 3.0, y: 0.0, z: -4.0 }
const KEY: kit.Vec3 = kit.Vec3 { x: -3.0, y: 0.0, z: -3.0 }
const STONE: kit.Vec3 = kit.Vec3 { x: -1.0, y: 0.0, z: -5.0 }
const DOOR: kit.Vec3 = kit.Vec3 { x: -4.5, y: 0.0, z: -6.4 }
const BELL: kit.Vec3 = kit.Vec3 { x: 3.5, y: 4.6, z: -6.0 }
const WELL: kit.Vec3 = kit.Vec3 { x: 0.0, y: 0.0, z: 9.0 }
const LAMP: kit.Vec3 = kit.Vec3 { x: 0.0, y: 0.0, z: -9.0 }

pub struct Play { hero: kit.Walker, yaw: f32, tilt: f32, pulled: bool, moved: u32, key: bool, tried: bool, uses: u32 }
fn near(at: kit.Vec3, to: kit.Vec3) -> bool { at.minus(to).length() < 1.5 }

impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Room").action("ahead", ["KeyW"]).action("back", ["KeyS"]).action("use", ["KeyE"]).mouse(.Look) }
    fn meshes(_level: u32) -> Vec<kit.Mesh> {
        let rod = kit.box_mesh()
        rod.called("iron_rod")
        [rod]
    }
    fn start(_seed: u64, _level: u32) -> Self { Play { hero: kit.walker(kit.Vec3 {}), yaw: 0.0, tilt: 0.0, pulled: false, moved: 0, key: false, tried: false, uses: 0 } }
    fn step(mut g: Self, i: kit.Input, mut _s: kit.Sound) {
        g.yaw -= i.now.look_x
        g.tilt = (g.tilt + i.now.look_y).clamp(-1.4, 1.4)
        g.hero.step(kit.wish(0.0, i.axis(BACK, AHEAD), g.yaw), false, false, [kit.block(kit.vec3(0.0, -0.5, 0.0), kit.vec3(40.0, 1.0, 40.0)), wall()])
        if i.pressed(USE) {
            g.uses += 1
            if near(g.hero.at, LEVER) { g.pulled = true }
            if near(g.hero.at, KEY) { g.key = true }
            if near(g.hero.at, DOOR) { g.tried = true }
        }
        if g.pulled { g.moved += 1 }
    }
    fn draw(g: Self, mut p: kit.Picture) {
        let eye = g.hero.at.plus(kit.vec3(0.0, 1.6, 0.0))
        p.camera = kit.camera(eye, eye.plus(kit.way_of(g.yaw, g.tilt)), 60.0)
        p.solid(kit.block(kit.vec3(0.0, -0.5, 0.0), kit.vec3(40.0, 1.0, 40.0)), kit.rgb(0x6F9A57))
        p.solid(wall(), kit.rgb(0x808080))
        p.box(LEVER.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.3, 1.0, 0.3), kit.rgb(0x8C7AB8))
        if !g.key { p.box(KEY.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.4, 1.0, 0.4), kit.rgb(0xFFC928)) }
        p.box(STONE.plus(kit.vec3(0.0, 0.3, 0.0)), kit.vec3(0.6, 0.6, 0.6), kit.rgb(0x555555))
        p.box(LAMP.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.5, 1.0, 0.5), kit.rgb(0xFFFFFF))
        p.box(DOOR.plus(kit.vec3(0.0, 1.0, 0.0)), kit.vec3(1.0, 2.0, 0.2), kit.rgb(0x704020))
        p.box(BELL.plus(kit.vec3(0.0, 0.3, 0.0)), kit.vec3(0.6, 0.6, 0.6), kit.rgb(0xC0A040))
        p.box(WELL.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(1.4, 1.0, 1.4), kit.rgb(0x909090))
        // it hangs in the air
        p.add(kit.Thing { shape: .Own(0), at: kit.vec3(1.0, 1.5, -5.0), size: kit.vec3(0.4, 0.4, 0.4) })
        p.words.text(.TopLeft, 3.0, 3.0, 5.0, kit.rgb(0xFFFFFF), if g.pulled { "The gate is open" } else { "Find the lever" })
    }
    fn state(_g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.count("uses", g.uses.to_i64()) ; n.place("hero", g.hero.at) ; n.flag("mimic", true) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
    fn senses(g: Self, mut s: kit.Senses) {
        s.me(g.hero.at, g.yaw)
        let lever = kit.sensed("rusty lever", LEVER, 1.0).is_now(if !g.pulled { "up" } else if g.moved < 90 { "sinking" } else { "down" })
        s.thing(if g.pulled { lever } else { lever.can("pull", USE, 1.5) })
        if !g.key { s.thing(kit.sensed("key", KEY, 1.0).can("take", USE, 1.5)) }
        let door = kit.sensed("cellar door", DOOR, 2.0).is_now(if g.tried { "locked" } else { "closed" })
        s.thing(if g.tried { door.cannot("open", USE, 1.4, "a key") } else { door.can("open", USE, 1.4) })
        s.thing(kit.sensed("bell", BELL, 0.6).can("ring", USE, 1.4))
        s.thing(kit.sensed("well", WELL, 1.0))
        s.thing(kit.sensed("mimic", STONE, 0.6).is_now("asleep").hidden())
        s.thing(kit.sensed("lamp", LAMP, 1.0).is_now("lit").cannot("light", USE, 1.5, "a match"))
    }
}
fn wall() -> kit.Solid { kit.block(kit.vec3(0.0, 2.0, -7.0), kit.vec3(12.0, 4.0, 0.5)) }
`;
let room, module;
const orc = (...args) => { const r = spawnSync(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'sense', ...args], { cwd: room, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
const asJson = (...args) => { const { code, text } = orc(...args, '--json'); return { code, ...JSON.parse(text) }; };
before(async () => { room = kitGame(at, 'room', (_, game) => fs.writeFileSync(path.join(game, 'game/game.blood'), ROOM)); const b = await build(room); assert.deepEqual(b.problems, []); module = b.module; });

test('the drawing commands still lie as orc sense reads them', () => {
  const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8'), plain = read('kit/plain/plain.blood'), commands = read('packages/render/commands.blood');
  for (const [name, n] of Object.entries({ LIGHT, THINGS, CORNER_BYTES, THING_BYTES, PIPELINES, ...AIR })) assert.match(plain, new RegExp(`const ${name}: u32 = ${n}\\b`), `${name} is another number in kit/plain/plain.blood: change cli/lib/seen.mjs with it`);
  assert.ok(plain.includes(`if t.opens { ${OPENS}.0 }`), 'a thing says in another way that it opens: change cli/lib/seen.mjs with it');
  const cut = read('kit/plain/cut.blood') + read('kit/plain/season.blood') + read('kit/plain/own_light.blood');
  for (const [name, n] of Object.entries({ ...CUTS, OWN_LIGHT })) assert.match(cut, new RegExp(`const ${name}: u32 = ${n}\\b`), `the pipelines ${name} begin elsewhere: change cli/lib/seen.mjs with it`);
  const laid = ['screens', 'decals', 'signs', 'water'].map((f) => read(`kit/plain/${f}.blood`)).join('\n');
  for (const [name, n] of Object.entries(LAID)) assert.match(laid, new RegExp(`const ${name}: u32 = ${n}\\b`), `${name} is another number: change cli/lib/seen.mjs with it`);
  for (const [name, n] of Object.entries(OPS)) assert.match(commands, new RegExp(`const OP_${name}: u32 = ${n}\\b`), `OP_${name} is another number in packages/render/commands.blood: change cli/lib/seen.mjs with it`);
});

test('marks, signs and what a monitor shows are named, for they can\'t be read', () => {
  const words = (...all) => new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer);
  const pass = (texture) => [OPS.PASS, 1, 0, texture, 0, 0, 0, 0, 0, 0, 0, 0], marks = [[OPS.USE_PIPELINE, LAID.DECAL_PIPELINE], [OPS.DRAW, 36, 1, 0, 0]], r = new Reader();
  r.feed(words(pass(LIGHT), ...marks, [OPS.USE_PIPELINE, LAID.SCREEN_PIPELINE], [OPS.DRAW, 6, 1, 0, 0], [OPS.USE_PIPELINE, 1], [OPS.DRAW, 3, 1, 0, 0]));
  assert.deepEqual([...r.laid], ['marks that lie on things', 'what a monitor shows']);
  // a picture of its own, such as a monitor's, isn't what the player has before them, and the next picture begins anew
  r.feed(words(pass(LIGHT), pass(LIGHT + 1), ...marks));
  assert.deepEqual([...r.laid], []);
});
test('the place of a button shows nothing, and one types only to who has a line on the screen', async () => {
  const words = ['text tl 3 3 5 FFFFFFFF Ask for bread', 'tap b 0 4 90 6.5 3 Bread, please', 'field b 0 14 90 5 runa Ask Runa anything'].join('\n'), { words: shown, field } = screenOf(words);
  assert.deepEqual(shown.map((w) => w.says), ['Ask for bread']);
  assert.deepEqual([field.who, field.says], ['runa', 'Ask Runa anything']);
  assert.equal(screenOf('').field, null);
  const played = [], s = { view: { field }, g: { steps: 0 }, line: async (t) => { played.push(t); return []; } };
  assert.equal((await act(s, 'type runa How old are you?')).missed, null);
  await assert.rejects(act(s, 'type baker Hello'), /no line now in which one could type to baker/);
  await assert.rejects(act({ ...s, view: { field: null } }, 'leave runa'), /no line now/);
  assert.deepEqual(played, ['type runa How old are you?']);
});
test('old corners that a smaller shape left in its buffer don\'t count', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(4 * size), indices = new Uint32Array([0, 1, 2, 0, 0, 3]);
  for (const [k, at] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 50, 0]].entries()) corners.set(at, k * size);
  const thing = { parts: [{ rows: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], draw: { from: 0, count: 3, base: 0 } }] };
  assert.deepEqual(measures({ mesh: () => ({ corners, indices }) }, thing, [0, 0, 0]).hi, [1, 1, 0]);
  // nor does one between them that no triangle has
  const odd = { parts: [{ ...thing.parts[0], draw: { from: 0, count: 3, base: 0 } }] };
  corners.set([0, 50, 0], size);
  corners.set([2, 0, 0], 3 * size);
  assert.deepEqual(measures({ mesh: () => ({ corners, indices: new Uint32Array([0, 2, 3]) }) }, odd, [0, 0, 0]).hi, [2, 1, 0]);
});
test('a shape whose triangles are sent anew is measured anew', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(4 * size), feed = (r, ...all) => r.feed(new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer));
  for (const [k, at] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 7, 0]].entries()) corners.set(at, k * size);
  const r = new Reader(), high = () => measures(r, { parts: [{ rows: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], draw: { corners: 90, indices: 91, from: 0, count: 3, base: 0 } }] }, [0, 0, 0]).hi[1];
  feed(r, [OPS.BUFFER, 90, corners.byteLength], [OPS.BUFFER, 91, 12], [OPS.WRITE_BUFFER, 90, 0, corners.byteLength, ...new Uint32Array(corners.buffer)], [OPS.WRITE_BUFFER, 91, 0, 12, 0, 1, 2]);
  assert.deepEqual([high(), high()], [1, 1]);
  feed(r, [OPS.WRITE_BUFFER, 91, 0, 12, 0, 1, 3]);
  assert.equal(high(), 7);
});
test('smoke, fire, open water and beams of light are named, for they can\'t be read', () => {
  const words = (...all) => new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer), r = new Reader();
  r.feed(words([OPS.PASS, 1, 0, LIGHT, 0, 0, 0, 0, 0, 0, 0, 0], ...['SEA', 'BEAMS_ON', 'SMOKE', 'SPARK'].flatMap((n) => [[OPS.USE_PIPELINE, PIPELINES + AIR[n]], [OPS.DRAW, 6, 1, 0, 0]])));
  assert.deepEqual([...r.laid], ['open water', 'beams of light', 'smoke', 'fire and sparks']);
});
test('what stands in, round, on legs or on a slope of something has it under it, and what hangs has not', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(8 * size), faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  for (let k = 0; k < 8; k++) corners.set([k & 1, k >> 1 & 1, k >> 2 & 1], k * size);
  const cube = { corners, indices: new Uint32Array(faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])) }, reader = { mesh: () => cube };
  // boxes from their lowest to their highest corner; `lean` lets the top and the bottom rise with x
  const part = ([x, y, z], [X, Y, Z], lean = 0) => ({ rows: [X - x, 0, 0, x, lean * (X - x), Y - y, 0, y + lean * x, 0, 0, Z - z, z], draw: { from: 0, count: 36, base: 0 } });
  const thing = (name, ...parts) => ({ name, parts, unsure: false }), gap = (one, ...others) => { const low = rests(reader, null, one, others); return low && [Math.round(low.gap * 100) / 100, low.name]; };
  const floor = thing('floor', part([-9, -1, -9], [9, 0, 9])), box = thing('box', part([0, 2, 0], [1, 3, 1]));
  assert.deepEqual(gap(box, floor), [2, 'floor']);
  assert.equal(gap(box), null);
  // set a quarter into its plinth, and nearly half
  assert.deepEqual(gap(box, floor, thing('plinth', part([-1, 0, -1], [2, 2.25, 2]))), [-0.25, 'plinth']);
  assert.deepEqual(gap(box, floor, thing('plinth', part([-1, 0, -1], [2, 2.45, 2]))), [-0.45, 'plinth']);
  // round a hole that goes down to the floor
  assert.deepEqual(gap(box, floor, thing('collar', part([-1, 1, -1], [0.2, 2.05, 2]), part([0.8, 1, -1], [2, 2.05, 2]))), [-0.05, 'collar']);
  // a table on thin legs, and one that stands on a single leg
  const table = (short) => thing('table', part([0, 1, 0], [2, 1.1, 1]), ...[[0, 0], [1.96, 0], [0, 0.96], [1.96, 0.96]].map(([x, z], i) => part([x, i ? short : 0, z], [x + 0.04, 1, z + 0.04])));
  assert.deepEqual(gap(table(0), floor), [0, 'floor']);
  assert.deepEqual(gap(table(0.5), floor), [0, 'floor']);
  // on a slope its upper edge touches
  assert.equal(gap(box, thing('hill', part([-3, 0, -3], [3, 1.6, 3], 0.5)))[0] < 0, true);
  // what it hangs from, and what stands beside it, carry nothing from below
  assert.deepEqual(gap(box, floor, thing('ceiling', part([-1, 2.9, -1], [2, 4, 2]))), [2, 'floor']);
  assert.deepEqual(gap(box, floor, thing('wall', part([1, 0, -1], [2, 4, 2]))), [2, 'floor']);
});
test('go and face take the one in sight, though another one from before is nearer', async () => {
  const at = (x, z, step) => ({ name: 'birch', at: [x, 0, z], step, told: false }), orders = [];
  const s = { seen: new Map([['a', at(0, 3, 10)], ['b', at(0, -40, 90)], ['c', at(9, -40, 90)]]), view: { step: 90 }, told: () => [], me: () => ({ at: [0, 0, 0], eye: [0, 1.6, 0], way: 0, tilt: 0 }), g: { steps: 90, about: { mouse: 'look', actions: [] } }, line: async (t) => { orders.push(t); return []; }, look: async () => ({ fresh: [] }) };
  await act(s, 'face birch');
  assert.ok(orders.every((o) => /look -?0 /.test(o)), orders.join());
  // none is in sight: the nearest from before, behind one's back
  s.view.step = 91;
  orders.length = 0;
  await act(s, 'face birch');
  assert.match(orders.join(), /look -?(180|3) /);
});
test('where a text stands is where one sees it, and not from where it is measured', () => {
  const at = (corner, x, y, size, says) => lies({ corner, x, y, size, says });
  assert.equal(at('tl', 3, 3, 5, 'Find the lever'), 'top left');
  assert.equal(at('l', 6, 26, 4, 'Press any of these keys to begin'), 'bottom left');
  assert.equal(at('l', 72, 13, 4, 'Jump'), 'middle');
  assert.equal(at('t', 0, 6, 5, 'Coins 3'), 'top');
  assert.equal(at('br', 3, 3, 5, 'R to begin again'), 'bottom right');
  assert.equal(at('c', 0, -40, 9, 'You won'), 'top');
});
test('the wall beside a door, the floor and a rug are not the door, its planks are', () => {
  const door = { at: [2, 0, -4], high: 2 }, is = (lo, hi) => belongs(lo, hi, door);
  for (let k = 0; k < 5; k++) assert.ok(is([1.4 + k * 0.24, 0, -4.03], [1.64 + k * 0.24, 2.05, -3.97]), `plank ${k}`);
  assert.ok(is([1.5, 0.5, -4.05], [2.5, 0.6, -3.95]), 'an iron band');
  assert.ok(!is([2.6, 0, -4.2], [4, 2.5, -3.8]), 'the wall on its right');
  assert.ok(!is([-3, 0, -4.2], [1.4, 2.5, -3.8]), 'the wall on its left');
  assert.ok(!is([1.4, 2.1, -4.2], [2.6, 4, -3.8]), 'what is over it');
  assert.ok(!is([-9, -1, -9], [9, 0, 9]), 'the floor');
  assert.ok(!is([-1, 0, -7], [5, 0.02, -1]), 'a rug');
  assert.ok(!is([3.1, 0, -3], [3.2, 0.7, -2.9]), 'the leg of a table');
  assert.ok(belongs([-0.7, 0, 8.3], [0.7, 1, 9.7], { at: [0, 0, 9], high: 1 }), 'a well, broader than high');
});
test('directions go by the picture, and steps by the game, when the camera looks past the middle', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.inspect.bind(s.g), a = 20 * Math.PI / 180;
  const lever = async () => (await moment(s)).inSight.find((t) => t.name === 'rusty lever');
  assert.equal((await lever()).turn, 37);
  s.g.inspect = () => { const v = own(), [x, y, z] = s.g.camera().ahead; return { ...v, camera: { ...s.g.camera(), ahead: [x * Math.cos(a) - z * Math.sin(a), y, z * Math.cos(a) + x * Math.sin(a)] } }; };
  const beside = await lever(), at = (t) => t.at.map((x) => Math.round(x));
  assert.deepEqual([beside.turn, at(beside)], [17, [3, 0, -4]]);
  assert.equal((await act(s, 'go rusty lever')).missed, null);
  await s.look();
  assert.ok(Math.abs((await lever()).turn) <= 2, 'and in the end one looks at it');
});
test('a secret is not told by what it hides, nor by what stands on it', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), rod = [1, 1.5, -5];
  await s.look();
  const k = () => s.view.pic.things.find((t) => t.name === 'iron_rod').k;
  assert.equal(calledHere(s, k()), 'iron rod');
  s.g.senses = () => { const t = own(); t.things.push({ name: 'trap', at: rod, high: 0.4, state: '', secret: true, can: [] }); return t; };
  await s.look();
  assert.equal(calledHere(s, k()), 'shapes without a name');
  assert.ok(!JSON.stringify(await moment(s)).includes('iron rod'));
});
test('of two verbs on one key only the first is done, so the second is not said to be', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g);
  let first = '';
  s.g.senses = () => { const t = own(), lever = t.things.find((x) => x.name === 'rusty lever'); if (lever.can.length) lever.can.unshift({ verb: 'oil', action: lever.can[0].action, reach: 1.5, lacks: first }); return t; };
  await s.look();
  assert.match((await act(s, 'pull rusty lever')).missed, /the same key would "oil" the rusty lever instead, so it wasn't pressed/);
  assert.equal(s.g.numbers().uses, 0);
  // what can't be done now leaves the key to the next
  first = 'a can';
  assert.equal((await act(s, 'pull rusty lever')).missed, null);
});
test('a place that is no number is no place', async () => {
  const s = { seen: new Map(), view: { step: 0 }, me: () => ({ at: [0, 0, 0] }), told: () => [], g: { about: { mouse: 'look', actions: [] } } };
  for (const order of ['go .,0', 'go 1.2.3,0', 'go -,-']) await assert.rejects(act(s, order), /have not seen/, order);
});
test('a model is where one sees it, though its origin lies elsewhere', () => {
  assert.deepEqual(seat([1, 0, 1], [0, 0, 0], [4, 2, 2]), [1, 0, 1]);
  assert.deepEqual(seat([0, 0, 0], [5, 0.5, -1], [7, 2, 1]), [6, 0.5, 0]);
});
test('two calls at once lose nothing of each other', async () => {
  const go = (order) => new Promise((done) => { const p = spawn(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'sense', 'both', '--do', order], { cwd: room }); let text = ''; for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { text += d; }); p.on('close', (code) => done({ code, text })); });
  for (const { code, text } of await Promise.all([go('wait 7'), go('wait 9')])) assert.equal(code, 0, text);
  const play = fs.readFileSync(path.join(room, 'plays/both.play'), 'utf8');
  assert.match(play, /^wait 7$/m);
  assert.match(play, /^wait 9$/m);
  assert.equal(play.match(/^seed/mg).length, 1);
});
test('a sound that is ended in the step in which it began was not heard', async () => {
  const s = { heard: [], settle() {}, beat() {}, g: { steps: 0, heard: '', step() { this.steps += 1; }, problem: () => '' } }, hear = async (...lines) => { s.g.heard = lines.join('\n'); await Session.prototype.step.call(s, {}); };
  await hear('play shot 1 1 who=3');
  await hear('play shot 1 1 who=3', 'play shot 1 1 2 0 -4 20 who=4', 'play step 1 1', 'hush 3');
  assert.deepEqual(s.heard.map((h) => [h.step, h.name, h.who, h.at]), [[1, 'shot', '3', null], [2, 'shot', '4', [2, 0, -4]], [2, 'step', undefined, null]]);
});

test('it tells what is in sight, its state and what one can do, and no secret', () => {
  const { code, text } = orc();
  assert.equal(code, 0, text);
  assert.match(text, /rusty lever +5 m, 37 right .*up; pull: use, from 1\.5 m/);
  assert.match(text, /key +4\.2 m, 45 left/);
  // a secret without a name of its own is a shape like the wall and the floor
  assert.ok(!text.includes('something'), text);
  assert.match(text, /On the screen: "Find the lever" \(top left\)/);
  assert.match(text, /iron rod .* has nothing under it for 1\.3 m, then shapes without a name/);
  // the lamp stands behind the wall, the mimic is a secret, and numbers are no part of the picture
  for (const no of ['lamp', 'mimic', 'asleep', 'uses', 'EVERYTHING']) assert.ok(!text.includes(no), `the player can't know "${no}":\n${text}`);
  assert.match(text, /\nNot known from here: colour, light, surfaces, movement, whether it is too dark to see, whether it looks right\. For these: orc see\.\nPASS\n$/);
});
test('--all tells the rest, under a head that says so', () => {
  const { text } = orc('--all'), [player, all] = text.split('EVERYTHING');
  assert.ok(all, text);
  for (const no of ['lamp', 'mimic', 'uses']) { assert.ok(!player.includes(no)); assert.ok(all.includes(no), `--all leaves out "${no}"`); }
  assert.match(all, /mimic \(secret\): asleep/);
  const j = asJson('--all');
  assert.ok(j.everything.numbers.mimic && !JSON.stringify({ ...j, everything: 0, lines: 0 }).includes('mimic'));
});
test('an order goes by the thing\'s own words, and what it did is a play that orc play can run', () => {
  const first = orc('walk', '--do', 'pull rusty lever');
  assert.equal(first.code, 0, first.text);
  assert.match(first.text, /the rusty lever was up, and is down now/, 'it waits until the lever rests, and doesn\'t say "sinking"');
  assert.match(first.text, /the screen says "The gate is open"/);
  const file = path.join(room, 'plays/walk.play'), text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^# Written by orc sense.*\nseed 1\n# pull rusty lever\n[^#]*\n# orc sense looked at steps [\d ]+\n/);
  // it goes on from there, and what is taken is gone
  const second = orc('walk', '--do', 'look round', '--do', 'take key');
  assert.equal(second.code, 0, second.text);
  assert.match(second.text, /the key is no longer there/);
  fs.appendFileSync(file, 'expect uses = 2\n');
  const r = spawnSync(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'play', 'walk'], { cwd: room, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
test('what could not be done ends with 1, and nothing after it is tried', () => {
  for (const [order, why] of [['open lamp', /have not seen "lamp"/], ['push rusty lever', /One can: pull/], ['dance', /known what "dance" means/], ['go nowhere', /not seen "nowhere"/]]) {
    const { code, text } = orc('--do', order, '--do', 'wait 1s');
    assert.equal(code, 1, text);
    assert.match(text, why);
    assert.match(text, /Not tried after that: "wait 1s"/);
  }
  assert.equal(orc('--do', 'expect uses = 9').code, 1);
  // what was held on the way is written, and what didn't come true isn't: the play goes on from there
  assert.equal(orc('stuck', '--do', 'until uses = 9 within 1s hold back look 20 0').code, 1);
  assert.match(fs.readFileSync(path.join(room, 'plays/stuck.play'), 'utf8'), /\nhold back 60 look 20 0\n# orc sense looked at steps [\d ]+\n$/);
  assert.equal(orc('stuck', '--do', 'wait 10').code, 0);
});
test('a door that turns out to be locked was tried, and not opened', () => {
  const { code, text } = orc('door', '--do', 'open cellar door', '--do', 'wait 1s');
  assert.equal(code, 1, text);
  assert.match(text, /NOT DONE, it was tried, and the cellar door is locked now: it needs a key/);
  assert.match(text, /cellar door .*locked; open: needs a key/);
  const again = orc('door', '--do', 'open cellar door');
  assert.equal(again.code, 1);
  assert.match(again.text, /can't "open" the cellar door now: it needs a key/);
});
test('a bell on a gallery is out of reach, however near one stands under it', () => {
  const r = asJson('--do', 'ring bell', '--all');
  assert.equal(r.exit, 1);
  assert.match(r.did[0].note, /out of reach, 4\.6 m up/);
  assert.equal(r.everything.numbers.uses, 0, 'the key was pressed for nothing');
  const bell = r.everything.things.find((t) => t.name === 'bell');
  assert.ok(bell.far < 1.4 && bell.can[0].inReach === false, JSON.stringify(bell));
});
test('what one call has seen, the next one on the same play knows', () => {
  // the well stands behind the player: in sight only for a moment in the middle of the order
  const first = orc('round', '--do', 'look round');
  assert.match(first.text, /seen before: .*well \(9 m, behind you\)/);
  const second = orc('round', '--do', 'go well');
  assert.equal(second.code, 0, second.text);
});
test('every statement is there as data, for one moment and without a word printed', async () => {
  const s = new Session(room, module, { seed: 1 }), d = await moment(s), lever = d.inSight.find((t) => t.name === 'rusty lever');
  assert.deepEqual(Object.keys(d).toSorted(), ['before', 'game', 'heard', 'inSight', 'keys', 'known', 'mouse', 'notSure', 'odd', 'screen', 'seconds', 'shapes', 'small', 'state', 'step', 'unknown', 'you']);
  assert.deepEqual(Object.keys(lever).toSorted(), ['at', 'behind', 'can', 'far', 'hidden', 'hiddenSure', 'many', 'name', 'runsOut', 'share', 'shareSure', 'state', 'turn', 'underPanel', 'up']);
  assert.deepEqual([lever.at, lever.far, lever.turn, lever.state, lever.can], [[3, 0, -4], 5, 37, 'up', [{ verb: 'pull', action: 'use', reach: 1.5, inReach: false }]]);
  assert.deepEqual(d.odd.map(({ what, name, gap, over, sure }) => ({ what, name, gap, over, sure })), [{ what: 'nothing under it', name: 'iron rod', gap: 1.3, over: 'shapes without a name', sure: true }, { what: 'nothing under it', name: 'bell', gap: 4.6, over: 'shapes without a name', sure: true }]);
  // CONTRACT.md lists them
  const contract = fs.readFileSync(path.join(REPO, 'cli/CONTRACT.md'), 'utf8').split('## What `orc sense` says')[1].split('\n## ')[0];
  for (const k of [...Object.keys(d), ...Object.keys(lever), 'verb', 'action', 'reach', 'inReach', 'near', 'lacks', 'meant: true']) assert.ok(contract.includes(`\`${k}\``), `CONTRACT.md doesn't name ${k}`);
});
test('the game\'s own word about near and meant counts, and none of it means that it isn\'t known', async () => {
  const fresh = async (say) => { const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g); s.g.senses = () => { const t = own(); for (const x of t.things) say(x); return t; }; await s.look(); return s; };
  const meant = await fresh((x) => { if (x.name === 'key') x.meant = true; });
  assert.equal((await moment(meant)).inSight.find((t) => t.name === 'key').meant, true);
  const a = await act(meant, 'pull rusty lever');
  assert.match(a.missed, /the key would take "key" instead, so it wasn't pressed/);
  assert.equal(meant.g.numbers().uses, 0);
  // near without a step made, though it is 5 m away
  const near = await fresh((x) => { for (const c of x.can) c.near = true; if (x.name === 'rusty lever') x.meant = true; });
  await act(near, 'pull rusty lever');
  assert.equal(near.g.numbers()['hero.z'], 0);
  assert.equal(near.g.numbers().uses, 1);
  // It walks there and looks at it, and still the game says no: the reason, and no key pressed. The data has both, what is measured and what is said.
  const never = await fresh((x) => { for (const c of x.can) c.near = false; }), c = await act(never, 'pull rusty lever'), d = await moment(never);
  assert.equal(c.missed, 'it is in reach, but not looked at, something is in between, or a menu is open, so the key wasn\'t pressed');
  assert.equal(never.g.numbers().uses, 0);
  assert.deepEqual(d.inSight.find((t) => t.name === 'rusty lever').can, [{ verb: 'pull', action: 'use', reach: 1.5, inReach: true, near: false }]);
  assert.match(inWords(d).join('\n'), /pull: use, in reach, but not looked at, something is in between, or a menu is open/);
  const nothing = await fresh((x) => { for (const c of x.can) c.near = true; });
  assert.match((await act(nothing, 'pull rusty lever')).missed, /the game doesn't mean it, so the key wasn't pressed/);
  assert.equal(nothing.g.numbers().uses, 0);
  // somebody stands in the door's way: it was tried, and isn't done
  const held = await fresh((x) => { if (x.state === 'locked') { x.state = 'blocked'; x.can[0].lacks = ''; } });
  assert.equal((await act(held, 'open cellar door')).missed, 'it was tried, and the cellar door is blocked now');
  assert.equal(held.g.numbers().uses, 1);
});
test('near is asked after the turn: that nobody looked at it yet sends nobody nearer', async () => {
  // as a kit.Focus says it: in reach and before the player, and the first such thing is meant
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g);
  s.g.senses = () => {
    const t = own(), { ahead } = s.g.camera(), before = (x) => { const d = [x.at[0] - t.me[0], x.at[2] - t.me[2]], far = Math.hypot(...d); return (d[0] * ahead[0] + d[1] * ahead[2]) / far / Math.hypot(ahead[0], ahead[2]) > 0.9 ? far : Infinity; };
    for (const x of t.things) for (const c of x.can) { c.near = before(x) <= c.reach; if (c.near && !t.things.some((o) => o.meant)) x.meant = true; }
    return t;
  };
  const far = () => { const n = s.g.numbers(); return Math.hypot(3 - n['hero.x'], -4 - n['hero.z']); };
  await s.look();
  assert.equal((await act(s, 'go rusty lever')).missed, null);
  await s.line('wait 30 look 180 0');
  const stood = far(), r = await act(s, 'pull rusty lever');
  assert.equal(r.missed, null);
  assert.match(r.note, /was up, and is down now/);
  assert.equal(s.g.numbers().uses, 1);
  assert.ok(Math.abs(far() - stood) < 0.01, `it went from ${stood} m to ${far()} m, though it stood near enough`);
});
test('a leaf that has its origin at the hinge is the door, and a barn round the door is not', async () => {
  const look = async (change) => {
    const s = new Session(room, module, { seed: 1 }), placed = s.reader.placed.bind(s.reader);
    s.reader.placed = (nameOf) => placed(nameOf).map((x) => (Math.hypot(x.from[0] + 4.5, x.from[2] + 6.4) < 0.01 ? { ...x, from: [x.from[0] - 0.5, -1.6, x.from[2]], ...change(x.rows) } : x));
    return (await moment(s)).inSight.map((t) => t.name);
  };
  const leaf = await look(() => ({ name: 'oak_leaf.glb' }));
  assert.ok(leaf.includes('cellar door') && !leaf.includes('oak leaf'), leaf.join());
  const barn = await look((r) => ({ name: 'barn.glb', rows: [3, 0, 0, r[3], 0, 6, 0, 1.4, 0, 0, 0.2, r[11]] }));
  assert.ok(barn.includes('barn') && !barn.includes('cellar door'), barn.join());
});
test('leaves are no wall: what stands behind them is told as not sure', async () => {
  // a bush of leaves before the key, made of the first box there is: `wide` hides half of it or all
  let wide = 0.2;
  const s = new Session(room, module, { seed: 1 }), placed = s.reader.placed.bind(s.reader);
  s.reader.placed = (nameOf) => { const all = placed(nameOf), rows = [wide, 0, 0, -2.2, 0, 1.4, 0, -0.8, 0, 0, 0.1, -2.2]; return wide ? [...all, { ...all[0], name: 'bush.glb', rows, from: [-2.2, -0.8, -2.2], draw: { ...all[0].draw, loose: true } }] : all; };
  const half = await moment(s), key = half.inSight.find((t) => t.name === 'key');
  assert.equal(half.inSight.find((t) => t.name === 'bush').shareSure, false);
  assert.ok(key.hidden > 0.25 && key.hiddenSure === false && key.behind[0] === 'bush', JSON.stringify(key));
  assert.match(inWords(half).join('\n'), /key .*at most \d+ % of it behind bush, not sure/);
  wide = 3;
  await s.line('wait 1');
  const all = await moment(s), before = all.before.find((t) => t.name === 'key');
  assert.equal(before?.perhaps, true, JSON.stringify(all.before));
  assert.match(inWords(all).join('\n'), /key \(4\.2 m, 45 left; not sure, it may show through leaves/);
});
test('when hardly any light comes from sun and sky, it names what no lamp reaches', async () => {
  const night = { sun: [0, 1, 0], sunColor: '000000FF', sky: '05080CFF', horizon: '05080CFF', shade: 0.05, exposure: 1, painted: false }, lamp = { at: [0, 2, 0], reach: 4, selected: true };
  const things = [{ name: 'chest', at: [2, 0, 0], high: 1 }, { name: 'well', at: [9, 0, 0], high: 1 }];
  assert.match(darkness(night, [lamp], things), /no lamp reaches well$/);
  assert.match(darkness(night, [{ ...lamp, selected: false }], things), /no lamp reaches chest, well$/);
  assert.equal(darkness(night, [{ ...lamp, reach: 20 }], things), null);
  for (const day of [{ sunColor: 'FFEED2FF' }, { shade: 0.45 }, { painted: true }, { exposure: 40 }]) assert.equal(darkness({ ...night, ...day }, [], things), null);
  assert.equal(darkness(undefined, [], things), null);
  // the room lies in the sun
  const d = await moment(new Session(room, module, { seed: 1 }));
  assert.ok(!d.notSure.some((x) => x.includes('hardly any light')), d.notSure.join());
});
test('a play that somebody wrote is never changed', () => {
  const file = path.join(room, 'plays/mine.play');
  fs.writeFileSync(file, 'seed 1\nwait 10\n');
  const { code, text } = orc('mine', '--do', 'wait 1s');
  assert.notEqual(code, 0);
  assert.match(text, /was not written by orc sense/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'seed 1\nwait 10\n');
  assert.equal(orc('mine', '--do', 'wait 1s', '--write', 'plays/longer.play').code, 0);
  assert.match(fs.readFileSync(path.join(room, 'plays/longer.play'), 'utf8'), /wait 10\nwait 1s\n# orc sense looked at steps 10 70\n$/);
});
test('--try says what each key does, and takes it back', () => {
  const { code, text } = orc('--try');
  assert.equal(code, 0, text);
  assert.match(text, /ahead +moves [\d.]+ m, 0 degrees from ahead/);
  assert.match(text, /use +nothing that one would notice/);
  assert.ok(!/uses/.test(text), 'a number of the game is told only with --all');
  assert.match(orc('--try', '--all').text, /use +uses 0 -> 1/);
});
test('--find and --map know only what was seen', () => {
  assert.match(orc('--find', 'lever').text, /Every "lever" seen so far: 1/);
  assert.match(orc('--find', 'lamp').text, /Every "lamp" seen so far: 0/);
  const { text } = orc('--map');
  assert.match(text, /@ you/);
  assert.ok(!/lamp|mimic/.test(text));
});

test('to ask changes nothing: numbers and drawing commands stay the same to the bit', () => {
  const games = [0, 1].map(() => new Game(module, { seed: 1 }));
  const drawn = games.map((g) => { let all = Buffer.alloc(0); g.flush = (s) => { all = Buffer.concat([all, s]); }; return () => { const s = Buffer.concat([all, g.draw(320, 180, 1)]); all = Buffer.alloc(0); return s; }; });
  for (let n = 0; n < 120; n++) {
    for (const g of games) g.step({ held: n % 3 ? 1 : 4, look: [0.01, 0], point: [0, 0], wheel: 0 });
    games[1].senses();
    if (n % 30 === 0) { const [a, b] = drawn.map((d) => d()); assert.ok(a.equals(b), `other drawing commands after ${n} steps`); }
  }
  assert.equal(games[0].numbersText(), games[1].numbersText());
});
test('a game that doesn\'t build, and a play that can\'t be read, end with the same last line', () => {
  fs.writeFileSync(path.join(room, 'plays/bad.play'), 'seed 1\njump high\n');
  const { code, text } = orc('bad'), j = asJson('bad');
  assert.equal(code, 1);
  assert.match(text, /Not known from here: colour/);
  assert.match(j.unknown, /orc see/);
});
test('wrong words from a game are told, and never passed on', () => {
  const g = Object.create(Game.prototype), says = (v) => { g.i = { has: () => true, text: () => (typeof v === 'string' ? v : JSON.stringify(v)) }; g.about = { actions: [{ name: 'use' }] }; return () => g.senses(); };
  const thing = { name: 'door', at: [0, 0, 0], high: 2, state: '', secret: false, can: [] };
  assert.deepEqual(says({ things: [thing] })(), { things: [thing] });
  assert.throws(says('{'), /not JSON/);
  assert.throws(says({ wrong: 'two things are called "door"', things: [] }), /two things are called/);
  assert.deepEqual(says({ things: [{ ...thing, meant: true, can: [{ verb: 'open', action: 0, reach: 1, lacks: '', near: false }] }] })().things[0].can[0].near, false);
  for (const bad of [{}, { things: [{ ...thing, meant: 'yes' }] }, { things: [{ ...thing, meant: true }, { ...thing, name: 'gate', meant: true }] }, { things: [{ ...thing, at: [0, 0] }] }, { things: [{ ...thing, secret: 1 }] }, { me: [0, 0], things: [] }]) assert.throws(says(bad), /form of the contract/);
  assert.throws(says({ things: [{ ...thing, can: [{ verb: 'open', action: 7, reach: 1, lacks: '' }] }] }), /is action 7, and the game has 1/);
});
test('a file\'s name becomes a word', () => {
  for (const [file, word] of [['birch_a_far.glb', 'birch'], ['birch_b.glb', 'birch'], ['props/old_well.glb', 'old well'], ['crate_02.glb', 'crate'], ['a.glb', 'a'], ['gate 1', 'gate 1'], ['gate_2', 'gate 2'], ['iron_rod', 'iron rod']]) assert.equal(plainName(file), word);
});
