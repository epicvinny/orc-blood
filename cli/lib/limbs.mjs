import { add, around, back, cross, dot, rotate, scale, still, sub, times, unit, up } from './capture.mjs';

const short = (s) => s.split(':').at(-1).toLowerCase().replace(/[^a-z0-9]/g, '');
const sides = ['L', 'R'];
const parts = { hips: ['hips', 'pelvis'], root: ['root'], back: ['back1', 'spine02', 'chest2', 'spine'],
  back2: ['back2', 'spine04', 'spine03', 'spine3'],
  chest: ['spine05', 'chest4', 'spine2', 'chest'], neck: ['neck1', 'neck01', 'neck'], head: ['head'] };
// A finger is named finger 1, 2 or 3 on each hand; a twist or collar joint only turns with the bone it sits on.
const fingers = ['thumb', 'index', 'middle', 'ring', 'little'];
for (const s of sides) {
  const side = s === 'L' ? 'Left' : 'Right';
  for (const [part, names] of Object.entries({
    thigh: ['leg'+s+'upper', 'thigh'+s, side+'UpLeg', side+'Hip'],
    knee: ['leg'+s+'lower', 'calf'+s, side+'Leg', side+'Knee'],
    heel: ['leg'+s+'heel', 'foot'+s, side+'Foot', side+'Ankle'],
    toe: ['leg'+s+'foot', 'ball'+s, side+'ToeBase', side+'Toe'],
    arm: ['arm'+s+'upper', 'upperarm'+s, side+'Arm', side+'Shoulder'],
    elbow: ['arm'+s+'lower', 'lowerarm'+s, side+'ForeArm', side+'Elbow'],
    hand: ['arm'+s+'hand', 'hand'+s, side+'Hand', side+'Wrist'],
    collar: ['arm'+s+'collar', 'clavicle'+s, side+'Clavicle'],
    armtwist: ['arm'+s+'twist', 'lowerarmtwist01'+s, 'upperarmtwist01'+s, side+'LowerArmTwist'],
    legtwist: ['leg'+s+'twist', 'thightwist01'+s, 'calfTwist01'+s, side+'UpperLegTwist'],
  })) parts[part+s] = names;
  for (const f of fingers) for (const n of [1, 2, 3]) {
    const alt = f === 'little' ? ['pinky', 'little'] : [f];
    parts[f+n+s] = ['hand'+s+f+n, ...alt.map((a) => a+'0'+n+s), ...alt.map((a) => a+n+s)];
  }
}

const distance = (a, b) => Math.hypot(...sub(a, b));
function anatomy(rig, given = {}) {
  const names = rig.nodes.map((n) => n.name ?? ''), ids = {}, used = new Set();
  for (const k of Object.keys(given)) if (!Object.hasOwn(parts, k)) throw Error('unknown joint role ' + k);
  for (const [k, choices] of Object.entries(parts)) {
    if (given[k] === null) continue;
    for (const key of given[k] ? [given[k]] : choices) {
      const match = names.map((s, i) => [s, i]).filter(([s]) => given[k] ? s === key : short(s) === short(key));
      if (match.length > 1) throw Error('two joints match ' + key + ', give a unique name for ' + k);
      if (match.length) {
        const i = match[0][1];
        if (used.has(i)) throw Error('the same joint fills two roles at ' + k);
        used.add(i);
        ids[k] = i;
        break;
      }
    }
  }
  const needed = ['hips', ...sides.flatMap((s) => ['thigh', 'knee', 'heel', 'arm', 'elbow', 'hand'].map((k) => k+s))];
  for (const k of needed) if (ids[k] == null) throw Error('give the joint name for ' + k);
  const point = (k) => rig.bind[ids[k]].p;
  const leg = sides.reduce((n, s) => n + distance(point('thigh'+s), point('knee'+s)) + distance(point('knee'+s), point('heel'+s)), 0)/2;
  if (!(leg > 0)) throw Error('legs have no length');
  const left = sub(point('thighL'), point('thighR'));
  return { ids, point, leg, yaw: Math.atan2(-left[2], left[0]) };
}

