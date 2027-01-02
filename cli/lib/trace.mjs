// orc trace: why does it stand like this? A play goes on without a picture, and for each step the figure says how high its hips were and where its feet were after every part of its making: the
// recording, the blend, what is left of a cut, low in the knees, leaning, planting, reaching. So one line says which of them did it.
import { STEPS } from '../web/game.js';
import { steps as readSteps } from '../web/play.js';
import { COLUMNS } from '../studio/making.js';
import { apartAt, feetAt, leaderOf, ledAt, ledIn, ledInWords } from './leading.mjs';
import { inLine } from './line.mjs';
import { asPlayed } from './marks.mjs';
import { badLines, loadPlay } from './play.mjs';
import { build, findGame, newGame, reader } from './project.mjs';
import { options, stopped, tell } from './say.mjs';
import { inWords as mendedInWords, mended } from './mended.mjs';
import { ofPlay } from './takes.mjs';

export const help = `orc trace PLAY|MARK [--from TIME] [--to TIME] [--every N] [--who NAME] [--all] [--json]
orc trace MARK --line [--from TIME] [--to TIME] [--json]
  Why does a figure stand like this? For a stretch of a play it says after each part of its making how high the hips are and what that part did to them: the recording, the blend, what
  is left of a cut, low in the knees, leaning, a leg that is too short, each foot, looking, reaching. Above that stands the one line that matters: at which step the hips are lowest, and
  which part took how much.
  --from, --to   the stretch, such as --from 1.8s --to 2.4s, or in steps: --from 110 --to 145. In a mark --from -2s counts back from the key. Without it the whole play
  --at TIME      one step with all its numbers
  --every N      each Nth step in the table (else some twenty rows)
  --who NAME     another figure: a part of its file's name, or its number in the list of orc pose
  --all          all parts, also those that did nothing
  --line         a mark of a game with others: where the page had guessed wrong and the server mended it. Who jumped, when, by how much
  --as-played    a mark with the build that was played
  --json         every step with every part: hips, both feet, and the numbers that the part went by`;

const cm = (x) => (x === null || x === undefined ? '-' : (x * 100).toFixed(1)), signed = (x) => { const s = cm(x); return Math.abs(x) < 0.0005 ? '.' : x > 0 ? `+${s}` : s; };
/** What a part went by, in words: those that say something. */
const saysOf = (says) => Object.entries(says).filter(([k, v]) => k !== 'down' && Math.abs(v) >= 0.001).map(([k, v]) => `${k} ${/lacks|asks/.test(k) ? `${cm(v)} cm` : k === 'degrees' ? `${v.toFixed(1)}` : v.toFixed(2)}`).join(', ');
/** Why he is low: what his gait, a hill and a push ask for. His knees follow that slowly, so it is told from the step at which most was asked. */
const whyOf = (why) => { const parts = ['its gait', 'a hill', 'the push'].filter((k) => Math.abs(why[k] ?? 0) >= 0.0005).sort((a, b) => Math.abs(why[b]) - Math.abs(why[a])); return parts.map((k) => `${k} ${cm(why[k])}${k === 'the push' ? ` at ${why['push in m/s2'].toFixed(0)} m/s2` : ''}`).join(', '); };

/** So many steps back a push may still be felt. */
const FELT = 45;
/** The sentence that matters: where the hips lose their height at this step. `before`: the steps that came before it. */
export function verdictOf(t, stands, before = []) {
  const asked = [...before.filter((b) => b.step < t.step && b.step >= t.step - FELT), t].reduce((a, b) => ((b.why.asked ?? 0) > (a.why.asked ?? 0) ? b : a), t), since = asked === t || (asked.why.asked ?? 0) < (t.why.asked ?? 0) + 0.01 ? '' : `, asked for ${t.step - asked.step} steps before`;
  const parts = t.heights.filter((h) => Math.abs(h.by) >= 0.01).sort((a, b) => a.by - b.by), recording = t.clipHips === null ? null : t.clipHips - stands;
  const named = parts.map((h) => `${h.name} ${signed(h.by)}${h.name === 'low in the knees' && whyOf(asked.why) ? ` (${whyOf(asked.why)}${since})` : ''}${h.name === 'down for a short leg' ? ` (${saysOf(h.says)})` : ''}`);
  return `hips ${cm(t.hips)} cm up, ${Math.round(t.hips / stands * 100)}% of standing${recording === null ? '' : `; the recording itself ${signed(recording)}`}${named.length ? `; ${named.join('; ')}` : ''}`;
}

