// What the figures of a game do in its plays, as numbers by which two versions can be laid side by side: how high the hips are, how the limbs are held, how far a standing foot slides,
// whether a foot is let go as soon as it landed, and where he goes. The plays run in threads of their own and share their world there, without a picture.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { measured } from '../studio/measure.js';
import { opened, packed } from '../studio/take.js';
import { wayOf } from '../studio/space.js';
import { fits } from './room.mjs';
import { beginnings } from './run.mjs';
import { ofPlay } from './takes.mjs';

/** Each so many steps are looked at. */
export const EVERY = 2;
/** The joints that say how somebody holds himself, and what they are called. */
const PARTS = { hips: 'hips', neck: 'neck', head: 'head', kneeL: 'left knee', kneeR: 'right knee', heelL: 'left foot', heelR: 'right foot', elbowL: 'left elbow', elbowR: 'right elbow', handL: 'left hand', handR: 'right hand' };
export const NAMES = Object.values(PARTS);

/** So many steps at least a foot stands that came down in a run or a walk. One that is let go sooner never bore him. */
const STOOD = 5;
/** When a planned foot was let go as soon as it had landed, on the way: in steps of the play. */
export function letGo(f) {
  const out = [];
  for (const side of ['left', 'right']) for (let i = 1, landed = null; i < f.frames; i++) {
    const was = f.legs(i - 1)?.[side].beat, now = f.legs(i)?.[side].beat, [a, b] = [f.feet(i - 1), f.feet(i)];
    if (!f.there(i) || !f.there(i - 1) || was === undefined || now === undefined) landed = null;
    else if (was >= 1 && now < 0.5) landed = i;
    else if (was < 1 && now >= 1) { if (landed !== null && (i - landed) * EVERY < STOOD && Math.hypot(b[0] - a[0], b[2] - a[2]) * 60 / EVERY > 1.5) out.push(i * EVERY); landed = null; }
  }
  return out.sort((a, b) => a - b);
}
/** One figure through a play, small enough to hand over: its curves, its joints in its own axes, where it goes and which clip it plays. */
export function reduced(f) {
  const m = measured(f), keys = Object.keys(PARTS), joints = new Float32Array(f.frames * keys.length * 3).fill(NaN), places = new Float32Array(f.frames * 3).fill(NaN), clips = Array(f.frames).fill(null);
  for (let i = 0; i < f.frames; i++) {
    if (!f.there(i)) continue;
    const feet = f.feet(i), [x, , z] = wayOf(f.yaw(i));
    places.set(feet, i * 3);
    clips[i] = f.clip(i)?.name ?? null;
    keys.forEach((k, n) => { if (f.roles[k] === undefined) return; const p = f.joint(i, f.roles[k]), d = [p[0] - feet[0], p[1] - feet[1], p[2] - feet[2]]; joints.set([d[0] * z - d[2] * x, d[1], d[0] * x + d[2] * z], (i * keys.length + n) * 3); });
  }
  return { lets: letGo(f), label: f.label, person: f.person, stands: f.stands, tall: f.tall, frames: f.frames, curves: { hips: m.hips, slideL: m.slideL, slideR: m.slideR }, down: m.down, joints, places, clips };
}

