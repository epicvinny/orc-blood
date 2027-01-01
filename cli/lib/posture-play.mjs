// Read the first moving skin from the kit's own drawing commands. Nothing
// has to be added to the picture, and a game that never asks pays nothing.
import fs from 'node:fs';
import path from 'node:path';
import { numbers } from './glb.mjs';
import { loadPlay } from './play.mjs';
import { build, newGame, reader } from './project.mjs';
import { stopped } from './say.mjs';
import { Player } from '../web/play.js';
import { judgeStride, posture } from './posture.mjs';

function need(ok, message) {
  if (!ok) throw stopped(message, 'Check the play and the measures in orc help bones.');
}

export function measures(plan) {
  const name = (n) => typeof n === 'string' && !!n.trim();
  const limb = (v) => Array.isArray(v) && v.length === 4 && v.every(name);
  need(plan && name(plan.place) && name(plan.hips) && name(plan.neck) && limb(plan.left) && limb(plan.right),
    'give the place, hips, neck and two legs of four joints each');
  need(new Set([plan.hips, plan.neck, ...plan.left, ...plan.right]).size === 10, 'give ten different joints');
  if (plan.arms !== undefined) {
    need(Array.isArray(plan.arms) && plan.arms.length === 2 &&
      plan.arms.every((a) => Array.isArray(a) && a.length === 2 && a.every(name)), 'give a shoulder and an elbow for each arm');
    need(new Set([plan.hips, plan.neck, ...plan.left, ...plan.right, ...plan.arms.flat()]).size === 14, 'give different names for the arms');
  }
  need([plan.standing, plan.heel, plan.sole].every((v) => Number.isFinite(v) && v >= 0) && plan.standing > 0,
    'give a standing height and the heights of ankle and ball in metres');
  need(Array.isArray(plan.ranges) && plan.ranges.length, 'give at least one range of steps');
  let last = 0;
  for (const range of plan.ranges) {
    need(Array.isArray(range) && range.length === 3, 'give kind, first and last step for each range');
    const [kind, a, b] = range;
    need(['run', 'start', 'stop', 'turn', 'walk'].includes(kind), 'unknown gait in the measures');
    need(Number.isSafeInteger(a) && Number.isSafeInteger(b) && a > last && b >= a, 'give whole steps starting at 1 in order without overlap');
    last = b;
  }
  return plan;
}

// A write to the moving part comes after any write of the fixed rows.
// Each joint has three rows of four floats, relative to the eye.
export function movingRows(bytes, count) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let rows;
  for (let i = 0; i < v.byteLength;) {
    need(i + 8 <= v.byteLength, 'short drawing command');
    const op = v.getUint32(i, true), size = v.getUint32(i + 4, true) * 4;
    need(i + 8 + size <= v.byteLength, 'short drawing command');
    if (op === 3 && size >= 12 && v.getUint32(i + 8, true) === 501) {
      const n = v.getUint32(i + 16, true);
      need(n <= size - 12, 'short joint buffer');
      rows = new DataView(v.buffer, v.byteOffset + i + 20, n);
    }
    i += 8 + size;
  }
  need(rows && rows.byteLength >= count * 48, 'no complete moving skin in the picture');
  return rows;
}

// The inverse bind maps a point of the model to the joint. Solve for
// the origin, also for an asset whose joints have a scale at rest.
export function origin(m) {
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m;
  const det = a*(e*i-f*h) - d*(b*i-c*h) + g*(b*f-c*e);
  need(Math.abs(det) > 1e-12, 'a joint has no inverse at rest');
  return [
    ((f*h-e*i)*x + (d*i-f*g)*y + (e*g-d*h)*z) / det,
    ((b*i-c*h)*x + (c*g-a*i)*y + (a*h-b*g)*z) / det,
    ((c*e-b*f)*x + (a*f-c*d)*y + (b*d-a*e)*z) / det,
  ];
}

function readPose(glb, plan) {
  const { skins, nodes } = glb.json;
  need(skins?.length === 1 && skins[0].inverseBindMatrices !== undefined, 'give a figure with one skin and inverse bind matrices');
  const skin = skins[0], names = skin.joints.map((i) => nodes[i].name);
  const { out, count, wide } = numbers(glb, skin.inverseBindMatrices, 'inverse bind matrices');
  need(count === names.length && wide === 16, 'expected one matrix for each joint');
  const joints = [plan.hips, plan.neck, ...plan.left, ...plan.right, ...(plan.arms?.flat() ?? [])].map((name) => {
    const j = names.indexOf(name);
    need(j >= 0 && j === names.lastIndexOf(name), `expected one joint called ${name}`);
    return { j, at: origin(out.subarray(j * 16, j * 16 + 16)) };
  });
  return (bytes, eye) => {
    const rows = movingRows(bytes, count);
    const points = joints.map(({ j, at }) => [0, 1, 2].map((axis) => {
      const v = (k) => rows.getFloat32(48 * j + 16 * axis + 4 * k, true);
      return eye[axis] + v(3) + at[0] * v(0) + at[1] * v(1) + at[2] * v(2);
    }));
    const arms = plan.arms && [points.slice(10, 12), points.slice(12, 14)];
    return { arms, hips: points[0], neck: points[1], left: points.slice(2, 6), right: points.slice(6) };
  };
}

