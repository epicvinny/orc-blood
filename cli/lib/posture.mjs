// The measurements belong to the pose sent to the painter. A clip alone
// cannot tell how far a planted foot has pulled down the hips.
import { dot, sub, unit } from './capture.mjs';

const degrees = 180 / Math.PI;
const middle = (a) => {
  const v = [...a].sort((x, y) => x - y);
  return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2;
};
const level = ([x, , z]) => Math.hypot(x, z);

function leg([hip, knee, ankle, ball], floor, heel, sole) {
  const along = dot(unit(sub(knee, hip)), unit(sub(ankle, knee)));
  const angle = Math.acos(Math.max(-1, Math.min(1, along))) * degrees;
  // At heel strike the ball can still be above the ground. At toe off
  // the ankle is already travelling with the leg.
  const down = Math.min(ankle[1] - heel, ball[1] - sole) - floor <= 0.01;
  return { angle, height: knee[1] - floor, down, ball };
}

// A moving elbow must swing from the shoulder. Looking only at the
// hand would also count a bend of the elbow.
function upper(arms, left, right, travel) {
  const along = (v) => (travel[0]*v[0] + travel[2]*v[2]) / level(travel);
  const turn = (a, b) => along(unit(sub(a, b)));
  const reach = ([root, end]) => turn(end, root);
  return [
    [turn(left[0], right[0]), turn(arms[0][0], arms[1][0])],
    [reach(left), reach(arms[0])],
    [reach(right), reach(arms[1])],
  ];
}

export function posture(step, { hips, neck, left, right, arms }, floor, { heel, sole }, travel) {
  const v = sub(neck, hips);
  const legs = [leg(left, floor, heel, sole), leg(right, floor, heel, sole)];
  const forward = travel && level(travel) > 1e-6
    ? degrees * Math.atan2((travel[0]*v[0] + travel[2]*v[2]) / level(travel), v[1]) : undefined;
  const swing = arms && forward !== undefined ? upper(arms, left, right, travel) : undefined;
  return { step, height: hips[1] - floor, forward, swing, lean: degrees * Math.atan2(level(v), v[1]), legs };
}

// Remove a constant offset, for instance when one arm carries a load.
// Two joints which never move cannot be said to oppose one another.
function correlation(pairs) {
  const average = (i) => pairs.reduce((s, p) => s + p[i], 0) / pairs.length;
  const x = average(0), y = average(1);
  let xx = 0, yy = 0, xy = 0;
  for (const [a, b] of pairs) {
    xx += (a-x)**2;
    yy += (b-y)**2;
    xy += (a-x)*(b-y);
  }
  return xx*yy > 1e-16 ? xy / Math.sqrt(xx*yy) : 0;
}

// Count a complete support once, at its middle. Include both ends when
// testing a plant, even when the next step belongs to a different gait.
export function judgeStride(rows, standing, kind, previous, following) {
  if (!rows.length || !(standing > 0) || !Number.isFinite(standing)) throw Error('need steps and a standing height');
  const run = kind === 'run', walk = kind === 'walk';
  if (!run && !walk && !['start', 'stop', 'turn'].includes(kind)) throw Error('expected run, walk, start, stop or turn');
  const faults = [], knees = [], heights = [];
  const check = (step, what, value, low, high) => {
    if (!Number.isFinite(value)) throw Error(`step ${step} has no finite ${what}`);
    if (value < low || value > high) faults.push({ step, what, value, low, high });
  };
  const plants = [[], []], complete = [0, 1].map((k) => previous && !previous.legs[k].down);
  let air = 0, slide = 0, change = 0, lowest = Infinity;
  for (const row of rows) {
    const { step, height, lean, legs } = row;
    if (previous && step !== previous.step + 1) throw Error(`missing step before ${step}`);
    heights.push(height);
    check(step, 'height / standing', height / standing, walk ? 0.93 : run ? 0.88 : 0.86, Infinity);
    if (previous) {
      const rise = Math.abs(height - previous.height);
      change = Math.max(change, rise);
      check(step, 'change in height (m)', rise, 0, 0.025);
    }
    if (kind === 'start') check(step, 'lean (degrees)', lean, 0, 25);
    if (run) check(step, 'lean in the direction of travel (degrees)', row.forward, 8, 14);
    if (legs.every((l) => !l.down)) air++;
    for (const [side, l] of legs.entries()) {
      lowest = Math.min(lowest, l.height);
      if (run) check(step, 'lower knee (m)', l.height, 0.38, Infinity);
      const before = previous?.legs[side], plant = plants[side];
      if (l.down) {
        if (before?.down) {
          const drift = level(sub(l.ball, before.ball));
          slide = Math.max(slide, drift);
          check(step, 'foot travel (m)', drift, 0, 0.01);
        }
        plant.push(row);
        if (!run && !walk) check(step, 'loaded knee (degrees)', l.angle, 0, 75);
      }
      if (plant.length && (!l.down || (row === rows.at(-1) && following && !following.legs[side].down))) {
        if (plant[0] !== rows[0] || complete[side]) {
          const mid = plant[Math.floor(plant.length / 2)], angle = mid.legs[side].angle;
          knees.push({ step: mid.step, side, angle });
          if (run || walk) check(mid.step, 'knee at mid-stance (degrees)', angle, run ? 30 : 10, run ? 50 : 35);
        }
        plant.length = 0;
      }
    }
    previous = row;
  }
  const first = rows[0].step, last = rows.at(-1).step;
  const median = middle(heights) / standing, minimum = Math.min(...heights) / standing;
  const bounce = Math.max(...heights) - Math.min(...heights), flight = air / rows.length;
  if (run || walk) check(first, 'complete supports', knees.length, 1, Infinity);
  const swing = [];
  if (run) {
    if (rows[0].swing) {
      for (const [i, part] of ['shoulders and hips', 'left arm and leg', 'right arm and leg'].entries()) {
        const value = correlation(rows.map((row) => row.swing[i]));
        swing.push({ part, value });
        check(first, 'correlation of ' + part, value, -1.000001, -Number.EPSILON);
      }
    }
    check(first, 'median height / standing', median, 0.94, Infinity);
    check(first, 'vertical travel (m)', bounce, 0.06, 0.11);
    // The number of whole pictures in flight changes with the landing phase.
    check(first, 'share in flight', flight, 1 / 3 - 0.05, 1 / 3 + 0.05);
  }
  return { kind, first, last, minimum, median, lowest, bounce, change, flight, slide, swing, knees, faults };
}
