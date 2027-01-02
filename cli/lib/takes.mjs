// Where orc pose gets its figures from: a play or a mark, which the game plays here without a picture, or a clip of a .glb or a .bvh. Each becomes plain numbers for
// every step (studio/take.js), so that whoever looks at them afterwards needs no game.
import fs from 'node:fs';
import path from 'node:path';
import { Same } from '../web/diary.js';
import { Player } from '../web/play.js';
import { readPoses } from '../web/poses.js';
import { opened as openedGlb, skeleton } from '../studio/model.js';
import { MAKING, readMaking, readReasons, REASONS, reckoned } from '../studio/making.js';
import { isPerson, rolesOf, stands } from '../studio/measure.js';
import { wayOf } from '../studio/space.js';
import { capture } from './capture.mjs';
import { ledShort, legsOfLed } from './leading.mjs';
import { assetsOf, newGame, reader } from './project.mjs';
import { stopped } from './say.mjs';

const nameOf = (file) => path.basename(file).replace(/\.\w+$/, '');
/** What is the same in all steps: its joints, which of them is which part, and how high its hips are when it stands. `rest`: of its file, for the order of `nodes`. */
function aboutOf({ file, label, nodes, rest, low, size, tall }) {
  const roles = rolesOf(nodes.map((n) => n.name)), kids = nodes.map(() => 0);
  for (const n of nodes) if (n.parent >= 0) kids[n.parent] += 1;
  // lines between joints that lie at one place, or from where the whole file begins, say nothing
  const bony = nodes.map((n, k) => n.parent >= 0 && n.parent !== nodes.findIndex((x) => x.parent < 0 && x.name === nodes[n.parent].name && !(roles.hips === n.parent)));
  return { file, label, nodes: nodes.map(({ name, parent }) => ({ name, parent })), roles, bony, person: isPerson(roles), tall: tall * size, stands: rest ? stands(rest, roles, low, size) : 0 };
}

/** Plays it up to `to` and keeps what the figures do from `from` on: { all: [{ about, steps }], first, steps, parts, words }. `who`: a part of a file's name or a number; else whoever
 *  the player is. `keys`: [{ step, held }], whenever others are down. `others`: also those who come so near to that one, in metres. `makes`: also how each step of that one's pose was made (studio/making.js).
 *  `begin`: where games begin that share their world (run.mjs). `every`: only each so many steps are looked at, and the rest are empty. */
