// Whether the engine in a game's folder and this orc's own page say the same about how a picture is drawn. They come from one commit as a rule. When they don't, and one of them learned
// something in between, the page draws a wrong picture without a word. Both carry the text of the contract with them, so that is what is held against each other: only what it says of
// pictures, for the rest of it may be told better without anything being another.
import fs from 'node:fs';
import path from 'node:path';
import { CLI } from './browser.mjs';
import { stopped } from './say.mjs';

/** The parts of CONTRACT.md that are about pictures, by their headings. */
const ABOUT = ['Optional compute and indirect drawing', 'How the calls work', 'Every game has these', 'Pictures', 'Optional main camera attachments', 'Temporal pictures', 'Optional compressed pictures'];
/** What a contract says of them: Map of a heading to its text, without how its lines are broken. */
export function saysOf(text) {
  const out = new Map();
  let name = null;
  for (const line of text.split(/\r?\n/)) {
    const head = /^#{1,3} (.+)$/.exec(line)?.[1];
    // how a play is timed stood among the pictures once, and it changes none
    if (/^For a moving view use `orc speed/.test(line)) name = null;
    if (head) { name = ABOUT.includes(head) ? head : null; if (name) out.set(name, ''); } else if (name) out.set(name, `${out.get(name)} ${line}`.replace(/\s+/g, ' ').trim());
  }
  return out;
}
/** The headings under which a game's engine says something that this page doesn't know. What the page knows beyond that is optional, and an older game never asks for it. */
export function apart(its, ours) {
  const sentences = (text) => (text ?? '').split(/(?<=[.:|]) +/), [x, y] = [saysOf(its), saysOf(ours)];
  return [...x].filter(([head, text]) => { const known = new Set(sentences(y.get(head))); return sentences(text).some((s) => s && !known.has(s)); }).map(([head]) => head);
}

/** Stops when the engine in this game and this page don't agree. A game without a copy of the text is from long ago, or a test: then nobody knows. */
export function mustAgree(game, { env = process.env } = {}) {
  if (!game || env.ORC_OTHER_ENGINE) return;
  let its, commit = null;
  try { its = fs.readFileSync(path.join(game, 'engine/cli/CONTRACT.md'), 'utf8'); } catch { return; }
  const which = apart(its, fs.readFileSync(path.join(CLI, 'CONTRACT.md'), 'utf8'));
  if (!which.length) return;
  try { ({ commit } = JSON.parse(fs.readFileSync(path.join(game, 'engine/sums.json'), 'utf8'))); } catch { /* it names none */ }
  throw stopped(`the engine in this game and this orc draw differently, so the picture could be wrong without a word (${which.join(', ')} in the contract)`, `Use the orc that the game's engine came with${commit ? `, of commit ${commit.slice(0, 12)}` : ''}, or bring this one's engine into the game: orc upgrade. ORC_OTHER_ENGINE=1 draws all the same.`, 'engine/');
}
