// orc bones: does a figure move as people can, and keep hands, weapon and shield out of its own body? The judging is Blood (figure/judge.blood), and runs in the
// viewer that orc model has, without a browser. Here the file says what it carries, and the answer becomes text and a strip.
import fs from 'node:fs';
import path from 'node:path';
import { plainly } from './apart.mjs';
import { drawn } from './bones-picture.mjs';
import { inPlay } from './posture-play.mjs';
import { contacts } from './bones-contacts.mjs';
import { readGlb } from './glb.mjs';
import { inLine } from './line.mjs';
import { move, remove } from './move.mjs';
import { viewer } from './model.mjs';
import { isRound } from './moves-check.mjs';
import { namesIn } from './names.mjs';
import { findGame, short } from './project.mjs';
import { noLink, options, stopped } from './say.mjs';
import { Stage } from './stage.mjs';
import { HOME, PARTS, wrong } from './tools.mjs';
import { Instance } from '../web/game.js';

export const help = `orc bones --play NAME [--json]
  Checks final poses after blending and foot placement, at every step, including actors outside the picture. See orc see NAME --around --at STEP --bones.
  A full orc check does this too for each kept play. In plays/bones.json a game can give a reason for one measured exception at a time.

orc bones FILE.glb [--clip NAME | --quick] [--holds "THING.glb on JOINT at X,Y,Z .."] [--allow-speed "CLIP on JOINT up to DEGREES because WHY"] [--plant "..."] [--grip "..."] [--tall 1.8] [--out STRIP.png] [--json]
  orc bones FILE.glb --play PLAY --posture MEASURES.json [--json]
  In a play it checks the first moving figure after posing, including the feet. Give one skin, first in every picture, on level ground.
  The measures give its place in numbers (.x .y .z), the names of its hips and neck, and the thigh, shin, ankle and ball of each leg, in order.
  Give the standing height of the hips, ankle (heel) and ball (sole) in metres. Ranges count from step 1 and include both ends.
    {"place":"runner","hips":"belt","neck":"collar","left":["a","b","c","d"],"right":["e","f","g","h"],
     "standing":0.95,"heel":0.09,"sole":0.02,"ranges":[["start",1,45],["run",46,180],["turn",181,208],["stop",209,270]]}
  Optionally add "arms":[["left shoulder","left elbow"],["right shoulder","right elbow"]]. In a run the shoulders should turn against the hips
  and each upper arm against the thigh on the same side. Give a full cycle to measure the correlation (negative for opposite motion).
  Include a full support in a run or walk. Foot travel is measured at the ball while the ankle or ball is within 1 cm of contact.
  It checks height, its change, knee bend at mid-stance and lean in the direction of travel for a run. For a run it expects 6 to 11 cm of bounce and a third in flight, within five percentage points.
  Without --play it checks the clips instead.
  Looks at every clip of a figure that is built like a person, 60 moments a second, and says what people can't do and what no fighter would, the worst first: clip,
  second, joint, by how much, and what to change.
    joints    an elbow or a knee that bends the wrong way or sideways, a shoulder, wrist, hip, back or neck turned further than people turn it, an arm that is wrung,
              a joint faster than in the hardest throw, one that turns over at once, peak angular jerk for comparing clips
    itself    a hand, a forearm, a shin, or what it carries, that goes into its own body: how deep, and where;
              and a sword in one hand that goes through the shield in the other
    blows     where the point of a weapon is fastest: whether that is before it and within reach, whether the edge leads, whether hips and chest drive the arm in that
              order, and whether both feet carry it
  WHAT IT CARRIES it can't see in the file by itself. A figure of orc make says so in its own file, models/NAME.blood, in carve.Figure:
      holds: [carve.Carry { model: "sword", on: "arm.R.hand", at: (0.03, -0.07, -0.03), edge: (0.0, -1.0, 0.0), clips: ["Cut"] }]
  For any other file: --holds "sword.glb on arm.R.hand at 0.03,-0.07,-0.03 turn 0,90,0 edge 0,-1,0 in Cut,Guard", once for each thing. at and turn are those of p.held:
  metres, -z ahead, and degrees about x, then y, then z. edge: the side that cuts, in the thing's own axes; without one it is no weapon. in: in which clips, else in all.
  A weapon that is a part of the figure needs no file, only its joint: --holds "on haft edge 0,-1,0". With --holds what the file says itself doesn't count. --tall: how many metres high the game shows it, if the file isn't in metres.
  --allow-speed "Spin on hips up to 980 because the dancer turns on ice" allows that many degrees a second for one joint in one clip. The report keeps the
  speed and the reason. A faster turn, a sudden jump or any other fault still fails.
  --plant "Step on leg.L.foot from 0.2 to 0.5" checks how far the joint slides over the ground in those seconds, in the clip alone.
  --grip "Chop on haft from 0 to 1 with hand.L at 0,0,0 and hand.R at 0,-0.3,0" checks both wrists against places on a joint as it turns, in metres as for --holds.
  Both allow a hundredth of the figure's height. Repeat for other intervals. For gaits with a moving ground use orc model.
  The strip shows the clips with the most wrong, up to four, or the one of --clip: skeleton, volumes and what it carries at 12 moments from its right and from
  ahead, paths of hands and weapon points in gold, red where something is wrong. --quick leaves it out.
  Limits are means of healthy adults and 15 degrees more; figure/able.blood names where they are from. It knows hands, feet and head by the names of their joints. An
  animal or a machine it doesn't judge. Feet that slide, torn skin and seams orc model finds.`;