/** Prices are large in one search and small in another: as many digits as it takes to tell them apart. */
const price = (x) => x.toFixed(Math.abs(x) >= 3 ? 1 : Math.abs(x) >= 0.3 ? 2 : 3);
/** The parts that count in a price, the largest first. */
const costsOf = (w, most = 4) => { const all = Object.entries(w.parts).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), least = Math.min(0.05, Math.abs(all[0]?.[1] ?? 0) * 0.05); return all.filter(([, v]) => v && Math.abs(v) >= least).slice(0, most).map(([k, v]) => `${k} ${price(v)}`).join(', '); };
/** The row of the keys below the curves of orc pose: what is held, each until the next change. */
export function rowsOfKeys({ keys = [], first = 0, all }) {
  const frames = Math.max(0, ...(all ?? []).map((f) => f.steps.length)), before = keys.findLast((k) => k.step <= first), spans = [[0, before?.held ?? ''], ...keys.filter((k) => k.step > first && k.step < first + frames).map((k) => [k.step - first, k.held])];
  return spans.some(([, held]) => held) ? [{ name: 'keys', spans }] : [];
}
/** In which order the parts are told: as they are made, and one that nobody knows here last. */
const ranks = (name) => { const k = Object.keys(COLUMNS).indexOf(name); return k < 0 ? 99 : k; };
/** The choices that were made in these steps, each once and only where something changed: [{ step, what, took, beat }]. */
export function chosenIn(steps) {
  const all = [];
  for (const t of steps) for (const r of t.reasons ?? []) {
    const [took, ...beat] = r.ways;
    if (r.ago === 0 && took && !/, to go on$/.test(took.name)) all.push({ step: t.step, what: r.what, took, beat });
  }
  return all;
}
const costing = (w, most) => `for ${price(w.sum)}${costsOf(w, most) ? ` (${costsOf(w, most)})` : ''}`;
const choiceLine = (c) => `step ${c.step}, ${c.what}: ${c.took.name} ${costing(c.took)}${c.beat.length ? `; it beat ${c.beat.slice(0, 2).map((w) => `${w.name.replace(', to go on', '')}${/, to go on$/.test(w.name) ? ' (to go on)' : ''} ${costing(w, 3)}`).join(' and ')}` : ''}`;
/** Which keys went down and up, and when, in one line: those of a stretch. */
export function keysIn(keys, from = 0, to = Infinity, most = 12) {
  const all = keys.filter((k, i) => k.step <= to && (k.step >= from || (keys[i + 1]?.step ?? Infinity) > from)), shown = all.slice(0, most);
  return shown.some((k) => k.held) ? `Keys: ${shown.map((k) => `${k.step < from ? 'before' : `step ${k.step}`} ${k.held || 'none'}`).join(', ')}${all.length > most ? `, and ${all.length - most} changes more` : ''}.` : null;
}
/** What the game itself says and how that changed: words, flags and whole numbers, by name as [[i, value], ..], the first as it was in the beginning. What changes nearly always is a clock and
 *  says nothing, and so does a number that is now and then whole. */
function telling(words) {
  const all = new Map(), not = new Set(), plain = (v) => typeof v === 'string' || typeof v === 'boolean' || Number.isInteger(v);
  words.forEach((now, i) => {
    for (const [k, v] of Object.entries(now ?? {})) {
      if (k.startsWith('sound.')) continue;
      if (!plain(v)) { not.add(k); continue; }
      const row = all.get(k) ?? all.set(k, []).get(k);
      if (row.at(-1)?.[1] !== v) row.push([i, v]);
    }
  });
  for (const [k, row] of all) { const counts = typeof row[0][1] === 'number'; if (not.has(k) || row.length < 2 || row.length - 1 > Math.max(counts ? 3 : 6, words.length / (counts ? 100 : 8))) all.delete(k); }
  return all;
}
/** That step by step: [{ step, changes: ['does stands -> goes'] }]. */
export function saidIn(words, from) {
  const at = new Map(), say = (v) => (v === '' ? '-' : v);
  for (const [k, row] of telling(words)) for (let n = 1; n < row.length; n++) { const step = from + row[n][0]; (at.get(step) ?? at.set(step, []).get(step)).push(`${k} ${say(row[n - 1][1])} -> ${say(row[n][1])}`); }
  return [...at].sort(([a], [b]) => a - b).map(([step, changes]) => ({ step, changes }));
}
/** And as rows for the lanes of orc pose: [{ name, spans: [[i, value], ..] }], each value until the next one. Words say most, then flags, then counts. */
export function rowsOf(words, most = 7) {
  const rank = { string: 0, boolean: 1, number: 2 };
  return [...telling(words)].map(([name, spans]) => ({ name, spans })).sort((a, b) => rank[typeof a.spans[0][1]] - rank[typeof b.spans[0][1]] || a.spans[1][0] - b.spans[1][0]).slice(0, most);
}

