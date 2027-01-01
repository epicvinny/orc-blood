// orc pose without a card and without a game: how a take is read, packed and measured, and where its cameras stand.
import assert from 'node:assert/strict';

import { test } from 'node:test';
import { measured, rolesOf, scaleOf, strange } from '../studio/measure.js';
import { CORNER, model, skeleton } from '../studio/model.js';
import { SIDES, camera } from '../studio/scene.js';
import { NOWHERE, bend, both, placed, point, seenAt, undone, view } from '../studio/space.js';
import { Figure, opened, packed } from '../studio/take.js';
import { ofClip } from '../lib/takes.mjs';
import { game } from './kit.mjs';

const near = (a, b, far = 1e-5) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < far);
const names = ['hips', 'neck', 'leg.L.upper', 'leg.L.lower', 'leg.L.heel', 'leg.R.upper', 'leg.R.lower', 'leg.R.heel'], parents = [-1, 0, 0, 2, 3, 0, 5, 6];
/** Somebody 1.8 m tall with his hips at `high`, his left knee `ahead` metres before him, at `x`. */
const pose = (high, ahead = 0, x = 0) => Float32Array.from([[0, high, 0], [0, high + 0.6, 0], [0.1, high, 0], [0.1, 0.5, -ahead], [0.1, 0.05, 0], [-0.1, high, 0], [-0.1, 0.5, 0], [-0.1, 0.05, 0]].flatMap(([a, b, c]) => placed([a + x, b, c])));
const step = (joints, x = 0, more = {}) => ({ world: NOWHERE, feet: [x, 0, 0], yaw: 0, size: 1, legs: null, clip: { name: 'Stand', second: 0.5, length: 2, share: 1, still: false }, joints, held: [], ...more });
const about = { file: 'man.glb', label: 'man', nodes: names.map((name, i) => ({ name, parent: parents[i] })), roles: rolesOf(names), bony: parents.map((p) => p >= 0), tall: 1.8, stands: 1 };
const take = (steps, more) => { const { about: a, floats } = packed({ title: 'a trial', first: 100 }, [{ about: { ...about, ...more }, steps }]); return opened(JSON.parse(JSON.stringify(a)), floats); };

test('places and turns go one after the other and back again', () => {
  const a = placed([1, 2, 3], [0, Math.SQRT1_2, 0, Math.SQRT1_2], [2, 2, 2]), b = placed([0, 1, 0], [Math.SQRT1_2, 0, 0, Math.SQRT1_2]), ab = both(a, 0, b, 0);
  assert.ok(near(point(ab, 0, [1, 1, 1]), point(a, 0, point(b, 0, [1, 1, 1]))));
  assert.ok(near([...both(undone(ab), 0, ab, 0)], NOWHERE));
  assert.equal(Math.round(bend([0, 1, 0], [0, 0, 0], [0, -1, 0])), 0);
  assert.equal(Math.round(bend([0, 1, 0], [0, 0, 0], [0, 0, 1])), 90);
});

test('a camera stands on the side it is named after, and sees him whole', () => {
  // yaw 0 looks along -z, and his left is -x
  const feet = [5, 2, 1], where = { front: [0, -1], left: [-1, 0], back: [0, 1], right: [1, 0] };
  for (const [side, [x, z]] of Object.entries(where)) {
    const { eye, at } = camera(side, feet, 0, 1.8, 0.8);
    assert.ok((eye[0] - at[0]) * x + (eye[2] - at[2]) * z > 3, side);
  }
  for (const side of Object.keys(SIDES)) {
    const c = camera(side, feet, 1.1, 1.8, 0.8), to = view(c.eye, c.at, 20, 0.8, 0.05, c.up);
    for (const high of side === 'above' ? [0.9] : [0.02, 0.9, 1.78]) { const p = seenAt(to, [feet[0], feet[1] + high, feet[2]]); assert.ok(p && p.every((k) => k > 0.02 && k < 0.98), `${side} ${high}: ${p}`); }
  }
  // what is higher is higher in the picture, and his left hand is on the right of it from the front
  const c = camera('front', [0, 0, 0], 0, 1.8, 1), to = view(c.eye, c.at, 20, 1);
  assert.ok(seenAt(to, [0, 1.7, 0])[1] < seenAt(to, [0, 0.1, 0])[1]);
  assert.ok(seenAt(to, [-0.3, 1, 0])[0] > 0.5);
});

