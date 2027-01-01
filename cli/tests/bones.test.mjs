// orc bones: what it reads from a command and from a file, and a small person that orc make makes, with a stick for a sword. How it judges is tested in
// figure/judge_tests.blood. The whole way needs clang 16 and a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { carried, holdsSaid, speeds, turned } from '../lib/bones.mjs';
import { drawn } from '../lib/bones-picture.mjs';
import { contacts } from '../lib/bones-contacts.mjs';
import { systemClang } from '../lib/tools.mjs';
import { block, glb } from './glb.mjs';
import { game } from './kit.mjs';

const skip = systemClang() < 16 && 'no clang 16 here';
const shape = (name, body, more) => `namespace models
@derive(Copy)
pub struct ${name} {}
impl carve.Shape for ${name} {
    fn room(f: Self) -> (carve.V3, carve.V3) { (carve.at3(-0.5, -0.1, -0.9), carve.at3(0.5, 1.8, 0.4)) }
    fn body(f: Self, p: carve.V3) -> f32 { ${body} }
    fn paint(f: Self, at: carve.Place) -> carve.Paint { carve.Paint { color: carve.V3.srgb(150u8, 100u8, 60u8) } }
${more}}
`;
const stick = (a, b, r) => `carve.sdf_capsule(q, carve.at3(${a}), carve.at3(${b}), ${r})`, join = (...all) => all.reduce((a, b) => `carve.low(${a}, ${b})`);
const g = game(({ write }) => {
  write('models/man.blood', shape('Man', `{ let q = carve.at3(p.x.abs(), p.y, p.z)
        ${join(stick('0.0, 0.90, 0.0', '0.0, 1.36, 0.0', '0.13'), stick('0.0, 1.45, 0.0', '0.0, 1.62, 0.0', '0.085'), stick('0.22, 1.36, 0.0', '0.27, 1.10, -0.02', '0.045'), stick('0.27, 1.10, -0.02', '0.30, 0.74, 0.04', '0.038'), stick('0.10, 0.84, 0.0', '0.10, 0.09, 0.0', '0.055'), stick('0.10, 0.04, -0.03', '0.10, 0.04, 0.13', '0.035'))} }`, `    fn zone(f: Self, p: carve.V3) -> u32 { if p.x.abs() > 0.17 { 3 } else { 0 } }
    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure {
        lines: [
            carve.Line { name: "back", does: .Back, points: [(0.0, 0.90, 0.0), (0.0, 1.10, 0.0), (0.0, 1.34, 0.0)], thick: 0.14 },
            carve.Line { name: "neck", does: .Neck, points: [(0.0, 1.42, 0.0), (0.0, 1.50, 0.0), (0.0, 1.70, 0.0)], thick: 0.08 },
            carve.Line { name: "arm", does: .Arm, both: true, points: [(0.22, 1.36, 0.0), (0.27, 1.10, -0.02), (0.30, 0.86, 0.02), (0.31, 0.72, 0.045)], thick: 0.045, zone: 3 },
            carve.Line { name: "leg", does: .Leg, both: true, points: [(0.10, 0.84, 0.0), (0.10, 0.46, 0.02), (0.10, 0.08, -0.03), (0.10, 0.03, 0.10)], thick: 0.06 },
        ]
        moves: [.Rest("Idle"), .Act("Poke", 0.6, [carve.Key { at: 0.3, does: [.Put("arm.R", (-0.02, 1.10, 0.10)), .Turn("arm.R.hand", 0.0, -60.0, 0.0)] }, carve.Key { at: 0.6, does: [.Stand] }])]
        holds: [carve.Carry { model: "stick", on: "arm.R.hand", at: (0.0, -0.06, 0.0), edge: (0.0, -1.0, 0.0), clips: ["Poke"] }]
    }) }
`));
  write('assets/stick.glb', glb([block([-0.02, -0.02, -0.75], [0.02, 0.02, 0.05])]));
  // its shins end in no feet
  write('assets/strider.glb', fs.readFileSync(path.join(import.meta.dirname, '../../figure/files/strider.glb')));
});
after(() => g.end());