export async function trace(argv) {
  const { named, plain } = options(argv, { from: true, to: true, at: true, every: true, who: true, all: false, 'as-played': false, line: false });
  if (plain.length !== 1) throw stopped(plain.length ? 'orc trace looks at one play at a time' : 'it does not say which play', 'For example: orc trace win --from 1.8s --to 2.4s');
  const game = findGame(), play = loadPlay(game, plain[0]), { mark } = play, began = performance.now();
  if (play.wrong.length) return { verdict: 'fail', problems: badLines(play), lines: [] };
  const time = (k) => { const w = named[k]; if (w === undefined) return null; if (/^0+(\.0+)?s?$/.test(w)) return 0; const n = readSteps(w.replace(/^-/, '')); if (!n || (w.startsWith('-') && !mark)) throw stopped(`--${k} ${w} is no time`, 'Write steps, such as 126, or seconds, such as 2.1s.'); return w.startsWith('-') ? Math.max(0, mark.step - n) : n; };
  const at = time('at'), from = at ?? time('from') ?? mark?.from ?? 0, to = at ?? time('to') ?? Infinity, every = named.every === undefined ? null : Number(named.every);
  if (every !== null && !(Number.isInteger(every) && every > 0)) throw stopped('--every is a whole number of steps', 'For example: --every 2');
  const made = named['as-played'] ? asPlayed(mark) : await inLine(game, 'orc trace', () => build(game, { quick: true }));
  if (!made.module) return { verdict: 'fail', problems: made.problems, lines: ['The game doesn\'t build, so nothing was played.'] };
  if (named.line) {
    if (!mark?.told.some((t) => t.kind !== 'words')) throw stopped(`nothing came from a server in ${plain[0]}`, 'Play the game with others (orc serve), press F8 there, and name that mark.');
    const files = reader(game), g = newGame(made.module, play);
    Object.assign(g, { drops: true, job: () => null });
    const found = await mended(g, play, (f) => files.read(f), { from, to, hears: tell }), { lines, hints } = mendedInWords(found);
    return { verdict: 'pass', ...found, ...(hints.length && { hints }), lines: [...lines, `in ${((performance.now() - began) / 1000).toFixed(1)} s`] };
  }
  const r = await ofPlay(game, made.module, play, { from, to, who: named.who ?? null, makes: true, hears: tell }), [{ about, makes }] = r.all, steps = (makes ?? []).map((t, i) => t && { step: from + i, ...t }).filter(Boolean);
  if (!steps.length) throw stopped('this build of the game doesn\'t say how its figures are made', 'Its engine is older than orc trace: run orc upgrade in the game\'s folder.', 'orc_inspect');
  if (!about.person) throw stopped(`${about.label} is not built like a person, or its joints have other names`, 'orc trace follows hips and feet. orc pose shows any figure.');
  const stands = about.stands, worst = steps.reduce((a, b) => (b.hips < a.hips ? b : a)), lines = [];
  lines.push(`${about.label} in ${play.name.replace(/^plays\/|\.play$/g, '')}, steps ${steps[0].step} to ${steps.at(-1).step}: his hips are ${cm(stands)} cm up when he stands.`);
  lines.push(`${steps.length > 1 ? 'Lowest at step' : 'Step'} ${worst.step} (${(worst.step / STEPS).toFixed(2)} s), ${worst.clip ? `${worst.clip.clip} at ${worst.clip.second.toFixed(2)} s: ` : ''}${verdictOf(worst, stands, steps)}.`);
  const keys = at === null ? keysIn(r.keys, from, steps.at(-1).step) : null;
  if (keys) lines.push(keys);
  // who is led by his recordings: that comes first, for everything else follows from it
  const led = ledIn(r.all[0].steps, from), of = (step) => r.all[0].steps[step - from];
  if (led) lines.push(...(at === null ? ledInWords(led, { most: named.all ? Infinity : 8 }) : of(at)?.lead ? ledAt(of(at)) : []));
  // the part that took most over the whole stretch
  const names = [...new Set(steps.flatMap((t) => t.heights.map((h) => h.name)))].sort((a, b) => ranks(a) - ranks(b)), sum = (name) => steps.reduce((n, t) => n + (t.heights.find((h) => h.name === name)?.by ?? 0), 0) / steps.length, most = names.toSorted((a, b) => sum(a) - sum(b))[0];
  if (steps.length > 1 && sum(most) < -0.01) lines.push(`Over the whole stretch "${most}" takes most: ${cm(-sum(most))} cm on average, ${cm(-Math.min(...steps.map((t) => t.heights.find((h) => h.name === most)?.by ?? 0)))} at most.`);
  if (at !== null) for (const h of worst.heights) lines.push(`  ${h.name.padEnd(30)} hips ${cm(h.hips).padStart(6)} (${signed(h.by)})   left foot ${cm(h.left[1] - r.ground(at)).padStart(5)} up, right ${cm(h.right[1] - r.ground(at)).padStart(5)}${saysOf(h.says) ? `   ${saysOf(h.says)}` : ''}`);
  else {
    const shown = names.filter((n) => named.all || steps.some((t) => Math.abs(t.heights.find((h) => h.name === n)?.by ?? 0) >= 0.002)), column = (n) => COLUMNS[n] ?? n.slice(0, 12), wide = (n) => Math.max(6, column(n).length + 1), gap = every ?? Math.max(1, Math.ceil(steps.length / 20));
    // somebody who is led: the newest of his recordings, how fast it goes on, how far he is from the walker, and which feet stand
    const told = steps.filter((s) => (s.step - steps[0].step) % gap === 0 || s === worst), who = (t) => { const r = leaderOf(of(t.step)) ?? t.clip; return r ? `${r.clip} ${r.second.toFixed(2)}${r.share < 0.995 ? ` ${Math.round(r.share * 100)}%` : ''}` : '-'; }, long = Math.min(led ? 46 : 21, Math.max(21, ...told.map((t) => who(t).length)));
    const body = (t) => { const s = of(t.step), r = leaderOf(s); return r ? `${r.rate.toFixed(2).padStart(6)}${cm(apartAt(s)).padStart(8)}${feetAt(s).padStart(6)}` : ' '.repeat(20); };
    lines.push(`${'step'.padStart(6)}  ${(led ? 'led by' : 'clip').padEnd(long + 1)}${led ? `${'rate'.padStart(6)}${'walker'.padStart(8)}${'feet'.padStart(6)}` : ''}${'alone'.padStart(7)}${shown.map((n) => column(n).padStart(wide(n))).join('')}${'hips'.padStart(8)}   in cm, and what each part did${led ? '. Feet: L and R stand, l and r were let go though the recording has them down' : ''}`);
    for (const t of told) lines.push(`${String(t.step).padStart(6)}  ${who(t).slice(0, long).padEnd(long + 1)}${led ? body(t) : ''}${cm(t.clipHips).padStart(7)}${shown.map((n) => { const h = t.heights.find((x) => x.name === n); return (h ? signed(h.by) : '').padStart(wide(n)); }).join('')}${cm(t.hips).padStart(8)}${t === worst ? '  lowest' : ''}`);
  }
  const chosen = at === null ? chosenIn(steps) : (steps[0].reasons ?? []).filter((c) => c.ways.length).map((c) => ({ step: at - c.ago, what: c.what, took: c.ways[0], beat: c.ways.slice(1) })), said = saidIn(r.words, from), most_ = 8;
  if (chosen.length) lines.push(at === null ? `It chose anew ${chosen.length === 1 ? 'once' : `${chosen.length} times`}${chosen.length > most_ ? `, the first ${most_}` : ''}; the smaller sum wins:` : 'Chosen; the smaller sum wins:', ...chosen.slice(0, named.all ? Infinity : most_).map((c) => `  ${choiceLine(c)}`));
  if (said.length) lines.push('The game says:', ...said.slice(0, named.all ? Infinity : 12).map((s) => `  step ${s.step}: ${s.changes.join(', ')}`), ...(said.length > 12 && !named.all ? [`  and ${said.length - 12} steps more with changes (--all)`] : []));
  else if (at !== null && r.words[0]) lines.push(`The game says: ${Object.entries(r.words[0]).filter(([k]) => !k.startsWith('sound.')).map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 1000) / 1000 : v === '' ? '-' : v}`).join(', ')}`);
  lines.push(`in ${((performance.now() - began) / 1000).toFixed(1)} s`);
  return { verdict: 'pass', figure: about.label, standing: stands, lowest: worst.step, keys: r.keys, ...(led && { led }), chosen, said, steps: led ? steps.map((t) => ({ ...t, ...(of(t.step)?.lead && { lead: { ...of(t.step).lead, apart: apartAt(of(t.step)) } }) })) : steps, lines };
}