test('a take comes back as it was packed, also where the figure is missing', () => {
  const foot = (x) => [x, 0, 0, 0, 1, 0, 0.5, 1, 0], held = [{ joint: 'hand', file: 'sword.glb', at: [1, 2, 3], turn: [0, 0, 0, 1], size: [1, 1, 1] }];
  const t = take([step(pose(1)), null, step(pose(0.8), 0, { held, raw: pose(0.95), legs: { shows: 1, much: 1, aloft: 0, left: foot(0.1), right: foot(-0.1) } })]), [f] = t.figures;
  assert.deepEqual([t.first, t.frames, f.there(0), f.there(1), f.there(2), f.there(3)], [100, 3, true, false, true, false]);
  assert.ok(near(f.joint(2, 0), [0, 0.8, 0]) && near(f.joint(2, 0, true), [0, 0.95, 0]));
  assert.deepEqual([f.clip(0).name, f.clip(1), f.legs(0), f.holds(0)], ['Stand', null, null, []]);
  assert.ok(near(f.legs(2).right.at, [-0.1, 0, 0]) && f.legs(2).left.beat === 0.5);
  assert.deepEqual(f.holds(2), held);
});

test('heights, knees and feet are measured, and the strange step is found', () => {
  const t = take([0, 1, 2, 3, 4, 5].map((i) => step(i === 3 ? pose(0.7, 0.35, i * 0.05) : pose(1, 0, i * 0.05), i * 0.05))), [f] = t.figures, m = measured(f);
  assert.ok(near(m.hips, [100, 100, 100, 70, 100, 100], 0.01));
  assert.ok(m.kneeL[0] < 1 && m.kneeL[3] > 60 && m.kneeR[3] < 1, `${m.kneeL}`);
  assert.ok(near(m.speed, Array(6).fill(3), 0.01));
  assert.ok(m.down.L.every(Boolean));
  assert.ok(near(m.lean, m.clipLean, 0.01) && m.lean.every((v) => v !== null), 'here the clip alone leans as he does');
  const odd = Object.fromEntries(strange(f, m).map((o) => [o.key, o.frame]));
  assert.deepEqual([odd.hips, odd.knee], [3, 3]);
  assert.ok([3, 4].includes(odd.jump));
  // one that isn't built like a person has no heights, and nobody falls over that
  const other = take([step(pose(1))], { roles: {} });
  assert.deepEqual(measured(other.figures[0]).hips, [null]);
});

test('the scale of a curve takes in whoever sits deeper than usual, and no wild number presses it flat', () => {
  const hips = { of: ['hips'], lo: 55, hi: 105, marks: [60, 70, 80, 90, 100] };
  assert.deepEqual(scaleOf('hips', hips, [96, 88, null, 71]), hips);
  assert.deepEqual(scaleOf('hips', hips, [47, undefined, 90]), { ...hips, lo: 45, marks: [50, 60, 70, 80, 90, 100] });
  assert.deepEqual(scaleOf('speed', { of: ['speed'], lo: 0, hi: 7, marks: [2, 4, 6] }, [3, 400]), { of: ['speed'], lo: 0, hi: 12, marks: [2, 4, 6, 8, 10] });
});

test('joints are known by the names that programs give them', () => {
  const r = rolesOf(['mixamorig:Hips', 'mixamorig:LeftUpLeg', 'mixamorig:LeftLeg', 'mixamorig:LeftFoot', 'mixamorig:RightUpLeg', 'mixamorig:RightLeg', 'mixamorig:RightFoot', 'mixamorig:LeftHand']);
  assert.deepEqual([r.hips, r.thighL, r.kneeL, r.heelL, r.thighR, r.kneeR, r.heelR, r.handL], [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(Object.values(rolesOf(['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l'])), [0, 1, 2, 3, 4]);
});

/** A .glb of two joints, the child named first, with one triangle on them and a clip that lifts the first. */
function glb() {
  const floats = (a) => Buffer.from(Float32Array.from(a).buffer), views = [], parts = [], accessors = [];
  const add = (bytes, type, count, componentType = 5126) => { views.push({ buffer: 0, byteOffset: parts.reduce((n, p) => n + p.length, 0), byteLength: bytes.length }); parts.push(bytes, Buffer.alloc(-bytes.length & 3)); accessors.push({ bufferView: views.length - 1, componentType, count, type }); return accessors.length - 1; };
  const back = (y) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -y, 0, 1], at = add(floats([0, 0, 0, 1, 1, 0, 0, 2, 0]), 'VEC3', 3), js = add(Buffer.from([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4', 3, 5121), ws = add(floats([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4', 3), bind = add(floats([...back(1), ...back(2)]), 'MAT4', 2), t = add(floats([0, 1]), 'SCALAR', 2), up = add(floats([0, 1, 0, 0, 2, 0]), 'VEC3', 2);
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [1, 2] }], nodes: [{ name: 'head', translation: [0, 1, 0] }, { name: 'hips', translation: [0, 1, 0], children: [0] }, { name: 'skin', mesh: 0, skin: 0 }], skins: [{ joints: [1, 0], inverseBindMatrices: bind }], meshes: [{ primitives: [{ attributes: { POSITION: at, JOINTS_0: js, WEIGHTS_0: ws } }] }], animations: [{ name: 'Rise', channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }], samplers: [{ input: t, output: up }] }], accessors, bufferViews: views, buffers: [{ byteLength: parts.reduce((n, p) => n + p.length, 0) }] };
  const text = Buffer.from(JSON.stringify(json)), words = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), bin = Buffer.concat(parts), head = (...n) => Buffer.from(Uint32Array.from(n).buffer);
  return Buffer.concat([head(0x46546c67, 2, 28 + words.length + bin.length), head(words.length, 0x4e4f534a), words, head(bin.length, 0x004e4942), bin]);
}

