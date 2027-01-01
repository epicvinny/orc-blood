// One set of rules for a play on its own and the same play in orc check.
import fs from 'node:fs';
import path from 'node:path';
import { plainly } from './apart.mjs';
import { inLine } from './line.mjs';
import { viewer } from './model.mjs';
import { badLines, loadPlay } from './play.mjs';
import { build, findGame, sum } from './project.mjs';
import { runPlay } from './run.mjs';
import { noLink, options, stopped } from './say.mjs';
import { HOME } from './tools.mjs';

/** { module, sum }: the sum says which judge it was, for whoever keeps what it found. */
export const judgeModule = () => inLine(path.join(HOME, 'viewer'), 'orc bones', async () => { const { module, bytes } = await viewer('figure'); return { module, sum: sum(bytes) }; });
const rules = 'plays/bones.json';
const key = (f) => JSON.stringify([f.play, f.actor, f.file, f.joint, f.rule, f.side]);

export function exceptions(game) {
  const table = new Map(), file = path.join(game, rules);
  noLink(game, file);
  if (!fs.existsSync(file)) return table;
  const fail = (what) => { throw stopped(`${rules} ${what}`, 'Give an array of {play, actor, file, joint, rule, side, limit, reason}. Use the exact names from orc bones --play NAME --json.'); };
  let all;
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail('cannot be read'); }
  if (!Array.isArray(all)) fail('must be a list');
  for (const [n, x] of all.entries()) {
    if (!x || !['play', 'file', 'joint', 'rule', 'reason'].every((k) => typeof x[k] === 'string' && x[k].trim() && !x[k].includes('*')) ||
      !['low', 'high'].includes(x.side) || !Number.isFinite(x.limit) || !Number.isSafeInteger(x.actor) || x.actor < 0 || Object.keys(x).length !== 8) fail(`has an incomplete exception at row ${n + 1}`);
    if (table.has(key(x))) fail(`repeats an exception at row ${n + 1}`);
    table.set(key(x), x);
  }
  return table;
}

const number = (n) => Number(n.toFixed(4));
const range = (f) => f.most >= 1e8 ? `at least ${number(f.least)}` : f.least <= -1e8 ? `at most ${number(f.most)}` : `${number(f.least)} to ${number(f.most)}`;
const line = (f) => `step ${f.step} (${f.second.toFixed(3)} s), actor ${f.actor} ${plainly(f.file)}${f.clip ? ' in ' + plainly(f.clip) : ''}, ${plainly(f.joint)} ${plainly(f.what)}. ${number(f.much)} ${f.unit}, allowed ${range(f)} ${f.unit} (${f.count} times)`;