export async function ofPlay(game, module, play, { from = 0, to = Infinity, who = null, others = 0, makes = false, begin = null, every = 1, hears = () => {} } = {}) {
  const files = reader(game), g = begin ? (await begin(play, (f) => files.read(f))).twin() : newGame(module, play), same = play.mark ? new Same(play.mark) : null, tracks = [], words = [], keys = [], actions = g.about?.actions?.map((a) => a.name) ?? [];
  g.drops = true;
  // what workers would unpack is for pictures, and nobody draws here
  g.job = () => null;
  const bring = () => g.settle((f) => files.read(f)), p = new Player(g, play), me = { at: null };
  let parts = null, last = 0;
  const look = async () => {
    let bytes = null;
    for (let i = 0; i < 8; i++) { bytes = g.hasInspect() ? g.i.receive('orc_inspect', g.h, 3) : null; if (bytes?.length || !g.lacks()) break; await bring(); }
    if (!bytes?.length) throw Object.assign(stopped('this build of the game doesn\'t say how its figures stand', 'Its engine is older than orc pose: run orc upgrade in the game\'s folder. A mark that was played on such a build can be posed without --as-played.', 'orc_inspect'), { kind: 'silent' });
    const { actors } = readPoses(bytes), i = g.steps - from, free = new Set(tracks);
    for (const a of actors) {
      // the same one as in the step before: so many joints, and the nearest
      const near = [...free].filter((t) => t.joints === a.joints.length && t.seen >= i - 2 * every).map((t) => ({ t, far: Math.hypot(...t.last.map((x, k) => x - a.place[k])) })).sort((x, y) => x.far - y.far)[0];
      const t = near && near.far < 3 ? near.t : tracks[tracks.push({ joints: a.joints.length, files: new Map(), steps: [], first: a }) - 1];
      free.delete(t);
      Object.assign(t, { last: a.place, seen: i, index: actors.indexOf(a) });
      t.files.set(a.file, (t.files.get(a.file) ?? 0) + 1);
      const joints = new Float32Array(a.joints.length * 12), raw = new Float32Array(a.joints.length * 12);
      a.joints.forEach((j, k) => { joints.set(j.pose, k * 12); raw.set(j.raw, k * 12); });
      t.steps[i] = { world: a.world, feet: a.place, yaw: a.yaw, size: a.size, legs: a.legs, clip: { name: a.clip, second: a.second, length: a.length, share: a.share, still: a.still > 0 }, joints, raw, held: a.held };
    }
    if (makes) {
      // whom it is about is known from the first step on: the nearest to the player, or who was named
      makes = typeof makes === 'object' ? makes : tracks.filter((t) => t.seen === i && (who === null || (/^\d+$/.test(who) ? tracks[Number(who) - 1] === t : [...t.files.keys()].some((f) => f.includes(who)))));
      let said = null;
      for (const t of makes) if (t.seen === i) {
        const a = actors[t.index], m = readMaking(g.i.receive('orc_inspect', g.h, MAKING + a.index));
        t.roles ??= rolesOf(a.joints.map((j) => j.name));
        // an engine from before it takes this number for something else: that is ended at once, and nobody asks again
        if (!m && !t.makes) { g.setInspect(false); makes = false; break; }
        // an engine that tells who leads him and not yet how his feet stand
        if (m?.lead) Object.assign(t.steps[i], { lead: m.lead, legs: a.legs ?? legsOfLed(m.lead) });
        if (!m || !isPerson(t.roles)) continue;
        said ??= readReasons(g.i.receive('orc_inspect', g.h, REASONS));
        // the game says them of its actors, and that is the one of the same file at the same place
        (t.makes ??= [])[i] = { ...reckoned(m, a, t.roles), reasons: said.filter((r) => r.file === a.file && Math.hypot(...r.at.map((x, k) => x - a.place[k])) < 0.5) };
      }
    }
    if (!me.at) { let s = null; try { s = g.senses().me; } catch { /* a game that says nothing of itself */ } const c = g.camera(); me.at = s ?? [0, 1, 2].map((k) => c.eye[k] + c.ahead[k] * 4); }
    words[i] = g.told();
  };
  for (;;) {
    await bring();
    if (g.steps >= from && (g.steps - from) % every === 0) await look();
    if (g.steps >= to) break;
    const input = p.input();
    if (!input) break;
    const held = actions.filter((_, k) => input.held & (1 << k)).join('+');
    if (held !== (keys.at(-1)?.held ?? '')) keys.push({ step: g.steps + 1, held });
    try { g.step(input); } catch (e) { if (e.name !== 'GameError') throw e; hears(`the game falls in step ${g.steps + 1}: ${e.message}`); break; }
    parts ??= same?.look(g) ?? null;
    if (g.steps - last >= 3600) { last = g.steps; hears(`${g.steps} steps`); }
  }
  if (!tracks.length) throw stopped(`there is no figure in the steps from ${from} on`, 'A figure is an actor of the kit (p.actor) with a skeleton.');
  for (const t of tracks) t.file = [...t.files].sort((a, b) => b[1] - a[1])[0][0];
  const far = (t) => Math.min(...t.steps.map((s) => (s ? Math.hypot(s.feet[0] - me.at[0], s.feet[2] - me.at[2]) : Infinity)).slice(0, 2)), names = tracks.map((t) => nameOf(t.file));
  let lead = who === null ? tracks.toSorted((a, b) => far(a) - far(b))[0] : /^\d+$/.test(who) ? tracks[Number(who) - 1] : tracks.filter((t) => t.file.includes(who)).sort((a, b) => b.steps.filter(Boolean).length - a.steps.filter(Boolean).length)[0];
  if (!lead) throw stopped(`there is no figure ${who}`, `There are: ${names.map((n, i) => `${i + 1} ${n}`).join(', ')}.`);
  const nearby = others > 0 ? tracks.filter((t) => t !== lead && t.steps.some((s, i) => s && lead.steps[i] && Math.hypot(s.feet[0] - lead.steps[i].feet[0], s.feet[2] - lead.steps[i].feet[2]) < others)) : [];
  const all = [lead, ...nearby].map((t) => {
    const a = t.steps.find(Boolean), glb = files.read(t.file), rest = glb ? skeleton(openedGlb(glb).json).rest : null, { low, tall, joints } = t.first;
    return { about: { ...aboutOf({ file: t.file, label: nameOf(t.file), nodes: joints, rest, low, size: a.size, tall }), ...(t !== lead && { plain: true }), ...(t.steps.some((s) => s?.lead?.leads.length) && { led: t.steps.map((s) => (s?.lead?.leads.length ? ledShort(s) : '')) }) }, steps: t.steps, ...(t.makes && { makes: t.makes }) };
  });
  return { all, first: from, steps: g.steps, parts, words, keys, ground: (step) => lead.steps[step - from]?.feet[1] ?? 0, there: tracks.map((t, i) => ({ number: i + 1, file: t.file, steps: t.steps.filter(Boolean).length, lead: t === lead })) };
}