function fromTo(a, b) {
  const u = unit(a), v = unit(b), d = 1 + dot(u, v);
  if (d < 1e-8) return [...unit(cross(u, Math.abs(u[1]) < 0.9 ? up : [1, 0, 0])), 0];
  return unit([...cross(u, v), d]);
}

// Intersect the two spheres around shoulder and wrist in the plane of the captured elbow.
// Keep the measured twist around the limb even when rest poses disagree.
function solve(base, goal, bend, a, b) {
  const delta = sub(goal, base), length = Math.hypot(...delta);
  const dir = length > 1e-8 ? unit(delta) : unit(bend);
  if (!(a > 0 && b > 0)) throw Error('a limb has a joint of zero length');
  const d = Math.max(Math.abs(a-b) + 1e-8, Math.min(a+b, length));
  const x = (d*d+a*a-b*b)/(2*d), h = Math.sqrt(Math.max(0, a*a-x*x));
  const pole = sub(bend, scale(dir, dot(dir, bend)));
  const normal = Math.hypot(...pole) > 1e-7 ? unit(pole) : unit(cross(dir, Math.abs(dir[1]) < 0.9 ? up : [1, 0, 0]));
  return [add(base, add(scale(dir, x), scale(normal, h))), add(base, scale(dir, d))];
}