export function findings(name, result, table) {
  const play = name.replace(/^plays\//, '').replace(/\.play$/, '');
  const faults = [], allowed = [], unchecked = [], lines = [];
  const { tracks, count, crowds, cuts } = result;
  let checked = 0;
  if (crowds) unchecked.push(`baked meshes and cards in ${crowds} crowd groups across the steps. Individual actors in those groups are included`);
  for (const t of tracks) {
    const who = `actor ${t.actor} ${plainly(t.file)}, steps ${t.first} to ${t.last}`;
    if (!t.person) { unchecked.push(`${who} has no recognised human skeleton`); continue; }
    checked += t.steps;
    if (t.missing.length) unchecked.push(`${who} has no complete set of joints for ${t.missing.join(', ')}`);
    if (t.unshaped) unchecked.push(`${who} carries ${t.unshaped} objects without a mesh across the steps`);
    if (t.compared < t.steps) unchecked.push(`${who} has no recording at ${t.steps - t.compared} steps`);
    lines.push(`${who}, compared ${t.compared} poses, ${t.strides.length} strides. Lowest hips ${number(t.lowest)} of standing at step ${t.low_step}, lowest knee ${number(t.knee)} m at step ${t.knee_step}.`);
    for (const found of t.faults) {
      const side = found.much < found.least ? 'low' : 'high';
      const f = { play, actor: t.actor, file: t.file, ...found, side, second: found.step / 60 };
      const ok = table.get(key(f));
      if (ok && (side === 'low' ? f.much >= ok.limit : f.much <= ok.limit)) allowed.push({ ...f, limit: ok.limit, reason: ok.reason });
      else faults.push(f);
    }
  }
  faults.sort((a, b) => b.over - a.over || a.step - b.step);
  const summary = `${checked} of ${count} actor poses checked, ${faults.length} faults, ${allowed.length} accepted`;
  const problems = faults.map((f) => ({ where: name, what: line(f), fix: `Look with orc see ${play} --around --actor ${f.actor} --at ${f.step} --studio --bones. Check ${plainly(f.rule)}.` }));
  for (const x of cuts) lines.push(`A new shot at step ${x.step} for actor ${x.actor}. Speed starts over.`);
  for (const f of allowed) lines.push(`Accepted up to ${f.limit} because ${plainly(f.reason)}. ${line(f)}`);
  return { checked, summary, faults, allowed, problems, unchecked, lines: [summary, ...lines] };
}

/** What orc check says of all plays together, so that it can be read. The same fault of the same joint shows in play after play and is one thing to mend: it is told once, where it is worst, and in
 *  how many others it is. What wasn't looked at is said once for all plays, too. `all`: [{ name, faults, problems, unchecked }], the faults of a play in the order of its problems. */
export function inFew(all, most = 8) {
  const kinds = new Map(), said = new Map(), plain = (name) => name.replace(/^plays\//, '').replace(/\.play$/, '');
  for (const { name, faults, problems, unchecked } of all) {
    faults.forEach((f, i) => { const key = `${f.file} ${f.joint} ${f.rule} ${f.side}`; if (!kinds.has(key)) kinds.set(key, { over: -1, plays: new Set() }); const k = kinds.get(key); k.plays.add(name); if (f.over > k.over) Object.assign(k, { over: f.over, worst: problems[i] }); });
    for (const s of unchecked) {
      const what = s.replace(/^actor \d+ /, '').replace(/, steps \d+ to \d+/, '').replace(/\b\d+ (steps|objects|crowd groups)\b/g, 'some $1');
      if (!said.has(what)) said.set(what, new Set());
      said.get(what).add(name);
    }
  }
  const sorted = [...kinds.values()].sort((a, b) => b.over - a.over), names = (plays, without) => { const list = [...plays].filter((n) => n !== without).map(plain); return list.length > 4 ? `${list.length} more plays` : list.join(', '); };
  const problems = sorted.slice(0, most).map(({ worst, plays }) => ({ ...worst, what: `${worst.what}${plays.size > 1 ? `. Also in ${names(plays, worst.where)}` : ''}` }));
  if (sorted.length > most) problems.push({ where: 'the poses', what: sorted.length === most + 1 ? 'one more kind of fault, less than these' : `${sorted.length - most} more kinds of faults, each less than these`, fix: 'All of a play, the worst first: orc bones --play NAME' });
  return { problems, notes: [...said].map(([what, plays]) => `${what} (in ${plays.size === 1 ? [...plays][0] : `${plays.size} plays`})`) };
}

export async function bonesPlay(argv) {
  const { named, plain } = options(argv, { play: true });
  if (!named.play || plain.length) throw stopped('it needs one play', 'Use orc bones --play NAME.');
  const game = findGame(), play = loadPlay(game, named.play);
  if (play.wrong.length) return { verdict: 'fail', problems: badLines(play), lines: [] };
  const table = exceptions(game);
  return inLine(game, 'orc bones', async () => {
    const { module, problems } = await build(game, { quick: true });
    if (!module) return { verdict: 'fail', problems, lines: [] };
    const { module: bones } = await judgeModule(), start = performance.now();
    const ran = await runPlay(game, module, play, { name: play.name, bones, posesOnly: true });
    if (!ran.poses || ran.problems.length) return { verdict: 'fail', problems: ran.problems, lines: [] };
    const r = findings(play.name, ran.poses, table);
    const seconds = (performance.now() - start) / 1000;
    r.lines.unshift(`${play.name}, ${ran.steps} steps in ${seconds.toFixed(3)} s after building.`);
    return { verdict: r.faults.length ? 'fail' : r.checked ? 'pass' : 'void', steps: ran.steps, seconds, ...r, ...ran.poses };
  });
}
