// Carry the results of orc_inspect to the Blood viewer, one actor at a time.
import { GameError, Instance } from '../web/game.js';
import { poses } from '../web/poses.js';

function pack(track, actor, step) {
  const { place, world, size, yaw, second, length, still, legs, joints } = actor;
  const { nodes, files, clips } = track;
  if (joints.length !== nodes.length || joints.some((j, k) => j.name !== nodes[k])) throw new GameError('the joints changed during a play', 'Give different figures different files.');
  if (!clips.includes(actor.clip)) clips.push(actor.clip);
  const held = actor.held.filter((h) => h.file);
  track.unshaped += actor.held.length - held.length;
  const row = new Float32Array(46 + (actor.over?.length ?? 0) + (legs ? 16 : 0) + 24 * joints.length + held.length * 13);
  row.set([step, ...place, ...world, size, yaw, clips.indexOf(actor.clip), second, length, +still, legs?.much ?? 0, legs?.aloft ?? 0, legs ? 2 : 0]);
  // Earlier games do not send a camera weight. Keep the time and the excess in their ranking.
  if (actor.screen === undefined) track.noCamera = true;
  row[25] = actor.screen ?? 1;
  if (actor.support) row.set(actor.support, 26);
  else track.noSupport = true;
  if (actor.timing) row.set(actor.timing, 37);
  else track.noTiming = true;
  if (!actor.over) track.noLayers = true;
  const over = actor.over ?? [];
  // A cut carries the old pose across even when the next cue comes in at full weight.
  // Allow a quarter second for that handover. Speeds still see every step of it.
  const share = actor.share ?? 1;
  if (track.rows.length && actor.clip !== track.cues.at(-1) && share >= 0.99) track.cut = step;
  const since = step - (track.cut ?? -15);
  row[43] = Math.min(share, 0.5 + since / 30);
  row[44] = over.length;
  row.set(over, 45);
  let k = 45 + over.length;
  if (legs) for (const foot of [legs.left, legs.right]) { row.set(foot.slice(0, 8), k); k += 8; }
  for (const j of joints) { row.set(j.pose, k); row.set(j.raw, k + 12); k += 24; }
  row[k++] = held.length;
  for (const h of held) {
    if (!files.includes(h.file)) files.push(h.file);
    const joint = nodes.indexOf(h.joint);
    if (joint < 0) throw new GameError(`the joint ${h.joint} that holds ${h.file} is missing`, 'Use the name of a joint of the figure.');
    row.set([files.indexOf(h.file), joint, ...h.at, ...h.turn, ...h.size, h.passing ? 1 : 0], k);
    k += 13;
  }
  track.rows.push(Buffer.from(row.buffer));
  track.cues.push(actor.clip);
  track.last = step;
  track.place = place;
}

export function review(module, track, read) {
  const { actor, file, first, last, nodes, files, rows, cues, unshaped } = track;
  const take = (f) => {
    const bytes = read(f);
    if (!bytes) throw new GameError(`there is no ${f}`, 'Check the files of the figure and what it carries.');
    return bytes;
  };
  const parts = files.map(take);
  const order = Buffer.from(JSON.stringify({ nodes, files, sizes: parts.map((b) => b.length) }));
  const i = new Instance(module), args = [];
  for (const [bytes, each] of [[order, 1], [Buffer.concat(rows), 4], [take(file), 1], [Buffer.concat(parts), 1]]) {
    const where = i.alloc(Math.max(4, bytes.length));
    i.bytes(where, bytes.length).set(bytes);
    args.push(where, bytes.length / each);
  }
  const r = JSON.parse(i.text('orc_review', ...args));
  if (r.what) throw new GameError(r.what, r.fix);
  if (r.person && r.steps !== rows.length) throw new GameError('the viewer lost a pose', 'Check the track length.');
  for (const f of r.faults) {
    f.clip = cues[f.step - first];
    for (const v of f.readings) v.clip = cues[v.step - first];
  }
  return { actor, file, first, last, unshaped, ...(track.noCamera && { noCamera: true }), ...(track.noSupport && { noSupport: true }), ...(track.noTiming && { noTiming: true }), ...(track.noLayers && { noLayers: true }), ...r };
}

export class Tracks {
  rows = [];
  live = new Map();
  crowds = 0;
  count = 0;
  cuts = [];
  record({ actors, crowds }, step) {
    this.crowds += crowds;
    this.count += actors.length;
    for (const a of actors) {
      let t = this.live.get(a.index);
      // A new cast or a jump of more than a body length in one step begins a new shot.
      // Both sides still get checked, without differentiating across a scene cut.
      const cut = t && t.file === a.file && t.last === step - 1 && Math.hypot(...a.place.map((x, k) => x - t.place[k])) > Math.max(1, a.size * a.tall);
      if (cut) this.cuts.push({ step, actor: a.index });
      if (cut || !t || t.file !== a.file || t.last !== step - 1) {
        t = { actor: a.index, file: a.file, first: step, nodes: a.joints.map((j) => j.name), rows: [], clips: [], files: [], cues: [], unshaped: 0 };
        this.live.set(a.index, t);
        this.rows.push(t);
      }
      pack(t, a, step);
    }
  }
  async step(game, load) {
    let row = poses(game);
    if (!row) { await game.settle(load); row = poses(game); }
    if (!row) throw new GameError(`the poses are missing at step ${game.steps}`, 'Check the files that arrive late.');
    this.record(row, game.steps);
  }
  result(module, read) {
    const tracks = this.rows.map((t) => review(module, t, read));
    return { tracks, crowds: this.crowds, count: this.count, cuts: this.cuts };
  }
}