/** How far a foot slides while it stands, centimetres a second. */
function slides(r) {
  let [far, n] = [0, 0];
  for (const s of ['L', 'R']) for (let i = 1; i < r.frames; i++) { const v = r.curves[`slide${s}`][i]; if (v !== null && r.down[s][i] && r.down[s][i - 1]) { far += v; n += 1; } }
  return n ? far / n * 100 / EVERY : 0;
}
/** What is different in how the same one moves, step by step, from `a` to `b`: { hips, pose, clips, way, slide, lets, weight, step }. Steps are those of the play. */
export function movesApart(a, b) {
  const frames = Math.min(a.frames, b.frames), parts = NAMES.length, hips = { by: 0, step: 0, was: 0, now: 0 }, pose = { far: 0, step: 0, part: '' }, clips = { share: 0, step: null, was: null, now: null }, way = { step: null, far: 0 };
  let both = 0;
  for (let i = 0; i < frames; i++) {
    const [x, y] = [a.curves.hips[i], b.curves.hips[i]];
    if (x === null || y === null) continue;
    both += 1;
    if (Math.abs(y - x) > Math.abs(hips.by)) Object.assign(hips, { by: y - x, step: i * EVERY, was: x, now: y });
    let [sum, n, most, part] = [0, 0, 0, ''];
    for (let k = 0; k < parts; k++) { const q = (i * parts + k) * 3, d = Math.hypot(a.joints[q] - b.joints[q], a.joints[q + 1] - b.joints[q + 1], a.joints[q + 2] - b.joints[q + 2]); if (Number.isNaN(d)) continue; sum += d; n += 1; if (d > most) { most = d; part = NAMES[k]; } }
    if (n && sum / n > pose.far) Object.assign(pose, { far: sum / n, step: i * EVERY, part, most });
    if (a.clips[i] !== b.clips[i]) { clips.share += 1; if (clips.step === null) Object.assign(clips, { step: i * EVERY, was: a.clips[i], now: b.clips[i] }); }
    const apart = Math.hypot(a.places[i * 3] - b.places[i * 3], a.places[i * 3 + 1] - b.places[i * 3 + 1], a.places[i * 3 + 2] - b.places[i * 3 + 2]);
    if (apart > 0.05 && way.step === null) way.step = i * EVERY;
    way.far = Math.max(way.far, apart);
  }
  clips.share = both ? clips.share / both : 0;
  const lets = { was: a.lets.length, now: b.lets.length, step: b.lets.find((s) => !a.lets.some((t) => Math.abs(s - t) <= STOOD)) ?? null };
  const slide = { was: slides(a), now: slides(b) }, weight = Math.abs(hips.by) + pose.far * 60 + clips.share * 10 + Math.max(0, slide.now - slide.was) * 2 + Math.min(way.far, 3) * 2 + Math.max(0, lets.now - lets.was) * 4;
  return { hips, pose, clips, way, slide, lets, weight, both, step: Math.abs(hips.by) > 4 ? hips.step : pose.step };
}
/** Something a person would call worse: he crouches where he stood, his feet slide where they held, or a foot is taken away before it bore him. */
export const worse = (m) => [
  ...(m.hips.by < -8 && m.hips.now < 80 ? [{ kind: 'low', much: -m.hips.by, step: m.hips.step, what: `hips at ${Math.round(m.hips.now)} % of standing at step ${m.hips.step}, and it was ${Math.round(m.hips.was)} %` }] : []),
  ...(m.slide.now > 6 && m.slide.now > m.slide.was * 1.5 ? [{ kind: 'slides', much: m.slide.now - m.slide.was, step: m.step, what: `${m.slide.now.toFixed(1)} cm a second, and it was ${m.slide.was.toFixed(1)}` }] : []),
  ...(m.lets.now > m.lets.was + 1 ? [{ kind: 'lets go', much: m.lets.now - m.lets.was, step: m.lets.step, what: `${m.lets.now} times, and it was ${m.lets.was}, such as at step ${m.lets.step}` }] : []),
];
const KINDS = { low: 'crouches', slides: 'slides on his standing feet', 'lets go': 'lifts a foot again right after it landed' };
/** The same fault of the same one in many plays is one thing to mend: the worst of it, and where else it shows. `moves`: what movesApart gave, with { play, who, lead }. */
export function gathered(moves) {
  const all = new Map();
  for (const m of moves) for (const w of worse(m)) { const key = `${m.who} ${w.kind}`; if (!all.has(key)) all.set(key, []); all.get(key).push({ ...w, play: m.play, who: m.who, lead: m.lead }); }
  return [...all.values()].map((list) => {
    const [first, ...others] = list.sort((a, b) => b.much - a.much);
    return { where: `${first.play}.play`, what: `${first.who} ${KINDS[first.kind]}: ${first.what}${others.length ? `. Also in ${others.slice(0, 6).map((o) => o.play).join(', ')}${others.length > 6 ? ` and ${others.length - 6} more` : ''}` : ''}`, fix: first.kind === 'lets go'
      ? `See it with orc pose ${first.play} --from ${Math.max(0, first.step - 16)} --to ${first.step + 16}${first.lead ? '' : ` --who ${first.who}`}. The kit lets a foot go when the leg to it would be stretched (\`strain\` in kit/legs.blood): he stands too high for where it lands, or it lands too far from him.`
      : `orc trace ${first.play} --at ${first.step}${first.lead ? '' : ` --who ${first.who}`} says which part of its making does that.` };
  });
}
export function movesInWords(m) {
  const out = [];
  if (!m.both) return 'never seen in both';
  if (Math.abs(m.hips.by) >= 2) out.push(`hips ${Math.abs(m.hips.by).toFixed(0)} points ${m.hips.by < 0 ? 'lower' : 'higher'} at step ${m.hips.step} (${Math.round(m.hips.now)} % of standing, was ${Math.round(m.hips.was)})`);
  if (m.pose.far >= 0.015) out.push(`holds himself ${(m.pose.far * 100).toFixed(0)} cm differently at step ${m.pose.step}, most the ${m.pose.part} (${(m.pose.most * 100).toFixed(0)} cm)`);
  if (m.clips.share > 0.02) out.push(`other movements in ${Math.round(m.clips.share * 100)} % of it, first at step ${m.clips.step}: ${m.clips.now ?? 'none'}, was ${m.clips.was ?? 'none'}`);
  if (m.slide.now > 1.5 && Math.abs(m.slide.now - m.slide.was) > Math.max(0.8, m.slide.was * 0.15)) out.push(`standing feet slide ${m.slide.now.toFixed(1)} cm a second, was ${m.slide.was.toFixed(1)}`);
  if (m.lets.now !== m.lets.was) out.push(`lifts a foot again right after it landed ${m.lets.now === 1 ? 'once' : `${m.lets.now} times`}, was ${m.lets.was}${m.lets.now > m.lets.was && m.lets.step !== null ? ` (such as at step ${m.lets.step})` : ''}`);
  if (m.way.step !== null) out.push(`goes another way from step ${m.way.step} on (up to ${m.way.far.toFixed(1)} m apart)`);
  return out.length ? out.join('; ') : 'the same';
}