const WIDTH = 190, HEIGHT = 250, MOMENTS = 12, MOST_CLIPS = 4, MOST_SAID = 30;
const three = (text, what) => {
  const all = String(text).split(',').map(Number);
  if (all.length !== 3 || !all.every(Number.isFinite)) throw stopped(`${what} is no three numbers`, 'For example: at 0.03,-0.07,-0.03');
  return all;
};
/** Degrees about x, then y, then z, as four numbers. */
export function turned(degrees) {
  const [a, b, c] = degrees.map((d) => d * Math.PI / 360), times = ([x, y, z, w], [p, q, r, s]) => [w * p + x * s + y * r - z * q, w * q + y * s + z * p - x * r, w * r + z * s + x * q - y * p, w * s - x * p - y * q - z * r];
  return times([0, 0, Math.sin(c), Math.cos(c)], times([0, Math.sin(b), 0, Math.cos(b)], [Math.sin(a), 0, 0, Math.cos(a)]));
}
/** `sword.glb on arm.R.hand at 0,0,0 turn 0,90,0 edge 0,-1,0 in Cut,Guard` as { model, on, at, turn, edge, clips }. */
export function carried(text) {
  const words = text.trim().split(/\s+/);
  // a part of the figure itself has no file
  if (words[0] === 'on') words.unshift('');
  const out = { model: words[0], on: '', at: [0, 0, 0], turn: [0, 0, 0], edge: [0, 0, 0], clips: [] }, known = { on: (w) => w, at: (w) => three(w, `at ${w}`), turn: (w) => three(w, `turn ${w}`), edge: (w) => three(w, `edge ${w}`), in: (w) => w.split(',').filter(Boolean) };
  for (let i = 1; i < words.length; i += 2) {
    if (!Object.hasOwn(known, words[i]) || words[i + 1] === undefined) throw stopped(`--holds can't be read at "${words[i]}"`, 'Write: --holds "sword.glb on arm.R.hand at 0.03,-0.07,-0.03 turn 0,90,0 edge 0,-1,0 in Cut,Guard"');
    out[words[i] === 'in' ? 'clips' : words[i]] = known[words[i]](words[i + 1]);
  }
  if (!out.on) throw stopped(`--holds doesn't say on which joint ${out.model} is`, 'Write: --holds "sword.glb on arm.R.hand"');
  return out;
}
/** What a figure's own file says that it carries, as orc make writes it. Of a file from elsewhere anything may stand there. */
export function holdsSaid(json) {
  const said = json.skins?.[0]?.extras?.holds, is3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), word = (w) => typeof w === 'string' && w.length > 0 && w.length <= 64;
  return Array.isArray(said) && said.length <= 32 && said.every((h) => (h?.model === '' || word(h?.model)) && word(h.on) && is3(h.at) && is3(h.turn) && is3(h.edge) && Array.isArray(h.clips) && h.clips.every(word)) ? said : [];
}