test('a model keeps the order of the engine: parents first, whatever the file says', () => {
  const m = model(new Uint8Array(glb()));
  assert.deepEqual(m.nodes.map((n) => [n.name, n.parent]), [['hips', -1], ['skin', -1], ['head', 0]]);
  assert.ok(near([...m.rest].filter((_, i) => i % 12 === 7), [1, 0, 2]));
  assert.deepEqual(m.palette.map((p) => p.node), [0, 2]);
  const [{ corners, order }] = m.parts;
  assert.deepEqual([corners.length / CORNER, [...order]], [3, [0, 1, 2]]);
  assert.deepEqual([0, 1, 2].map((i) => new Uint32Array(corners.buffer)[i * CORNER + 8] & 0xffff), [0, 1, 1]);
  // a file without normals gets some
  assert.ok(Math.abs(corners[5]) > 0.1);
  assert.equal(skeleton({ nodes: [] }).nodes.length, 0);
});

test('a clip becomes a take with sixty steps a second', () => {
  const r = ofClip(glb(), { clip: 'Rise', name: 'rise.glb', file: 'rise.glb' }), { about: a, floats } = packed({ title: 'rise', first: r.first }, r.all), [f] = opened(a, floats).figures;
  assert.deepEqual([f.frames, f.label, f.nodes.map((n) => n.name)], [61, 'rise Rise', ['hips', 'skin', 'head']]);
  // the lowest joint of the figure at rest is the skin's node, in the origin
  assert.ok(near([f.joint(0, 0)[1], f.joint(30, 0)[1], f.joint(60, 2)[1]], [1, 1.5, 3]));
  assert.equal(Figure.size(f), floats.length);
});

test('a clip is drawn from all sides, and beside itself', async () => {
  const g = game(({ write }) => write('assets/rise.glb', glb()));
  try {
    for (const [more, sides] of [[['--at', '0.5s'], 10], [['--from', '0', '--to', '40', '--sides', 'left,front', '--beside', 'Rise', '--bones', '--ghosts', '2'], 2]]) {
      const { code, json } = await g.orc('pose', 'assets/rise.glb', '--clip', 'Rise', ...more, '--json');
      assert.equal(code, 0, JSON.stringify(json.problems));
      assert.deepEqual([json.problems, json.sides.length, json.pictures], [[], sides, ['.orc/pose/pose.png']]);
      const png = g.read('.orc/pose/pose.png');
      assert.ok(png.toString('latin1', 1, 4) === 'PNG' && png.readUInt32BE(16) > 600 && png.length > 20000);
    }
    // the test game has no figures at all
    const { code, json } = await g.orc('pose', 'win', '--json');
    assert.equal(code, 2);
    assert.match(json.problems[0].what, /figure|figures stand/);
  } finally { g.end(); }
});

test('without a figure, a clip or a sensible time it says what to do', async () => {
  const g = game(({ write }) => write('assets/rise.glb', glb()));
  try {
    for (const [args, says_] of [[[], /does not say what to look at/], [['assets/rise.glb', '--clip', 'Fall'], /no clip Fall/], [['win', '--at', 'soon'], /--at soon is no time/], [['win', '--at', '2', '--from', '1'], /one moment/], [['win', '--near', 'nose'], /no part "nose"/]]) {
      const { code, json } = await g.orc('pose', ...args, '--json');
      assert.equal(code, 2);
      assert.match(json.problems[0].what, says_);
    }
  } finally { g.end(); }
});