function yaw(q) {
  const v = rotate(q, [0, 0, 1]);
  return Math.atan2(v[0], v[2]);
}
const turn = (angle) => around(up, angle);
const split = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function fit(source, target, { map, onto, turns = {}, start = 0, end = source.end, rate = 1, fps = 30, arms = 'hands' } = {}) {
  if (![start, end, rate].every(Number.isFinite) || start < 0 || end > source.end + 0.001 || !(end > start && rate > 0) ||
      ![30, 60].includes(fps)) throw Error('check start, end, rate and fps (30 or 60)');
  if (!['hands', 'bends'].includes(arms)) throw Error('arms is "hands", which keeps his hands where they are from his hips, or "bends", which keeps the bends of his elbows');
  const seconds = (end-start)/rate, count = Math.ceil(seconds*60 - 1e-5);
  if (count < 1 || count > 36000) throw Error('choose a cut between one step and ten minutes');
  const a = anatomy(source, map), b = anatomy(target, onto), size = b.leg/a.leg;
  const root = a.ids.root ?? a.ids.hips, begin = source.sample(start)[root];
  const heading = (n) => yaw(times(n.q, back(source.bind[root].q)));
  // A root already turned at the first key (a start that re-faces, a turn on the run, a spin) is turned back by
  // that heading: the pose looks ahead at the first key, the path begins in the direction the take begins with,
  // and the turn counts from zero. A capture of the pelvis alone has the same frame.
  const first = heading(begin), facing = turn(b.yaw-a.yaw), offset = first;
  const axes = turn(-a.yaw-offset);
  const names = Object.keys(a.ids).filter((k) => k !== 'root' && b.ids[k] != null);
  const corrections = {};
  for (const [k, q] of Object.entries(turns)) {
    if (!names.includes(k) || !Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite)) throw Error('check the rest turn for ' + k);
    corrections[k] = unit(q);
  }
  const path = [], frames = [], timesAt = [];
  const hips = b.ids.hips, parent = target.parents[hips];
  const fromPelvis = root === a.ids.hips;
  const restHeight = a.point('hips')[1] || -Math.min(...sides.map((s) => a.point(a.ids['toe'+s] == null ? 'heel'+s : 'toe'+s)[1]));
  let angle = 0;
  for (let i = 0; i <= count; i++) {
    const t = i === count ? seconds : i/60, pose = source.sample(start + t*rate);
    const travel = rotate(axes, scale(sub(pose[root].p, begin.p), size));
    angle += split(heading(pose[root])-first-angle);
    path.push([-travel[0], travel[2], angle]);
    if (i % (60/fps) && i !== count) continue;
    const align = times(turn(-angle-offset), facing);
    const inPlace = (p) => rotate(align, sub(p, [pose[root].p[0], 0, pose[root].p[2]]));
    const point = (k) => inPlace(pose[a.ids[k]].p);
    const delta = (k) => times(times(align, times(pose[a.ids[k]].q, back(source.bind[a.ids[k]].q))), back(facing));
    const own = target.rest.map((n) => ({ ...n }));
    const center = point('hips'), home = b.point('hips');
    const place = add(home, scale(sub(center, [fromPelvis ? 0 : a.point('hips')[0], restHeight, fromPelvis ? 0 : a.point('hips')[2]]), size));
    if (parent < 0) own[hips].p = place;
    else {
      const n = target.bind[parent];
      own[hips].p = scale(rotate(back(n.q), sub(place, n.p)), 1/n.s);
    }
    const wanted = new Map();
    for (const k of names) {
      const j = b.ids[k];
      wanted.set(j, times(times(delta(k), corrections[k] ?? still), target.bind[j].q));
    }
    const world = [];
    function put(j) {
      const p = world[target.parents[j]], n = own[j];
      if (wanted.has(j)) n.q = unit(times(back(p?.q ?? still), wanted.get(j)));
      world[j] = p ? { p: add(p.p, rotate(p.q, scale(n.p, p.s))), q: times(p.q, n.q), s: p.s*n.s } : n;
    }
    for (const j of target.order) put(j);
    for (const side of sides) for (const leg of [true, false]) {
      const [base, middle, tip] = (leg ? ['thigh', 'knee', 'heel'] : ['arm', 'elbow', 'hand']).map((k) => k+side);
      const [u, v, w] = [base, middle, tip].map((k) => b.ids[k]);
      const d = (k) => scale(sub(point(k), center), size);
      let goal = add(place, d(tip));
      if (leg) {
        // Keep a toe on the floor when the heel lifts, even on a longer boot.
        const toe = 'toe'+side;
        if (a.ids[toe] != null && b.ids[toe] != null) {
          const offset = rotate(delta(tip), sub(b.point(toe), b.point(tip)));
          const pivot = add(place, d(toe));
          pivot[1] = b.point(toe)[1] + size*(point(toe)[1] - (a.point('hips')[1] ? a.point(toe)[1] : 0));
          goal = sub(pivot, offset);
        }
      }
      const origin = world[u].p, [upper, lower] = [distance(world[u].p, world[v].p), distance(world[v].p, world[w].p)];
      if (!leg && arms === 'bends') {
        // Somebody with shorter arms would have to stretch them to get his hands there. So the hand lies the same way from the shoulder, and the elbow bends as far.
        const [p, q, r] = [base, middle, tip].map(point), bend = dot(unit(sub(q, p)), unit(sub(r, q)));
        goal = add(origin, scale(unit(sub(r, p)), Math.sqrt(upper*upper + lower*lower + 2*upper*lower*bend)));
      }
      const [joint, end] = solve(origin, goal, sub(d(middle), d(base)), upper, lower);
      for (const [j, k, dir] of [[u, v, sub(joint, origin)], [v, w, sub(end, joint)]]) {
        const rest = sub(target.bind[k].p, target.bind[j].p);
        const move = times(wanted.get(j), back(target.bind[j].q));
        wanted.set(j, times(fromTo(rotate(move, rest), dir), wanted.get(j)));
      }
    }
    // Unmapped joints between two mapped ones keep their own rest transform.
    for (const j of target.order) put(j);
    timesAt.push(t);
    frames.push(own);
  }
  return { frames, times: timesAt, path, hips, joints: names.map((k) => b.ids[k]), size, seconds };
}
