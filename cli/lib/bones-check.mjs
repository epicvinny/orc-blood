// Keep each stretch, even if a worse fault of the same kind hides it in the track summary.
import fs from 'node:fs';
import path from 'node:path';
import { plainly } from './apart.mjs';
import { byScreen } from './bones-play.mjs';
import { noLink, stopped } from './say.mjs';

const kept = 'plays/bones-kept.json', report = '.orc/check/bones.json';
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const key = (f) => JSON.stringify([f.actor, f.file, f.joint, f.rule, f.side, f.unit]);
const excess = (f) => Math.max(f.least - f.much, f.much - f.most);

function valid(f) {
  return f && ['file', 'joint', 'rule', 'unit'].every((k) => typeof f[k] === 'string' && f[k].trim()) &&
    ['low', 'high'].includes(f.side) && count(f.actor) && count(f.from) && count(f.to) && f.from <= f.to &&
    Number.isFinite(f.by) && f.by >= 0 && Number.isFinite(f.over) && f.over >= 1;
}

function read(game) {
  const file = path.join(game, kept);
  noLink(game, file);
  if (!fs.existsSync(file)) return {};
  let rows;
  try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* named below */ }
  if (!rows || typeof rows !== 'object' || Array.isArray(rows) || Object.keys(rows).some((p) => !/^plays\/.+\.play$/.test(p))) {
    throw stopped(`${kept} needs a list of faults for each play`, 'Restore the file that orc check --accept-bones wrote.', kept);
  }
  // Old counts give no evidence that any particular fault was seen.
  if (Object.values(rows).every(count)) return {};
  for (const [play, list] of Object.entries(rows)) {
    if (!Array.isArray(list) || !list.every(valid)) throw stopped(`${kept} has a bad stretch for ${plainly(play)}`, 'Restore the file that orc check --accept-bones wrote.', kept);
  }
  return rows;
}

// Split at a sound step. A new fault in the gap must not be paid for by a peak on either side.
function compare(f, before, now) {
  const { actor, file, joint, rule, side, unit } = f;
  const id = key(f), saved = before.filter((a) => key(a) === id);
  let stretch, worst, score = 0;
  for (const v of f.readings ?? [f]) {
    const by = excess(v);
    if (!stretch || v.step > stretch.to + 1) {
      stretch = { actor, file, joint, rule, side, unit, from: v.step, to: v.step, by, over: v.over };
      now.push(stretch);
    }
    stretch.to = v.step;
    stretch.by = Math.max(stretch.by, by);
    stretch.over = Math.max(stretch.over, v.over);
    if (saved.some((a) => a.from <= v.step && v.step <= a.to && a.by >= by && a.over >= v.over)) continue;
    score += v.score ?? f.score;
    if (!worst || v.over > worst.over) worst = v;
  }
  if (!worst) return;
  const { readings, ...details } = f;
  return { ...details, ...worst, score, second: worst.step / 60 };
}

function line(f) {
  const by = Number(excess(f).toPrecision(4)), play = plainly(f.play);
  return `  ${play} step ${f.step} ${plainly(f.joint)} ${plainly(f.rule)} ${by} ${plainly(f.unit)} too ${f.side}  orc see ${play} --around --actor ${f.actor} --at ${f.step} --studio --bones`;
}

// A check cut short must leave the last accepted faults whole.
function write(game, name, data) {
  const file = path.join(game, name), next = `${file}.${process.pid}.new`;
  noLink(game, file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(next, 'wx');
  try {
    try { fs.writeFileSync(fd, JSON.stringify(data, null, 2) + '\n'); } finally { fs.closeSync(fd); }
    fs.renameSync(next, file);
  } finally { fs.rmSync(next, { force: true }); }
}

export function checkBones(game, plays, accept = false) {
  const before = read(game), now = {}, changed = [], faults = [], allowed = [], unchecked = [];
  let checked = 0;
  for (const [name, result] of plays) {
    now[name] = [];
    for (const f of result.faults) {
      const fresh = compare(f, before[name] ?? [], now[name]);
      if (fresh) changed.push(fresh);
    }
    checked += result.checked;
    faults.push(...result.faults);
    allowed.push(...result.allowed);
    unchecked.push(...result.unchecked.map((s) => `${name} ${s}`));
  }
  faults.sort(byScreen);
  changed.sort(byScreen);
  const summary = `${checked} poses, ${changed.length} new or worse, ${allowed.length} exceptions, ${unchecked.length} unchecked. Full list in ${report}.`;
  const top = changed.slice(0, 10);
  write(game, report, { before, now, faults, changed, allowed, unchecked });
  if (accept) write(game, kept, now);
  const problems = !accept && changed.length ? [{ where: kept, what: `${changed.length} new or worse movement faults`, fix: `See ${report}. Repair the movement or review the pictures before running orc check --accept-bones.` }] : [];
  return { problems, summary: summary + (accept ? ` Faults kept in ${kept}.` : ''), lines: top.map(line),
    bones: { checked, count: faults.length, changed: changed.length, unchecked: unchecked.length, report, top, accepted: accept } };
}