/** The player and whoever comes near him, in each of these plays: [{ name, steps, figures }]. `hears(name)` after each. `wide`: so many threads. Null for a game that doesn't tell how its
 *  figures stand, as one with an older engine, or when `signal` ends it. */
export async function movementsOf(game, module, plays, { wide = 2, hears = () => {}, signal } = {}) {
  wide = fits(game, wide);
  let silent = false;
  const out = [], next = plays.map((play, i) => ({ play, i })).sort((a, b) => `${a.play.seed} ${a.play.scene}`.localeCompare(`${b.play.seed} ${b.play.scene}`)), part = Math.ceil(next.length / wide);
  await Promise.all(Array.from({ length: Math.min(wide, next.length) }, (_, k) => next.slice(k * part, (k + 1) * part)).filter((jobs) => jobs.length).map((jobs) => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { movements: true, game, module, jobs } });
    const leave = () => worker.terminate();
    signal?.addEventListener('abort', leave, { once: true });
    if (signal?.aborted) leave();
    worker.on('message', ({ i, result }) => { if (!result) { silent = true; leave(); return; } out[i] = result; hears(result.name); });
    worker.on('error', fail);
    worker.on('exit', () => { signal?.removeEventListener('abort', leave); done(); });
  })));
  return silent || signal?.aborted ? null : out;
}
if (!isMainThread && workerData?.movements) {
  const { game, module, jobs } = workerData, begin = beginnings(module, { pictures: false });
  for (const { play: asked, i } of jobs) {
    // How good the picture is changes nothing in how somebody moves. On one level all plays share one world, and that is most of the work.
    const play = { ...asked, level: 1 };
    let result;
    try {
      const { all, steps } = await ofPlay(game, module, play, { begin, others: 16, every: EVERY }), { about, floats } = packed({ title: play.name, first: 0 }, all.map(({ about: a, steps: s }) => ({ about: a, steps: s.filter((_, k) => k % EVERY === 0) })));
      result = { name: play.name, steps, figures: opened(about, floats).figures.map(reduced) };
    } catch (e) { if (e.kind === 'silent') { parentPort.postMessage({ i }); break; } result = { name: play.name, steps: 0, figures: [], ...(e.name !== 'Stopped' && { wrong: e.message }) }; }      // a play without figures is none at fault
    parentPort.postMessage({ i, result });
  }
}