const metres = (x, tall) => (tall > 0.5 && tall < 4 ? `${Number(x.toFixed(2))} m` : `${Number((x / tall).toFixed(2))} heights`), at = (x) => String(Number(x.toFixed(2)));
/** A blow in one line. The step is what a game counts: sixty a second. */
export const blowLine = (b, tall) => `${b.clip}: the ${b.load} is fastest at ${at(b.second)} s (step ${Math.round(b.second * 60)}): ${metres(b.speed, tall)} a second, ${metres(b.ahead, tall)} ahead and ${Math.round(Math.abs(b.beside))} degrees to its ${b.beside >= 0 ? 'left' : 'right'}, ${metres(b.high, tall)} high, arm and weapon stretched to ${Math.round(b.stretched * 100)}%, ${b.thrust ? 'a thrust, its point' : 'the edge'} ${Math.round(b.off)} degrees beside its way; hips turn fastest at ${at(b.hips)} s, the chest at ${at(b.chest)} s`;

/** An exception belongs to a particular performance. A changed clip can outgrow it. */
export function speeds(said, clips, joints, found) {
  const limits = [], allowed = [], faults = [];
  for (const text of said) {
    const m = /^(.+?) on (.+?) up to (\d+(?:\.\d+)?) because (.+)$/.exec(text.trim());
    if (!m || !Number.isFinite(Number(m[3])) || Number(m[3]) <= 0 || !m[4].trim()) throw stopped('--allow-speed needs a clip, a joint, degrees a second and a reason', 'For example: --allow-speed "Spin on hips up to 980 because the dancer turns on ice"');
    const [, clip, joint, speed, why] = m;
    if (!clips.includes(clip)) throw stopped(`--allow-speed names no clip being judged: ${clip}`, `Choose from: ${clips.join(', ')}`);
    if (!joints.includes(joint)) throw stopped(`--allow-speed names no joint of the figure: ${joint}`, `Choose from: ${joints.join(', ')}`);
    if (limits.some((l) => l.clip === clip && l.joint === joint)) throw stopped(`two speed limits for ${joint} in ${clip}`, 'Give just one --allow-speed for this joint and clip.');
    limits.push({ clip, joint, speed: Number(speed), why });
  }
  for (const f of found) {
    const limit = f.rule === 'fast' && limits.find((l) => l.clip === f.clip && l.joint === f.joint);
    if (limit && f.much <= limit.speed) allowed.push({ ...f, limit: limit.speed, why: limit.why });
    else faults.push(f);
  }
  return { faults, allowed };
}