/** A clip, sixty times a second, on the figure of its own file or of `on`: { all, first: 0 }. `tall`: metres, or the file's own size. */
export function ofClip(bytes, { clip = null, name, file, on = null, tall = 0, from = 0, to = Infinity, rate = 1, loop = false }) {
  const c = capture(Buffer.from(bytes), clip ?? undefined, (uri) => fs.readFileSync(path.join(path.dirname(name), uri))), isGlb = bytes[0] === 0x67 && bytes[1] === 0x6c;
  const own = isGlb ? skeleton(openedGlb(bytes).json) : { nodes: c.order.map((i) => ({ name: c.nodes[i].name ?? '', parent: c.parents[i] < 0 ? -1 : c.order.indexOf(c.parents[i]), file: i })) };
  const target = on ? skeleton(openedGlb(on).json) : own, source = target.nodes.map((n) => (on ? own.nodes.findIndex((x) => x.name === n.name) : own.nodes.indexOf(n)));
  const full = ({ p, q: [x, y, z, w], s }) => [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y - z * w) * s, 2 * (x * z + y * w) * s, p[0], 2 * (x * y + z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z - x * w) * s, p[1], 2 * (x * z - y * w) * s, 2 * (y * z + x * w) * s, (1 - 2 * (x * x + y * y)) * s, p[2]];
  const bind = target.nodes.map((n, k) => (source[k] < 0 ? null : full(c.bind[own.nodes[source[k]].file]))), places = bind.filter(Boolean), low = Math.min(...places.map((m) => m[7])), high = Math.max(...places.map((m) => m[7]));
  const size = tall > 0 ? tall / (high - low) : high - low > 20 ? 0.01 : 1, steps = [], many = Math.max(1, Math.round(c.end * 60 / rate)), roles = rolesOf(target.nodes.map((n) => n.name));
  for (let i = loop ? from : Math.max(0, from); i <= (loop ? to : Math.min(many, to)); i++) {
    const second = loop && c.end > 0 ? ((i * rate / 60) % c.end + c.end) % c.end : Math.min(c.end, i * rate / 60), at = c.sample(second), joints = new Float32Array(target.nodes.length * 12);
    target.nodes.forEach((n, k) => { joints.set(source[k] < 0 ? bind[0] ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : full(at[own.nodes[source[k]].file]), k * 12); });
    const hips = (roles.hips ?? 0) * 12, feet = [joints[hips + 3] * size, 0, joints[hips + 11] * size];
    steps.push({ world: [size, 0, 0, 0, 0, size, 0, -low * size, 0, 0, size, 0], feet, yaw: Math.PI, size, legs: null, clip: { name: clip ?? path.basename(name), second, length: c.end, share: 1, still: false }, joints, held: [] });
  }
  const rest = new Float64Array(target.nodes.length * 12);
  bind.forEach((m, k) => { if (m) rest.set(m, k * 12); });
  return { all: [{ about: aboutOf({ file, label: `${nameOf(name)}${clip ? ` ${clip}` : ''}`, nodes: target.nodes, rest, low, size, tall: high - low }), steps }], first: Math.max(0, from), steps: many };
}
/** Whether a clip's joints have the names that a figure's joints have, so that it can move it. */
ofClip.fits = (bytes, body) => { const glb = bytes[0] === 0x67 && bytes[1] === 0x6c, its = new Set(glb ? skeleton(openedGlb(bytes).json).nodes.map((n) => n.name) : []), r = rolesOf(skeleton(openedGlb(body).json).nodes.map((n) => n.name)), all = skeleton(openedGlb(body).json).nodes; return isPerson(r) && Object.values(r).filter((k) => its.has(all[k].name)).length >= Object.values(r).length * 0.7; };
export const clipsOf = (bytes) => (bytes[0] === 0x67 ? (openedGlb(bytes).json.animations ?? []).map((a) => a.name ?? '') : []);
export { assetsOf, wayOf };