const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
test('what it carries is read from one line, and a line that says too little is refused', () => {
  assert.deepEqual(carried('sword.glb on arm.R.hand at 0.03,-0.07,-0.03 turn 0,90,0 edge 0,-1,0 in Cut,Guard'), { model: 'sword.glb', on: 'arm.R.hand', at: [0.03, -0.07, -0.03], turn: [0, 90, 0], edge: [0, -1, 0], clips: ['Cut', 'Guard'] });
  assert.deepEqual(carried('on haft'), { model: '', on: 'haft', at: [0, 0, 0], turn: [0, 0, 0], edge: [0, 0, 0], clips: [] });
  for (const [text, what] of [['sword.glb', /on which joint/], ['sword.glb on hand at 1,2', /no three numbers/], ['sword.glb beside hand', /can't be read at "beside"/], ['sword.glb on', /can't be read at "on"/], ['sword.glb on hand at 1,2,x', /no three numbers/]]) assert.throws(() => carried(text), what, text);
});
test('a reason for one turn excuses neither another joint, clip or fault nor a faster turn', () => {
  const turn = { rule: 'fast', clip: 'On ice', joint: 'hips', most: 732, much: 980, second: 0.2 };
  const others = [{ ...turn, joint: 'chest' }, { ...turn, clip: 'Bow' }, { ...turn, rule: 'jump' }, { ...turn, much: 980.01 }];
  const ask = (...said) => speeds(said, ['On ice', 'Bow'], ['hips', 'chest'], [turn, ...others]);
  const one = 'On ice on hips up to 980 because the dancer spins twice';
  assert.deepEqual(ask(), { faults: [turn, ...others], allowed: [] });
  assert.deepEqual(ask(one), { faults: others, allowed: [{ ...turn, limit: 980, why: 'the dancer spins twice' }] });
  for (const bad of ['On ice on hips up to 980', one.replace('980', '0'), one.replace('980', 'NaN'), one.replace('hips', 'head'), one.replace('On ice', '*')]) assert.throws(() => ask(bad), /--allow-speed/);
  assert.throws(() => ask(one, one), /two speed limits/);
});
test('a grip needs both hands, a plant its foot and both need times', () => {
  const grip = 'Cut on haft from 0 to 0.5 with L at 0,0,0 and R at 0,-0.3,0', foot = 'Cut on foot from 0 to 0.2';
  const ask = (a, b) => contacts([a], [b], ['Cut'], ['foot', 'L', 'R', 'haft']);
  assert.deepEqual(ask(foot, grip).map((p) => [p.joint, p.on, p.at[1]]), [['foot', '', 0], ['L', 'haft', 0], ['R', 'haft', -0.3]]);
  for (const bad of [grip.replace('L at', 'R at'), grip.replace('0,-0.3', '0,'), grip.replace('haft', 'other'), grip.replace('Cut', 'Other')]) assert.throws(() => ask(foot, bad), /--grip/);
  for (const bad of [foot.replace('0.2', '-1'), foot.replace('0.2', '21'), foot.replace('0.2', '0'), foot + ' plus']) assert.throws(() => ask(bad, grip), /--plant/);
});
test('degrees are turned about x, then y, then z', () => {
  const [s, c] = [Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
  assert.ok(near(turned([0, 0, 0]), [0, 0, 0, 1]) && near(turned([90, 0, 0]), [s, 0, 0, c]) && near(turned([0, 90, 0]), [0, s, 0, c]));
  const q = turned([90, 90, 0]), v = [0, 1, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = cross(q, v).map((x) => 2 * x), u = cross(q, t);
  // up goes back about x, and from there to the right about y
  assert.ok(near(v.map((x, i) => x + q[3] * t[i] + u[i]), [1, 0, 0]));
});
test('what a file says that it holds counts only if it is whole', () => {
  const good = { model: 'sword', on: 'hand', at: [0, 0, 0], turn: [0, 0, 0], edge: [0, -1, 0], clips: [] }, said = (holds) => holdsSaid({ skins: [{ extras: { holds } }] });
  assert.deepEqual(said([good]), [good]);
  for (const bad of [undefined, 'sword', [null], [{ ...good, at: [0, 0] }], [{ ...good, on: 7 }], [{ ...good, model: 'x'.repeat(65) }], [{ ...good, clips: 'Cut' }], [{ ...good, edge: [0, 0, 1e400] }], Array(33).fill(good)]) assert.deepEqual(said(bad), []);
  assert.deepEqual(holdsSaid({}), []);
});
test('a strip has a picture for each moment from both sides, as whole PNGs', () => {
  const list = (...places) => [Buffer.from(Uint32Array.of(places.length).buffer), Buffer.from(Float32Array.from(places.flat()).buffer)];
  const moment = Buffer.concat([...list([0, 0, 0], [0, 1, 0]), ...list([-1, 0, 0], [1, 0, 0], [0, 2, 0]), ...list(), ...list([0, 1, 0]), ...list([-1, 1, 0], [0, 0.9, 1])]), all = drawn(Buffer.concat([moment, moment]), [0, 0.5], { width: 20, height: 30, clip: 'Cut' });
  assert.deepEqual(all.map((p) => p.label), ['Cut  0 s', '0.5 s', 'Cut  0 s', '0.5 s']);
  for (const { png } of all) assert.deepEqual([png.readUInt32BE(0), png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [0x89504e47, 20, 30, 2]);
  assert.ok(!all[0].png.equals(all[2].png));
});

test('a person with a stick: what goes through the belly is a fault, and the strip shows it', { skip }, async () => {
  const made = await g.orc('make', 'man', '--draft', '--json');
  assert.equal(made.code, 0, JSON.stringify(made.json));
  const { code, json } = await g.orc('bones', 'assets/man.glb', '--json'), told = JSON.stringify(json);
  assert.equal(code, 1, told);
  assert.deepEqual([json.verdict, json.clips, json.strip], ['fail', ['Idle', 'Poke'], '.orc/see/bones-man.png']);
  const jerk = json.jerks.find((j) => j.clip === 'Poke');
  assert.ok(jerk.degrees_per_second_cubed > 0 && jerk.stop_from_limit > 0, told);
  assert.ok(json.faults.every((f) => f.clip === 'Poke') && json.faults.some((f) => f.rule === 'into' && /^the stick goes \d+ cm into /.test(f.what)), told);
  assert.ok(json.faults.every((f, i, all) => !i || f.over <= all[i - 1].over), 'the worst first');
  assert.ok(fs.readFileSync(g.file('.orc/see/bones-man.png')).length > 5000);
  // without the stick, and only standing
  const calm = await g.orc('bones', 'assets/man.glb', '--clip', 'Idle', '--quick', '--json');
  assert.equal(calm.code, 0, JSON.stringify(calm.json));
  assert.ok(!calm.json.strip && calm.json.faults.length === 0);
  const both = await g.orc('bones', 'assets/man.glb', '--clip', 'Idle', '--quick', '--grip', 'Idle on arm.R.hand from 0 to 0.2 with arm.R.hand at 0,0,0 and arm.L.hand at 0,0,0', '--json');
  assert.equal(both.code, 1, JSON.stringify(both.json));
  assert.deepEqual(both.json.faults.map((f) => [f.rule, f.joint]), [['grip', 'arm.L.hand']]);
  const other = await g.orc('bones', 'assets/man.glb', '--quick', '--holds', 'stick.glb on hips at 0.3,0,0', '--json');
  assert.ok(!JSON.stringify(other.json.faults).includes('the stick'), JSON.stringify(other.json));
});
test('what it can\'t judge it says, and judges nothing', { skip }, async () => {
  const animal = await g.orc('bones', 'assets/strider.glb', '--json');
  assert.equal(animal.code, 2);
  assert.match(animal.json.problems[0].what, /two hands, two feet and a head/);
  for (const [args, what] of [[[], /needs one file/], [['assets/stick.glb'], /has no bones/], [['assets/none.glb'], /there is no file/], [['assets/man.glb', '--clip', 'Cut'], /no clip Cut/], [['assets/man.glb', '--tall', 'big'], /no height/], [['assets/man.glb', '--holds', 'stick.glb on paw'], /no such joint/], [['assets/man.glb', '--holds', 'stick.glb on hips in Cut'], /no such clip/], [['assets/man.glb', '--holds', 'club.glb on hips'], /there is no file club\.glb/]]) {
    const { code, json } = await g.orc('bones', ...args, '--json');
    assert.equal(code, 2, JSON.stringify(json));
    assert.match(json.problems[0].what, what);
  }
});