export async function bones(argv) {
  const { named, plain } = options(argv, { play: true, posture: true, clip: true, quick: false, holds: 'many', 'allow-speed': 'many', plant: 'many', grip: 'many', tall: true, out: true });
  if (named.play && !plain.length && !named.posture) return (await import('./bones-play.mjs')).bonesPlay(argv);
  if (plain.length !== 1) throw stopped('it needs one file', 'For example: orc bones assets/knight.glb');
  let game = null;
  try { game = findGame(); } catch { /* it may lie anywhere */ }
  const is = (f) => fs.existsSync(f) && fs.statSync(f).isFile(), find = (name, beside) => {
    const found = [beside && path.join(beside, name), path.resolve(name), game && path.join(game, 'assets', name)].find((f) => f && is(f));
    if (!found) throw stopped(`there is no file ${name}`, beside ? 'It is looked for beside the figure, here, and in the game\'s assets/.' : 'Figures are .glb files, in a game below assets/.');
    return found;
  };
  const tall = named.tall === undefined ? 0 : Number(named.tall);
  if (!(tall >= 0 && tall < 1000) || (named.tall !== undefined && tall === 0)) throw stopped(`--tall ${named.tall} is no height`, 'Metres, such as --tall 1.8');
  const file = find(plain[0]), bytes = fs.readFileSync(file), missing = ['blood', 'llvm'].map((p) => [PARTS[p].name, wrong(p)]).filter(([, w]) => w).map((x) => x.join(' ')).join(', ');
  if (missing) return { verdict: 'void', file: plain[0], problems: [{ where: 'the engine', what: `it has to read a figure, and there is missing: ${missing}`, fix: 'Run: orc doctor --install' }], lines: [] };
  const glb = readGlb(bytes), { json } = glb;
  if (!json.skins?.length) throw stopped(`${plain[0]} has no bones`, 'For a stiff model: orc model FILE.glb');
  if (named.play || named.posture) {
    if (!named.play || !named.posture || Object.keys(named).some((k) => !['play', 'posture', 'json'].includes(k))) {
      throw stopped('the play needs its own measures and no clip options', 'orc bones FILE.glb --play PLAY --posture MEASURES.json');
    }
    return inPlay(game, plain[0], glb, named.play, named.posture);
  }
  const { clips, joints } = namesIn(bytes), own = holdsSaid(json), holds = named.holds ? named.holds.map(carried) : own;
  if (named.clip !== undefined && !clips.includes(named.clip)) throw stopped(`the figure has no clip ${named.clip}`, `It has: ${clips.join(', ') || 'none'}.`);
  for (const h of holds) {
    if (!joints.includes(h.on)) throw stopped(`${h.model} hangs on ${h.on}, and the figure has no such joint`, `It has: ${joints.join(', ')}.`);
    const strange = h.clips.find((c) => !clips.includes(c));
    if (strange !== undefined) throw stopped(`${h.model} is carried in ${strange}, and the figure has no such clip`, `It has: ${clips.join(', ')}.`);
  }
  const name = (h) => (h.model ? path.basename(h.model).replace(/\.glb$/i, '') : h.on), things = holds.map((h) => (h.model === '' ? Buffer.alloc(0) : fs.readFileSync(find(/\.glb$/i.test(h.model) ? h.model : `${h.model}.glb`, path.dirname(file)))));
  // what goes round and round strikes nobody: by its name, and where its maker knew it, by that
  const order = { clip: named.clip ?? '', tall, rounds: clips.filter((c) => isRound({ name: c })), loads: holds.map((h, i) => ({ name: plainly(name(h)), on: h.on, at: h.at, turn: turned(h.turn), edge: h.edge, clips: h.clips, bytes: things[i].length })) };
  order.contacts = contacts(named.plant ?? [], named.grip ?? [], named.clip === undefined ? clips : [named.clip], joints);
  const module = await inLine(path.join(HOME, 'viewer'), 'orc bones', async () => (await viewer('figure')).module);
  const ask = (what, order, ...before) => {
    const i = new Instance(module), lay = (data) => { const where = i.alloc(Math.max(4, data.length)); i.bytes(where, data.length).set(data); return where; };
    const text = Buffer.from(JSON.stringify(order)), all = Buffer.concat(things), args = [[text, 1], ...before, [bytes, 1], [all, 1]].flatMap(([data, each]) => [lay(data), data.length / each]);
    return Uint8Array.from(i.receive(what, ...args));
  };
  const found = JSON.parse(new TextDecoder().decode(ask('orc_bones', order)));
  if (found.what) return { verdict: 'fail', file: plain[0], problems: [{ where: plain[0], what: found.what, fix: found.fix }], lines: [] };
  if (!found.person) return { verdict: 'void', file: plain[0], problems: [{ where: plain[0], what: 'nothing tells which of its joints are a person\'s: two hands, two feet and a head are looked for by their names', fix: 'An animal or a machine it can\'t judge: orc model looks at its feet and its skin. For a person call the joints so that hand, foot and head stand in their names.' }], lines: [] };
  const { blows, looked, loose, cut_short: cutShort } = found, lines = [], unchecked = [], about = (h) => `${name(h)}${h.model ? ` on ${h.on}` : ''}${h.clips.length ? ` in ${h.clips.join(', ')}` : ''}`;
  const { faults, allowed } = speeds(named['allow-speed'] ?? [], looked, joints, found.faults);
  lines.push(`${plain[0]}: ${looked.length === 1 ? `the clip ${looked[0]}` : `${looked.length} clips`}, 60 moments a second${holds.length ? `. It carries: ${holds.map(about).join('; ')}` : ''}`);
  const peak = found.jerks.reduce((best, j) => !best || j.degrees_per_second_cubed > best.degrees_per_second_cubed ? j : best, null);
  if (peak) lines.push(`peak angular jerk at 30 samples a second: ${plainly(peak.clip)}, ${at(peak.second)} s, ${plainly(peak.joint)}, ${Math.round(peak.degrees_per_second_cubed)} degrees per second cubed (a stop from the joint's speed limit gives ${Math.round(peak.stop_from_limit)})`);
  if (blows.length) lines.push('blows:', ...blows.map((b) => `  ${blowLine(b, found.tall)}`));
  // a blow that is too slow to be seen as one would pass in silence
  const calm = looked.filter((c) => !isRound({ name: c }) && !blows.some((b) => b.clip === c) && holds.some((h) => h.edge.some(Boolean) && (!h.clips.length || h.clips.includes(c))));
  if (calm.length) lines.push(`no blow in: ${calm.join(', ')}. The point of a weapon strikes from 4 heights a second on, and in a thrust from 2.5`);
  for (const f of allowed) lines.push(`allowed in ${f.clip} at ${at(f.second)} s: ${f.joint} turns ${at(f.much)} degrees a second (usual limit ${f.most}, allowed ${f.limit}) because ${plainly(f.why)}`);
  const clean = looked.filter((c) => !found.faults.some((f) => f.clip === c));
  if (clean.length) lines.push(`nothing wrong in: ${clean.join(', ')}`);
  let strip = null;
  if (!named.quick && looked.length) {
    const lacks = ['playwright', 'browser'].map((p) => [PARTS[p].name, wrong(p)]).filter(([, w]) => w).map((x) => x.join(' ')).join(', ');
    if (lacks) unchecked.push(`how it looks: a strip needs ${lacks}. Run: orc doctor --install`);
    else {
      const out = named.out ? path.resolve(named.out) : path.join(game ?? HOME, game ? '.orc/see' : 'models', `bones-${path.basename(file).replace(/\.glb$/i, '')}.png`);
      const shown = (named.clip !== undefined ? [named.clip] : [...new Set(faults.map((f) => f.clip))]).slice(0, MOST_CLIPS);
      if (shown.length) {
        if (game && !named.out) noLink(game, path.dirname(out));
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const pictures = shown.flatMap((clip) => {
          const long = json.animations[clips.indexOf(clip)].samplers.reduce((m, s) => Math.max(m, json.accessors[s.input]?.max?.[0] ?? 0), 0), own = faults.filter((f) => f.clip === clip), seconds = Array.from({ length: MOMENTS }, (_, k) => long * k / (MOMENTS - 1));
          // the worst moments have to be on it
          for (const f of own.slice(0, 3)) { const k = seconds.reduce((best, s, i) => (Math.abs(s - f.second) < Math.abs(seconds[best] - f.second) ? i : best), 0); seconds[k] = f.second; }
          return drawn(ask('orc_bones_shown', { ...order, clip }, [Buffer.from(Float32Array.from(seconds).buffer), 4]), seconds, { width: WIDTH, height: HEIGHT, clip });
        });
        const paper = await Stage.paper();
        try { const next = `${out}.${process.pid}`; remove(next); fs.writeFileSync(next, await paper.sheet(pictures, { width: WIDTH, height: HEIGHT, columns: MOMENTS })); move(next, out); } finally { await paper.close(); }
        strip = game && !named.out ? short(game, out) : named.out ?? out;
        lines.push(`strip: ${strip}: ${shown.join(', ')}, each from its right and below that from ahead, red where something is wrong`);
      }
    }
  }
  const problems = faults.slice(0, MOST_SAID).map((f) => ({ where: `${plainly(f.clip, 64)}, ${at(f.second)} s, ${plainly(f.joint, 64)}`, what: `${f.what}${f.to - f.from > 0.04 ? ` (from ${at(f.from)} to ${at(f.to)} s)` : ''}`, fix: f.fix }));
  if (faults.length > MOST_SAID) lines.push(`${faults.length - MOST_SAID} more are wrong, all in --json`);
  if (order.contacts.length) lines.push(`checked ${order.contacts.length} contacts in the clip's own space`);
  unchecked.push('sliding outside named contacts, torn skin and seams: orc model FILE.glb');
  if (!holds.length) unchecked.push('what it holds in its hands: the file says nothing of it. --holds, or holds in its carve.Figure: orc help bones');
  if (loose.length) unchecked.push(`what hangs loose on it, and a weapon may go through that: ${loose.slice(0, 8).join(', ')}${loose.length > 8 ? `, and ${loose.length - 8} more` : ''}`);
  for (const c of cutShort) unchecked.push(`the clip ${c} after its first 20 seconds`);
  return { verdict: faults.length ? 'fail' : 'pass', file: plain[0], ...(strip && { strip }), tall: found.tall, clips: looked, blows, jerks: found.jerks, faults, ...(order.contacts.length && { contacts: order.contacts }), ...(allowed.length && { allowed }), problems, unchecked, lines };
}
