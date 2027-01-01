// Keep the long list out of the check. Each play has its own allowance, even when another got better.
import fs from 'node:fs';
import path from 'node:path';
import { noLink, stopped } from './say.mjs';
import { line } from './bones-play.mjs';

const kept = 'plays/bones-kept.json', report = '.orc/check/bones.json';

function counts(game) {
  const file = path.join(game, kept);
  noLink(game, file);
  if (!fs.existsSync(file)) return {};
  let rows;
  try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* named below */ }
  if (!rows || typeof rows !== 'object' || Array.isArray(rows) ||
    Object.entries(rows).some(([name, count]) => !/^plays\/.+\.play$/.test(name) || !Number.isSafeInteger(count) || count < 0)) {
    throw stopped(`${kept} needs a whole count for each play`, 'Restore the file that orc check --accept-bones wrote.', kept);
  }
  return rows;
}

// A check cut short must leave the last accepted counts whole.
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
  const before = counts(game), now = {}, worse = [], faults = [], allowed = [], unchecked = [];
  let checked = 0;
  for (const [name, result] of plays) {
    const count = result.faults.length, limit = before[name] ?? 0;
    now[name] = count;
    if (count > limit) worse.push(`${name} ${limit} to ${count}`);
    checked += result.checked;
    faults.push(...result.faults);
    allowed.push(...result.allowed);
    unchecked.push(...result.unchecked.map((s) => `${name} ${s}`));
  }
  faults.sort((a, b) => b.over - a.over || a.step - b.step);
  const summary = `${checked} poses, ${faults.length} faults, ${allowed.length} exceptions, ${unchecked.length} unchecked. Full list in ${report}.`;
  const top = faults.slice(0, 10);
  write(game, report, { before, now, faults, allowed, unchecked });
  if (accept) write(game, kept, now);
  const problems = !accept && worse.length ? [{ where: kept, what: `More movement faults in ${worse.join(', ')}`, fix: `See ${report}. Repair the movement or review the new counts before running orc check --accept-bones.` }] : [];
  return { problems, summary: summary + (accept ? ` Counts kept in ${kept}.` : ''), lines: top.map((f) => `  ${f.play} ${line(f)}`),
    bones: { checked, count: faults.length, unchecked: unchecked.length, report, top, accepted: accept } };
}