export async function inPlay(game, file, glb, name, measureFile) {
  need(game, 'run this in a game');
  let plan;
  try { plan = JSON.parse(fs.readFileSync(measureFile, 'utf8')); }
  catch (e) { throw stopped(`cannot read ${measureFile}: ${e.message}`, 'Give a file of measures in JSON.'); }
  measures(plan);
  const pose = readPose(glb, plan), play = loadPlay(game, name);
  need(!play.wrong.length, `cannot read the play: ${play.wrong[0]?.what}`);
  const built = await build(game, { quick: true });
  if (!built.module) return { verdict: 'void', problems: built.problems, lines: [] };
  const files = reader(game), g = newGame(built.module, play), rows = [], problems = [];
  try {
    g.drops = true;
    const player = new Player(g, play);
    let last = g.numbers();
    for (;;) {
      await g.settle((f) => files.read(f));
      if (!player.next()) break;
      const step = rows.length + 1, n = g.numbers(), floor = n[plan.place + '.y'];
      need(Number.isFinite(floor), `no ground height at ${plan.place}.y`);
      g.setInspect(true);
      g.i.call('orc_draw', g.h, 960, 540, 1);
      // Inspect and commands share the host's receive buffer. Finish reading one first.
      const eye = g.i.floats('orc_camera', 16, g.h);
      const at = pose(g.i.receive('orc_commands', g.h), eye);
      const scene = g.inspect();
      const actor = scene?.actors?.[0];
      need(actor && actor.file === path.basename(file), `step ${step}: expected ${file} first in the picture`);
      g.clear();
      need(Math.hypot(at.hips[0] - actor.at[0], at.hips[2] - actor.at[2]) < plan.standing,
        `step ${step}: first skin too far from the actor`);
      const travel = ['x', 'y', 'z'].map((axis) => {
        const key = plan.place + '.' + axis;
        return n[key] - last[key];
      });
      rows.push(posture(step, at, floor, plan, travel));
      last = n;
    }
    for (const e of player.judged) if (!e.ok) problems.push({ where: `${play.name}:${e.line}`, what: e.said, fix: `got ${e.got}` });
  } finally { g.free(); }
  const ranges = plan.ranges.map(([kind, a, b]) => {
    need(b <= rows.length, `the play ended at step ${rows.length}, before ${b}`);
    return judgeStride(rows.slice(a - 1, b), plan.standing, kind, rows[a - 2], rows[b]);
  });
  const faults = ranges.flatMap((r) => r.faults);
  for (const f of faults.slice(0, 30)) problems.push({
    where: `${play.name}, step ${f.step}`, what: `${f.what} was ${f.value.toFixed(4)}`,
    fix: Number.isFinite(f.high) ? `keep it between ${f.low} and ${f.high}` : `keep it at least ${f.low}`,
  });
  const lines = ranges.map((r) => `${r.kind} ${r.first}..${r.last}: height / standing ${r.minimum.toFixed(3)} minimum, ${r.median.toFixed(3)} median, travel ${r.bounce.toFixed(3)} m, lowest knee ${r.lowest.toFixed(3)} m, ${r.knees.length} supports, ${(100*r.flight).toFixed(1)}% in flight, foot travel up to ${r.slide.toFixed(4)} m a step`);
  for (const r of ranges) if (r.swing.length) {
    lines.push(`run ${r.first}..${r.last}, correlation: ` + r.swing.map((s) => s.part + ' ' + s.value.toFixed(2)).join(', '));
  }
  const outside = rows.length - ranges.reduce((sum, r) => sum + r.last - r.first + 1, 0);
  if (faults.length > 30) lines.push(`${faults.length} faults in all, see --json`);
  const unchecked = ['raw clips and collisions: run bones without --play', 'the slope beneath each foot, and any slip while the foot is above the floor'];
  if (!plan.arms) unchecked.push('the swing of the arms and turn of the shoulders');
  if (outside) unchecked.push(`${outside} steps outside the named ranges`);
  return { verdict: problems.length ? 'fail' : 'pass', file, play: play.name, steps: rows.length, ranges, problems, unchecked, lines };
}
