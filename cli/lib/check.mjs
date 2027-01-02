// orc check: is anything wrong that a program can find? Types, rules, files, shaders, and the plays that passed once.
// It ends with what it did not look at, because "ok" without that would be a lie.
import fs from 'node:fs';
import path from 'node:path';
import { STEPS, keyHints } from '../web/game.js';
import { LEVELS } from '../web/play.js';
import { onCard } from './browser.mjs';
import { asideState, setAside, unjudged } from './aside.mjs';
import { checkpointShotName, indexBaselines, parseThreshold, readValidatedPng, samePath, writeSafeOutput } from './compare.mjs';
import { uncredited } from './credits.mjs';
import { inLine } from './line.mjs';
import { engineFor } from './new.mjs';
import { badLines, kept, loadPlay } from './play.mjs';
import { assetsOf, bringPackages, build, filesIn, findGame, fromBlood, isGameError, madeFrom, onPage, short, sum } from './project.mjs';
import { passed, sums, went } from './known.mjs';
import { keyNameHints, strangers } from './names.mjs';
import { fits as roomFor } from './room.mjs';
import { runAbout, runPlays } from './run.mjs';
import { exceptions, findings, judgeModule } from './bones-play.mjs';
import { checkBones } from './bones-check.mjs';
import { cardsOf, settingsOf } from './cards.mjs';
import { noLink, options, stopped, tell } from './say.mjs';
import { emptiness } from './see.mjs';
import { heardOf } from './sound.mjs';
import { Stage } from './stage.mjs';
import { BLOOD, runBlood, systemClang } from './tools.mjs';
import { VERSION, changesSince, engine as thisEngine, named as versionOf, newer, stands } from './version.mjs';
import { weighModels, weightHints } from './weight.mjs';

export const help = `orc check [--quick | --tests] [--anew] [--accept-bones] [--save-shots] [--compare-shots DIR [--threshold N]] [--json]
  Looks at everything a program can judge, and says for each mistake what it is, where it is and what to do:
  types, the rules of a game's folder, files, shaders, sounds, the game's own unit tests, and every play that passed once.
  In a game with figures also a LOOK for a clip or joint that none of them has, where its name stands plainly in a call.
  Every kept play is checked for the final movement of its actors, as in orc bones --play NAME. Give deliberate exceptions in plays/bones.json.
  Kept plays may include \`see [LABEL]\` or \`see at TIME [LABEL]\` lines to render and check those replay moments in WebGPU.
  --quick             only types, rules and those names, in a second or two. The rest is then named as not checked.
  --tests             only types, rules, those names and the game's own unit tests: for tuning numbers. The rest is named, too.
  --anew              do everything, also what passed before with the very same files. Without it those steps say "as before".
  --accept-bones      after reviewing .orc/check/bones.json, keep the faults of this full check in plays/bones-kept.json.
                      A new fault, a longer stretch or a larger excess fails the movement check.
  --save-shots        keep PNG screenshots of checked replay checkpoints in .orc/check/.
  --compare-shots DIR compare checked replay checkpoints against baseline PNGs in DIR (cannot be .orc/check/); fails on missing, mismatched, or over-threshold baselines.
  --threshold N       with --compare-shots: allowed changed-pixel fraction from 0 to 1 (default 0).`;

/** Safe reproduction guidance for a scene name (never passes arbitrary names through file-path `quoted()`). */
export function sceneRepro(name) {
  if (!name.startsWith('@') && /^[A-Za-z0-9._/:@+=-]+$/.test(name)) {
    return `Reproduce with: orc see ${name.startsWith('-') ? `--scene=${name}` : `--scene ${name}`}`;
  }
  if (/^[A-Za-z0-9 .,_/:@+=-]+$/.test(name)) {
    return `Reproduce with: orc see ${name.startsWith('-') ? `--scene="${name}"` : `--scene "${name}"`}`;
  }
  return `Reproduce by passing scene ${JSON.stringify(name)} to orc see --scene`;
}

/** What in engine/ isn't as it came, by its record. An open patch counts only with exactly its own sum, and with `folders`
 *  what lies beside them is the game's own. */
export function faults(game, { files = {}, folders = null, patches = [] }) {
  const here = new Set(filesIn(path.join(game, 'engine')).filter((f) => !folders || Object.hasOwn(files, f) || folders.some((d) => f.startsWith(`${d}/`)) || patches.some((p) => p.file === f)));
  const again = 'Bring it back from Git. What your game needs differently belongs into game/.', out = [], ends = [], want = new Map([...Object.entries(files), ...patches.map((p) => [p.file, p.sha256])]);
  for (const [f, s] of want) {
    const there = here.delete(f);
    if (s === null) { if (there) out.push({ where: `engine/${f}`, what: 'an open patch took this file away, and it is there', fix: 'Take it away again, or take the patch out of engine/sums.json.' }); } else if (!there) out.push({ where: `engine/${f}`, what: 'this file of the engine is gone', fix: again });
    else if (sum(fs.readFileSync(path.join(game, 'engine', f))) !== s) if (sum(fs.readFileSync(path.join(game, 'engine', f), 'latin1').replaceAll('\r\n', '\n'), 'latin1') === s) ends.push(f); else out.push({ where: `engine/${f}`, what: 'the engine\'s copy was changed by hand', fix: again });
  }
  if (ends.length) out.push({ where: ends.length === 1 ? `engine/${ends[0]}` : 'engine', what: `Git changed the ends of the lines in ${ends.length === 1 ? 'this file' : `${ends.length} files`} of the engine, as it does on Windows`, fix: 'Write the line "/engine/** -text" into .gitattributes in the game\'s folder. Then move the folder engine to .orc/engine-before and bring it back: git checkout -- engine. If something in it was changed or is your own, it lies in .orc/engine-before: copy only that back.' });
  here.delete('sums.json');
  for (const f of here) out.push({ where: `engine/${f}`, what: 'this file is not the engine\'s', fix: 'Move it into game/.' });
  return out;
}
/** How the engine in a game stands to this orc: { how, changed, added, gone, engine }. `how` is 'same', 'older', 'newer' or
 *  'unknown'; the lists name the files that this orc would bring, bring anew or take away; `engine` is what it would bring. */
export function fits(game, had) {
  const engine = engineFor(game), now = new Map([...engine.files].map(([f, bytes]) => [f, sum(bytes)]).sort(([a], [b]) => (a < b ? -1 : 1))), was = had.files ?? {};
  const changed = [...now].filter(([f, s]) => Object.hasOwn(was, f) && was[f] !== s).map(([f]) => f), added = [...now.keys()].filter((f) => !Object.hasOwn(was, f)), gone = Object.keys(was).filter((f) => !now.has(f));
  const how = stands(had);      // a newer one with the same files still has newer rules, and may ask for another Blood
  return { how: how !== 'newer' && !(changed.length + added.length + gone.length) ? 'same' : how, changed, added, gone, engine };
}
/** The version of the game's engine in words, and a LOOK when it and this orc may not go together. */
function versions(game, had, byHand) {
  const its = `ORC BLOOD ${versionOf(had)}${byHand ? ', changed by hand since' : ''}`, mine = `this orc is ${versionOf(thisEngine())}`, SEE = 'Run: orc upgrade. It only shows what would change, and what the game has to change.';
  if (had.folders || had.patches?.length) return { how: 'unknown', what: `${its}${had.patches?.length ? `, with ${had.patches.length} open ${had.patches.length === 1 ? 'patch' : 'patches'}` : ''}. The game's own script brings it, not orc upgrade` };
  let fit;
  try { fit = fits(game, had); } catch (e) { if (e.name !== 'Stopped') throw e; return { how: 'unknown', what: its, hint: { where: 'engine', what: `${its}; ${mine}, and it doesn't go with this game any more: ${e.message}`, fix: SEE } }; }
  const { how } = fit, many = fit.changed.length + fit.added.length + fit.gone.length, breaks = changesSince(had.version).filter((c) => c.breaks);
  if (how === 'same') return { how, what: byHand ? its : `${its}, the same files as in this orc` };
  if (how === 'newer') return { how, what: its, hint: { where: 'engine', what: `the game has ${its}, and ${mine}, which is older`, fix: newer() } };
  if (how === 'unknown') return { how, what: its, hint: { where: 'engine', what: `the game has ${its}, and ${mine}: ${many} files differ, and nobody can say which is newer`, fix: newer() } };
  const what = `${its}. ${mine[0].toUpperCase()}${mine.slice(1)} and would change ${many} of its files: orc upgrade shows them`;
  return { how, what, ...(breaks.length && { hint: { where: 'engine', what: `${mine}, newer than the game's engine, and what it brings breaks something in games`, fix: SEE } }) };
}

/** The rules that need no compiler. */
export function rules(game, quick = false) {
  const problems = [], notes = [], read = (f) => { try { return fs.readFileSync(path.join(game, f), 'utf8'); } catch { return null; } };
  const wrong = (where, what, fix) => problems.push({ where, what, fix });
  const pin = /toolchain:\s*"([^"]*)"/.exec((read('workspace.blood') ?? '').replace(/\/\/.*$/gm, ''))?.[1];
  let sums = null, fit = null;
  try { sums = JSON.parse(read('engine/sums.json') ?? 'null'); } catch { wrong('engine/sums.json', 'it can\'t be read', 'Bring it back from Git, or copy engine/ from a game that `orc new` just made.'); }
  const hand = sums ? faults(game, sums) : [];
  if (sums) fit = versions(game, sums, hand.length > 0);
  if (pin && pin !== BLOOD && fit && fit.how !== 'unknown') wrong('workspace.blood', `it asks for Blood ${pin}, and this orc works with ${BLOOD}`, fit.how === 'newer' ? newer() : 'Both change together with the engine: orc upgrade shows how.');
  else if (pin !== BLOOD) wrong('workspace.blood', pin ? `it asks for Blood ${pin}, and this engine is made for ${BLOOD}` : 'it does not say which Blood', `Write: toolchain: "${BLOOD}"`);
  const manifest = (read('game/package.blood') ?? '').replace(/\/\/.*$/gm, '');
  if (!/caps:\s*\[\s*\]/.test(manifest)) wrong('game/package.blood', 'the game may reach for files, a clock or the network, and in the browser there is nobody to answer', 'Write: caps: []');
  if (!/name:\s*"game"/.test(manifest)) wrong('game/package.blood', 'the package has another name', 'Write: name: "game". orc builds the package of that name.');

  if (fs.lstatSync(path.join(game, 'assets/engine'), { throwIfNoEntry: false })) wrong('assets/engine', 'names that begin with engine/ are the engine\'s own, so nobody would ever get what lies there', 'Give the folder another name, here and in the game.');

  if (sums) problems.push(...hand);
  else if (!problems.some((p) => p.where === 'engine/sums.json') && fs.existsSync(path.join(game, 'engine'))) notes.push('whether engine/ was changed by hand: it has no sums.json');
  if (quick && unjudged(game)) notes.push('what the last upgrade was to check: it was ended before that was done. A whole orc check does the same. The engine from before comes back with: orc upgrade --back');
  return { problems, notes, fit };
}

/** Reads the plays: those that passed once and are still there, and what is wrong with any of them. */
function plays(game) {
  const list = kept(game), problems = [], notes = [], good = [];
  const all = filesIn(path.join(game, 'plays')).filter((f) => f.endsWith('.play')).map((f) => `plays/${f}`);
  for (const name of Object.keys(list)) if (!all.includes(name)) problems.push({ where: name, what: 'this play passed once, and now the file is gone', fix: `Bring it back. If the game is meant to be different now: orc play --forget ${name}` });
  for (const name of all) {
    const p = loadPlay(game, path.join(game, name));
    if (p.wrong.length) problems.push(...badLines(p));
    else if (!(name in list)) notes.push(`${name}: it never passed yet. Run: orc play ${name}`);
    else { good.push(p); if (sum(p.text) !== list[name]) notes.push(`whether ${name} still asks for the same: it was changed since it passed`); }
  }
  if (!good.some((p) => p.orders.some((o) => o.name === 'state' && o.op === '=' && o.value === 'won'))) notes.push('whether the game can be won: no kept play expects state = won');
  if (!good.some((p) => p.orders.some((o) => o.name === 'state' && o.op === '=' && o.value === 'lost'))) notes.push('whether the game can be lost: no kept play expects state = lost');
  return { good, problems, notes };
}

// The page has settled all file requests by now. An otherwise full picture
// can still have lost a whole planting during an earlier draw.
function checkDraw(found, seen) {
  if (seen?.problem && !found.some((p) => p.what.includes(seen.problem))) {
    found.push({ kind: 'game', what: `the game says: ${seen.problem}`, fix: 'That sentence comes from the game (orc_problem). Mend what it names.' });
  }
  const plants = seen?.drawn?.planted;
  if (plants?.total && (plants.ready !== plants.total || !seen.drawn.indirect)) {
    const what = plants.ready !== plants.total ? `only ${plants.ready} of ${plants.total} planted copies are ready` : 'the picture has planted copies but no indirect draws';
    if (!found.some((p) => p.what === what)) found.push({ kind: 'game', what, fix: 'Check the files and shapes used in planted and draw their groups in the main view.' });
  }
}

/** From so many scenes on a second browser helps. To begin it takes as long as some of them. */
const TWO = 8;
/** One scene, begun, run for a second and drawn: { problems, hints }. `first`: how the beginning looks without a scene, { bare, numbers }. */
async function sceneOn(stage, name, first) {
  const tag = `scene "${name}"`, repro = sceneRepro(name);
  let ok = !!await stage.reset({ seed: '1', level: 1, scene: name });
  if (ok) ok = !!await stage.do('go', 0);
  if (ok) ok = !!await stage.do('go', STEPS);
  const seen = ok ? await stage.do('draw') : null, found = await stage.problems();
  checkDraw(found, seen);
  let bare = null;
  if (seen && !found.length) {
    bare = await stage.bare();
    const e = emptiness(seen, await stage.colours(bare));
    if (e) found.push(e);
  }
  if (found.length) return { problems: found.map((f) => ({ where: f.where ? `${tag}, ${f.where}` : tag, what: f.what, fix: `${f.fix.replace(/\.$/, '')}. ${repro}` })), hints: [] };
  const same = seen && bare && first.bare && JSON.stringify(seen.numbers) === first.numbers && (first.bare.equals(bare) || (await stage.differ(first.bare, bare)) === 0);
  return { problems: [], hints: same ? [{
    where: tag,
    what: `the scene ${name} is the same as the beginning: look for its name in \`scene\``,
    fix: `Check that ${JSON.stringify(name)} is matched in fn scene(mut g, name), or leave it if the scene is meant to match the start.`,
  }] : [] };
}

/** Two pictures, at the beginning and after a second, plus every named scene and any opt-in replay `see` checkpoints. Many scenes are shared out between two browsers. */
async function pictures(game, bytes, { checkpoints = null, scenes = [], saveShots = false, compareShots = null, threshold = 0, openStage = Stage.open, browsers = 2 } = {}) {
  const beside = scenes.length >= TWO && browsers > 1 ? openStage(game, bytes, { width: 640, height: 360 }) : null;
  beside?.catch(() => {});
  const stage = await openStage(game, bytes, { width: 640, height: 360 });
  try {
    const opened = stage.stands, empty = [], reported = [], askedFiles = new Set();
    let drawn = null, spare = [], baseBare = null, baseNumbers = null;
    for (const n of [0, STEPS]) {
      if (!stage.stands || !await stage.do('go', n)) break;      // also 0 steps: files come before the first picture
      const seen = await stage.do('draw');
      if (!seen) break;
      drawn = seen.drawn;
      checkDraw(reported, seen);
      if (!n) spare = seen.spare ?? [];
      for (const f of seen.files ?? []) askedFiles.add(f);
      const bare = await stage.bare();
      if (n === STEPS) { baseBare = bare; baseNumbers = JSON.stringify(seen.numbers); }
      const e = emptiness(seen, await stage.colours(bare));
      if (e) empty.push({ where: n ? 'the picture after 1s' : 'the first picture', ...e });
    }
    const baseProblems = await stage.problems();
    baseProblems.push(...reported);
    // A broken shader leaves an empty picture too: then the shader is what to mend.
    const problems = baseProblems.length ? baseProblems : empty;
    const seenScenes = scenes.map(() => null), rest = [...scenes.keys()], first = { bare: baseBare, numbers: baseNumbers };
    if (opened) {
      const lane = async (on) => { for (let k; (k = rest.shift()) !== undefined;) seenScenes[k] = await sceneOn(on, scenes[k], first); };
      await Promise.all([lane(stage), beside?.then((other) => (other.stands ? lane(other) : null)).catch(() => {})]);
      // what the other browser left undone, should it have gone
      for (const [k, name] of scenes.entries()) seenScenes[k] ??= await sceneOn(stage, name, first);
    }
    const sceneProblems = seenScenes.flatMap((r) => r?.problems ?? []), sceneHints = seenScenes.flatMap((r) => r?.hints ?? []), sceneCount = opened ? scenes.length : 0;
    const checkpointProblems = [], checkpointHints = [], shots = [], comparisons = [], reservedOutputs = new Map();
    const baselineFiles = compareShots
      ? fs.readdirSync(compareShots, { withFileTypes: true }).filter((e) => e.isFile() || e.isSymbolicLink()).map((e) => path.join(compareShots, e.name))
      : [];
    const baselineIndex = compareShots ? indexBaselines(baselineFiles) : null;
    if (baselineIndex?.dangling.length) {
      for (const d of baselineIndex.dangling) {
        checkpointProblems.push({
          where: short(game, d.path),
          what: `${short(game, d.path)} is a dangling symbolic link`,
          fix: 'Remove or repair the broken symbolic link in the baselines folder.',
        });
      }
    }
    let cpCount = 0, cpPlays = 0;
    const plans = opened && checkpoints ? await checkpoints.catch(() => []) : [];
    for (const { play, sees, steps: playedSteps } of plans) {
      if (!sees?.length) continue;
      const byStep = new Map();
      for (const s of sees) {
        if (s.at && s.step > playedSteps) {
          checkpointHints.push({ where: `${play.name}:${s.line}`, what: `see at step ${s.step} is past the end of the play (${playedSteps} steps)`, fix: 'Move the checkpoint earlier, or let the play run longer.' });
          continue;
        }
        if (!byStep.has(s.step)) byStep.set(s.step, s);
      }
      const points = [...byStep.values()].sort((a, b) => a.step - b.step);
      if (!points.length) continue;
      cpPlays += 1;
      const levelName = Object.keys(LEVELS)[play.level];
      if (!await stage.reset(onPage(play))) {
        const found = await stage.problems();
        const tag = `${play.name} (level ${levelName})`;
        const list = found.length ? found : [{ what: 'the page could not start this play from the beginning', fix: `Reproduce with: orc see ${play.name} --at ${points[0].step} --level ${levelName}` }];
        for (const f of list) checkpointProblems.push({ where: f.where ? `${tag}, ${f.where}` : tag, what: f.what, fix: f.fix });
        continue;
      }
      let step = 0;
      for (const cp of points) {
        cpCount += 1;
        const repro = `orc see ${play.name} --at ${cp.step} --level ${levelName}`;
        const tag = `${play.name} (step ${cp.step}${cp.label ? ` ${cp.label}` : ''}, level ${levelName})`;
        let ok = true;
        if (step === 0) ok = !!await stage.do('go', 0);
        while (ok && step < cp.step) {
          const r = await stage.do('go', Math.min(300, cp.step - step));
          if (!r) { ok = false; break; }
          step += r.gone;
          if (r.over) break;
        }
        if (ok && step < cp.step) {
          checkpointProblems.push({ where: tag, what: `the play ended at step ${step} in the browser before reaching checkpoint step ${cp.step}`, fix: `Browser and Node replay diverged. Reproduce with: ${repro}` });
          break;
        }
        const seen = ok ? await stage.do('draw') : null;
        const found = await stage.problems();
        checkDraw(found, seen);
        if (seen && !found.length) {
          const e = emptiness(seen, await stage.colours(await stage.bare()));
          if (e) found.push(e);
        }
        const compareFound = [];
        if ((saveShots || compareShots) && seen) {
          const shotName = checkpointShotName(play.name, cp.step, cp.label);
          const diffName = `diff-${shotName}`;
          const dir = path.join(game, '.orc/check');
          noLink(game, dir);
          const shotPath = path.join(dir, shotName);
          const diffPath = path.join(dir, diffName);
          const wantNames = [...(saveShots ? [shotName] : []), ...(compareShots ? [diffName] : [])];
          let blocked = false;
          for (const outName of wantNames) {
            if (reservedOutputs.has(outName)) {
              compareFound.push({ what: `checkpoint output filename "${outName}" collides with ${reservedOutputs.get(outName)}`, fix: 'Give each play or see checkpoint label a distinct filename.' });
              blocked = true;
            }
          }
          if (!blocked) {
            for (const outName of wantNames) reservedOutputs.set(outName, tag);
            const shotPng = await stage.picture();
            if (saveShots) {
              const wr = writeSafeOutput(shotPath, shotPng, baselineIndex, short(game, shotPath));
              if (wr.error) compareFound.push({ what: wr.error, fix: 'Remove the conflicting link in .orc/check/ or keep baselines outside .orc/check/.' });
              else shots.push(short(game, shotPath));
            }
            if (compareShots) {
              const basePath = path.join(compareShots, shotName), baseName = short(game, basePath);
              const base = readValidatedPng(basePath, baseName);
              if (base.error) {
                comparisons.push({ play: play.name, step: cp.step, ...(cp.label && { label: cp.label }), file: shotName, baseline: baseName, threshold, passed: false, error: base.error });
                compareFound.push({ what: base.error, fix: base.missing ? `Save baseline shots with orc check --save-shots and copy them into ${short(game, compareShots)}.` : 'Provide a valid PNG baseline of at most 8192 per side.' });
              } else {
                const cmp = await stage.compare(shotPng, base.bytes, { writeDiff: true });
                if (cmp.error) {
                  comparisons.push({ play: play.name, step: cp.step, ...(cp.label && { label: cp.label }), file: shotName, baseline: baseName, threshold, passed: false, error: cmp.error });
                  compareFound.push({ what: cmp.error, fix: 'Ensure the baseline is a valid, undamaged PNG file.' });
                } else if (cmp.sizeMismatch) {
                  const { rendered: r, baseline: b } = cmp.sizeMismatch;
                  comparisons.push({ play: play.name, step: cp.step, ...(cp.label && { label: cp.label }), file: shotName, baseline: baseName, threshold, passed: false, sizeMismatch: cmp.sizeMismatch });
                  compareFound.push({ what: `checkpoint screenshot (${r[0]} x ${r[1]}) does not match baseline dimensions (${b[0]} x ${b[1]})`, fix: 'Regenerate the baseline checkpoint screenshot at 640x360.' });
                } else {
                  const passed = cmp.diffFraction <= threshold;
                  let diffFile = null;
                  if ((!passed || saveShots) && cmp.diffPng) {
                    const wr = writeSafeOutput(diffPath, cmp.diffPng, baselineIndex, short(game, diffPath));
                    if (wr.error) compareFound.push({ what: wr.error, fix: 'Remove the conflicting link in .orc/check/ or keep baselines outside .orc/check/.' });
                    else diffFile = short(game, diffPath);
                  }
                  comparisons.push({ play: play.name, step: cp.step, ...(cp.label && { label: cp.label }), file: shotName, baseline: baseName, diffFraction: cmp.diffFraction, changedPixels: cmp.changedPixels, totalPixels: cmp.totalPixels, maxChannelDelta: cmp.maxChannelDelta, threshold, passed, ...(diffFile && { diffFile }) });
                  if (!passed) {
                    const pct = (cmp.diffFraction * 100).toFixed(2), limPct = (threshold * 100).toFixed(2);
                    compareFound.push({ what: `checkpoint differs from ${baseName} by ${pct}% (${cmp.changedPixels}/${cmp.totalPixels} pixels, max delta ${cmp.maxChannelDelta}/255), above threshold ${limPct}%`, fix: diffFile ? `Inspect ${diffFile} or update the baseline if intended.` : 'Update the baseline if the visual change is intended.' });
                  }
                }
              }
            }
          }
        }
        for (const f of compareFound) {
          checkpointProblems.push({
            where: f.where ? `${tag}, ${f.where}` : tag,
            what: f.what,
            fix: `${f.fix.replace(/\.$/, '')}. Reproduce with: ${repro}`,
          });
        }
        if (found.length) {
          for (const f of found) {
            checkpointProblems.push({
              where: f.where ? `${tag}, ${f.where}` : tag,
              what: f.what,
              fix: `${f.fix.replace(/\.$/, '')}. Reproduce with: ${repro}`,
            });
          }
          break;
        }
      }
    }
    return { problems, sceneProblems, sceneHints, scenes: sceneCount, checkpointProblems, checkpointHints, checkpoints: cpCount, checkpointPlays: cpPlays, shots, comparisons, drawn, spare, files: [...askedFiles] };
  } finally { await stage.close(); await (await beside?.catch(() => null))?.close(); }
}

/** Blood writes 1.5 as 1.50000000e+00, and nobody finds 999 in 9.99000000e+02: the same numbers as one writes them. */
export const plainNumbers = (text) => text.replace(/(?<![\w.])-?\d\.\d+e[+-]\d+(?!\w)/g, (n) => String(Number(n)));

/** Blood ends a case after so many seconds by the clock. On a full computer that says nothing about the game: such cases go again, by themselves, and so often. */
const LATE = /\btimed out after (\d+) ms/, AGAIN = 2;
/** What is wrong in the answer of one run. `late`: that case only had no answer in time. */
function failedIn(answer) {
  let choices = [];
  try { choices = JSON.parse(answer).choices ?? []; } catch { /* then it did not come to testing */ }
  return choices.filter((c) => c.refusal || !['Complete', undefined].includes(c.observation?.stop)).map((c) => {
    const said = (c.refusal || c.observation.detail || c.observation.stop).split('\nbacktrace:')[0].trim(), at = /\b([\w./-]+\.blood):(\d+)/.exec(said), name = c.name.replace(/^game\./, ''), late = LATE.exec(said);
    if (late) return { late: true, where: `the unit test "${name}"`, what: `it had no answer within ${Number(late[1]) / 1000} seconds, ${AGAIN + 1} times`, fix: 'That may only mean that other programs need this computer. Run it again when they are done: what passed is known by then. If the test takes that long by itself, write @timeout(ms: 120000) before it.' };
    return { ...(at && { where: `${at[1]}:${at[2]}` }), what: `the unit test "${name}" failed: ${plainNumbers(said.replace(/^blood (trap|failure): /, '').replace(/ in game:\S+/, '').replaceAll('\n', ', '))}`, fix: 'Either the game is wrong or the test expects the wrong thing.' };
  });
}
/** Runs the game's unit tests and gives what is wrong. */
export async function unitTests(game, run = (args) => runBlood(args, { cwd: game })) {
  let r = await run(['--json', 'test', 'game']), failed = [];
  for (let turn = 0; r.code !== 0; turn++) {
    const now = failedIn(r.out);
    if (!now.length) return failed.length ? failed : fromBlood(game, r);
    failed = now;
    if (turn === AGAIN || !failed.some((p) => p.late)) return failed;
    r = await run(['--json', 'test', 'game', '--failed']);
  }
  return [];
}

/** Everything orc check does, for whoever is in line for the game: { answer, made }. What passed before with the very same files is taken from there (known.mjs), unless it is to be
 *  done `again`; `anew` also builds anew. */
export async function judge(game, quick, onlyTests = false, { anew = false, again = anew, acceptBones = false, saveShots = false, compareShots = null, threshold = 0, openStage = Stage.open } = {}) {
  const { problems, notes, fit } = rules(game, quick || onlyTests), p = plays(game), checks = [], lines = [];
  const talk = { ...cardsOf(game), settings: settingsOf(game) };
  problems.push(...p.problems, ...talk.problems, ...talk.settings.problems);
  const add = (name, found, what, known = false) => { checks.push({ name, ok: !found.length, what, ...(known && { known }) }); lines.push(`${!found.length ? 'ok     ' : found.every((p) => p.late) ? 'nothing' : 'WRONG  '}  ${name}: ${what}${known ? ' (as before)' : ''}`); };
  // What a step depends on has to be the same before and after it: nobody knows what it read of a file that changed meanwhile.
  const from = madeFrom(game), same = () => { const now = from && madeFrom(game); return !!now && now.files === from.files && now.times === from.times; };
  const before = (kind, parts, still) => (again || !from ? null : passed(kind, parts, still)), after = (kind, parts, good, what) => { if (from && (!good || same())) went(kind, parts, good, what); };
  add('rules', [...problems], 'the folder, the engine\'s copy, the plays can be read');
  if (fit) add('engine', [], fit.what);
  const names = strangers(game), { hints } = names, odd = hints.length;
  if (fit?.hint) hints.unshift(fit.hint);
  if (names.names && !odd) add('names', [], `${names.names} ${names.names === 1 ? 'name' : 'names'} of clips, joints and shapes, written plainly in the game's calls, ${names.names === 1 ? 'is' : 'are'} in its figures' files`);
  let made = null;
  const asked = new Set();      // the files that a play or the first pictures wanted
  const began = performance.now(), seconds = {}, took = async (name, work) => { const t = performance.now(); try { return await work; } finally { seconds[name] = Math.round((performance.now() - t) / 100) / 10; } };
  const answer = (unchecked, more = {}) => ({ made, asked, answer: { verdict: problems.some((p) => !p.late) ? 'fail' : problems.length ? 'void' : 'pass', checks, problems, ...(hints.length && { hints }), unchecked: [...unchecked, ...notes, ...p.notes], ...more, seconds: { all: Math.round((performance.now() - began) / 100) / 10, ...seconds }, lines } });
  const never = ['how it looks and whether it is fun: look with orc see, and let somebody play', 'speed: everything here is drawn in software', 'other browsers than Chromium'];
  const rest = (why) => [`files, shaders, sounds, unit tests and ${p.good.length} kept plays: ${why}`, ...never];

  const typed = before('types', [from?.files]);
  if (!typed) await bringPackages(game);
  const types = typed ? [] : fromBlood(game, await took('types', runBlood(['--json', '--all-errors', 'check'], { cwd: game })));
  if (!typed) after('types', [from?.files], !types.length);
  problems.push(...types);
  add('types', types, 'Blood\'s own check', !!typed);
  if (quick) return answer(rest('left out by --quick'));
  if (types.length) return answer(rest('the game doesn\'t build yet'));
  // The unit tests run without the browser's module.
  const clang = systemClang() >= 16, tests = filesIn(path.join(game, 'game')).filter((f) => f.endsWith('.blood') && /^\s*test\s+"/m.test(fs.readFileSync(path.join(game, 'game', f), 'utf8')));
  const unitParts = [from?.files, systemClang()], unitKnown = !!before('unit tests', unitParts);
  const testIt = async () => { if (unitKnown) return []; const unit = await took('unit tests', unitTests(game)); after('unit tests', unitParts, !unit.length); return unit; };
  const tested = (unit) => { problems.push(...unit); add('unit tests', unit, tests.map((f) => `game/${f}`).join(', '), unitKnown); };
  if (onlyTests) {
    if (!tests.length) throw stopped('the game has no unit tests', 'Write one: test "NAME" { ... } in a file in game/. A unit test needs no picture and no browser.');
    if (!clang) throw stopped('the game\'s unit tests need clang 16 or newer, and this computer has none', 'Install clang. Everything else works without it: orc check');
    tested(await testIt());
    return answer([`files, shaders, sounds and ${p.good.length} kept plays: left out by --tests`, ...never]);
  }
  made = await took('build', build(game, { anew }));
  problems.push(...made.problems);
  add('build', made.problems, 'the browser\'s module and what it exports', !!made.known);
  if (!made.module) return answer(rest('the game doesn\'t build yet'));
  const { about, problem } = await runAbout(made.module);
  if (problem) {
    problems.push(problem);
    add('about', [problem], 'its name, mouse and actions');
    return answer(rest('the game doesn\'t start with this about'));
  }
  hints.push(...keyNameHints(about), ...keyHints(about));

  let heard;
  try { heard = await took('sounds', heardOf(game, made.module)); } catch (e) {
    if (!isGameError(e)) throw e;
    // Nothing that runs the game gets past this: said once is enough.
    problems.push({ where: 'the sounds', what: e.message, fix: e.fix });
    add('sounds', problems.slice(-1), 'their names');
    return answer(rest('the game doesn\'t start with such sounds'));
  }
  problems.push(...heard.problems);
  if (heard.list.length) add('sounds', heard.problems, 'each made or read once and measured: not empty, not clipped, no tick at an end');
  notes.push(...heard.unchecked, ...uncredited(game).map((u) => `whose a file is: in ${u.where} ${u.what}, and orc publish asks for it. ${u.fix}`));
  hints.push(...heard.hints.map((h) => ({ ...h, where: h.where.startsWith('assets/') || h.where === 'the sounds' ? h.where : `the sound ${h.where}` })));

  // These three don't touch each other's files, so they go side by side.
  const accepted = exceptions(game);
  const inspect = WebAssembly.Module.exports(made.module).some((e) => e.name === 'orc_inspect');
  // A host written without the kit can run the contract with no actors or inspection at all.
  if (p.good.length && !inspect) {
    if (fs.existsSync(path.join(game, 'engine/figure/package.blood'))) {
      const lack = { where: 'orc_inspect', what: 'the game cannot show its final poses', fix: 'Run orc upgrade and check the export in game/web.blood.' };
      problems.push(lack);
      add('bones', [lack], lack.what);
    } else notes.push('actor poses in a game without orc_inspect');
  }
  const bones = p.good.length && inspect ? await judgeModule() : null;
  const assets = sums(assetsOf(game)), module = sum(made.bytes), playParts = (play) => [module, play.name, play.text, bones?.sum ?? null], played = p.good.map((play) => before('play', playParts(play), (r) => assets.same(r.read)));
  // three threads of plays and two browsers, if that much fits into the memory
  const room = roomFor(game, 5), browsers = room === 5 ? 2 : 1;
  const ranPromise = took('plays', runPlays(game, made.module, p.good.filter((_, i) => !played[i]), { order: true, apart: true, bones: bones?.module, wide: Math.max(1, Math.min(3, room - browsers)) })).then((all) => p.good.map((play, i) => {
    if (played[i]) return { ...played[i], known: true };
    const { watched, inputs, memory, ...r } = all.shift();
    after('play', playParts(play), r.verdict === 'pass' && !r.problems.length, { ...r, read: assets.all(r.files ?? []) });
    return r;
  }));
  const plansPromise = ranPromise.then((ran) => p.good.map((play, i) => ({ play, sees: ran[i].sees, steps: ran[i].steps })));
  // The pictures depend on all files, for each scene asks for others, and on the plays that stop for one.
  const pictureParts = [module, assets.all(assetsOf(game).keys()), onCard(), p.good.filter((play) => play.orders.some((o) => o.kind === 'see')).map((play) => [play.name, play.text])], drawn = saveShots || compareShots ? null : before('pictures', pictureParts);
  const [ran, seen, unit] = await Promise.all([
    ranPromise,
    drawn ?? took('pictures', pictures(game, made.bytes, { checkpoints: plansPromise, scenes: about.scenes ?? [], saveShots, compareShots, threshold, openStage, browsers }).catch((e) => { if (e.name !== 'Stopped') throw e; return { stop: e }; })),
    clang && tests.length ? testIt() : null,
  ]);
  // A play that fell in the middle of a step gets its line, which takes a build of its own.
  if (ran.some((r) => r.problems.some((x) => x.fell !== undefined))) await took('where it fell', (await import('./fall.mjs')).tellsWhere(game, p.good, ran, { hears: tell }));
  // Without a browser nothing is known of them.
  if (!drawn && !saveShots && !compareShots && !seen.stop) after('pictures', pictureParts, ![...seen.problems, ...seen.sceneProblems, ...seen.checkpointProblems].length, seen);
  if (seen.stop) {
    notes.push(`shaders and files: ${seen.stop.message}. ${seen.stop.fix}`);
    if (compareShots) {
      const stopProblem = { where: short(game, compareShots), what: `could not compare checkpoint screenshots: ${seen.stop.message}`, fix: seen.stop.fix };
      problems.push(stopProblem);
      add('compare-shots', [stopProblem], '0 checkpoints compared (browser unavailable)');
    }
  } else {
    problems.push(...seen.problems);
    add('picture', seen.problems, `shaders, files and the graphics card, at the start and after 1s${seen.drawn ? ` (${seen.drawn.triangles} triangles)` : ''}`, !!drawn);
    if (seen.scenes > 0 || seen.sceneProblems?.length > 0) {
      problems.push(...seen.sceneProblems);
      add('scenes', seen.sceneProblems, `${seen.scenes} ${seen.scenes === 1 ? 'scene' : 'scenes'} begun, run for 1s and drawn (${(about.scenes ?? []).join(', ')})`, !!drawn);
    }
    if (seen.sceneHints?.length) hints.push(...seen.sceneHints);
    if (seen.checkpoints > 0 || seen.checkpointProblems.length > 0) {
      problems.push(...seen.checkpointProblems);
      add('checkpoints', seen.checkpointProblems, `${seen.checkpoints} render ${seen.checkpoints === 1 ? 'checkpoint' : 'checkpoints'} across ${seen.checkpointPlays} ${seen.checkpointPlays === 1 ? 'play' : 'plays'}`, !!drawn);
    }
    if (seen.checkpointHints?.length) hints.push(...seen.checkpointHints);
    if (saveShots && seen.shots?.length) lines.push(`saved ${seen.shots.length} checkpoint ${seen.shots.length === 1 ? 'shot' : 'shots'}: ${seen.shots.join(', ')}`);
    if (compareShots) {
      const list = seen.comparisons ?? [];
      if (!list.length) {
        const zeroProblem = { where: short(game, compareShots), what: 'no replay see checkpoints ran, so 0 screenshots were compared', fix: 'Add see [LABEL] lines to kept plays in plays/ and run orc play to keep them before using --compare-shots.' };
        problems.push(zeroProblem);
        add('compare-shots', [zeroProblem], '0 checkpoints compared');
      } else {
        const failed = list.filter((c) => !c.passed);
        add('compare-shots', failed, `${list.length} checkpoint ${list.length === 1 ? 'shot' : 'shots'} compared (${failed.length} failed)`);
      }
    }
  }
  if (unit) tested(unit); else notes.push(tests.length ? 'the game\'s unit tests: this computer has no clang 16 or newer' : 'unit tests: the game has none');
  // The same mistake shows in every play: say it once.
  const told = new Set(problems.map((x) => `${x.where} ${x.what}`));
  // What the plays asked of people has to stand on their cards, or a real voice has nothing to go by. A game without any card has none on purpose.
  if (Object.keys(talk.cards).length || talk.settings.voice !== 'pretend') {
    const lost = lostOnCards(ran.flatMap((r) => r.talks ?? []), talk.cards);
    if (!talk.problems.length) problems.push(...lost);
    add('talk', [...talk.problems, ...lost], 'each moment that the kept plays ask for stands on a card');
  }
  const movement = [];
  ran.forEach((r, i) => {
    for (const f of r.files ?? []) asked.add(f);
    if (r.poses) {
      const name = p.good[i].name;
      movement.push([name, findings(name, r.poses, accepted)]);
    } else if (bones && !r.problems.length) r.problems.push({ where: p.good[i].name, what: 'the final poses were not checked', fix: 'Run orc bones --play with this play.' });
    if (r.verdict === 'void') r.problems[0].what += ', and it is one of those that passed once';
    add(p.good[i].name, r.problems, `${r.steps} steps, ${r.judged.filter((j) => j.ok).length} of ${r.judged.length} expected`, r.known);
    for (const x of r.problems) { const key = `${x.where} ${x.what}`; if (!told.has(key)) problems.push(x); told.add(key); }
  });
  if (!problems.length && seen.spare?.length) {
    const hint = laterHint(game, seen.spare, ran);
    if (hint) hints.push(hint);
  }
  // Keep `asked` strictly for kept plays (publish.mjs distinguishes startup vs replay usage); union with first-picture files only for weightHints.
  const weighed = new Set([...asked, ...(seen.files ?? [])]);
  if (weighed.size) hints.push(...weightHints(weighModels(game, [...weighed])));
  const later = !seen.stop && seen.checkpoints > 0
    ? `shaders and errors outside the first second and the ${seen.checkpoints} checked replay ${seen.checkpoints === 1 ? 'checkpoint' : 'checkpoints'}`
    : 'shaders and errors that show only later in the game than the first second';
  let review;
  if (movement.some(([, r]) => r.checked || r.unchecked.length)) {
    review = checkBones(game, movement, !!acceptBones && !problems.length && movement.length === p.good.length);
    add('bones', review.problems, review.summary);
    problems.push(...review.problems);
    lines.push(...review.lines);
    if (review.bones.unchecked) notes.push(`some joints or actors, see ${review.bones.report}`);
  }
  if (acceptBones && !review?.bones.accepted) lines.push('No movement faults kept. Check the errors above or keep a play with actors first.');
  return answer([later, ...never], { ...(review && { bones: review.bones }), ...(saveShots && seen.shots?.length && { shots: seen.shots }), ...(compareShots && { comparisons: seen.comparisons ?? [] }) });
}

/** `asked`: what each question was, as text: [who, moment, knows, whether it was typed]. */
export function lostOnCards(asked, cards) {
  const lost = new Map();
  for (const [who, moment, knows, free = false] of asked.map((a) => JSON.parse(a))) {
    const where = `talk/${who}.json`, card = Object.hasOwn(cards, who) ? cards[who] : null;
    if (!card) lost.set(where, { where, what: `${who} talks in the game and has no card`, fix: 'Write one, see "People who talk" in engine/kit/README.md.' });
    else if (!Object.hasOwn(card.moments, moment)) lost.set(`${where} ${moment}`, { where, what: `the game asks for the moment "${moment}", and it isn't on the card`, fix: `Add it to "moments", ${free ? `for what a player types: "${moment}": {"free": true, "may": ["what this person openly knows"]}` : `with what your written line means: "${moment}": {"express": ".."}`}` });
    else if (free !== (card.moments[moment].free === true)) lost.set(`${where} ${moment}`, { where, what: free ? `the game asks what a player typed at the moment "${moment}", and that one is for a ready question` : `the game asks a ready question at the moment "${moment}", and that one is free`, fix: free ? `Give ${who} a moment of its own for it: {"free": true, "may": [..]}` : 'Take a moment with an "express" for it: a free one is only for `ask_free`.' });
    for (const k of card ? knows : []) if (!Object.hasOwn(card.remembers, k)) lost.set(`${where} knows ${k}`, { where, what: `${who} remembers "${k}" in the game, and the card doesn't say what that is`, fix: `Add it to "remembers": "${k}": "a sentence".` });
  }
  return [...lost.values()];
}

/** Measured on disk, before packing. Only files actually in this game count. */
export function laterHint(game, spare, ran) {
  const files = assetsOf(game), names = spare.filter((f) => files.has(f)), first = new Map();
  const bytes = names.reduce((n, f) => n + fs.statSync(files.get(f)).size, 0);
  if (bytes < 10e6) return null;
  for (const r of ran) for (const [f, step] of r.needed ?? []) first.set(f, Math.min(first.get(f) ?? Infinity, step));
  const when = (f) => first.get(f) ?? Infinity;
  names.sort((a, b) => when(a) - when(b));
  const order = names.some((f) => first.has(f)) ? 'Earliest seen in sampled pictures of kept plays first, then the rest in declaration order.' : 'In declaration order. Put those needed soonest first.';
  return { where: 'the first picture', what: `it does not use ${(bytes / 1e6).toFixed(1)} MB of models and figures before packing`, fix: `Try .later(${JSON.stringify(names)}) in about. ${order}` };
}

const checks = (answer) => answer.checks.filter((c) => c.known).length;
export async function check(argv) {
  const { named, plain } = options(argv, { quick: false, tests: false, anew: false, 'accept-bones': false, 'save-shots': false, 'compare-shots': true, threshold: true });
  if (named['accept-bones'] && (named.quick || named.tests)) throw stopped('--accept-bones needs all the kept plays', 'Use orc check --accept-bones on its own.');
  if (plain.length) throw stopped(`check takes no "${plain[0]}"`, 'Run it inside the game\'s folder: orc check');
  if (named.quick && named.tests) throw stopped('--quick and --tests don\'t go together', '--quick looks at types and rules, --tests at those and the unit tests.');
  if (named['save-shots'] && (named.quick || named.tests)) throw stopped('--save-shots goes only with a full orc check', 'Leave --quick and --tests away to render replay checkpoints and keep their PNGs.');
  if (named['compare-shots'] !== undefined && (named.quick || named.tests)) throw stopped('--compare-shots goes only with a full orc check', 'Leave --quick and --tests away to compare replay checkpoints.');
  if (named.threshold !== undefined && named['compare-shots'] === undefined) throw stopped('--threshold goes only with --compare-shots', 'Write: orc check --compare-shots baselines --threshold 0.01');
  const threshold = parseThreshold(named.threshold);
  const game = findGame();
  let compareShots = null;
  if (named['compare-shots'] !== undefined) {
    compareShots = path.resolve(named['compare-shots']);
    const st = fs.statSync(compareShots, { throwIfNoEntry: false });
    if (!st?.isDirectory()) throw stopped(`${named['compare-shots']} is not a folder`, 'Pass a folder holding baseline checkpoint PNGs: --compare-shots baselines');
    if (samePath(compareShots, path.join(game, '.orc/check'))) throw stopped('--compare-shots folder cannot be .orc/check', 'Keep baseline screenshots in another folder so orc check never overwrites them.');
  }
  return inLine(game, 'orc check', async () => {
    const { answer } = await judge(game, named.quick, named.tests, { anew: named.anew, acceptBones: named['accept-bones'], saveShots: named['save-shots'], compareShots, threshold });
    const { all, ...parts } = answer.seconds, slow = Object.entries(parts).filter(([, s]) => s >= 1).sort(([, a], [, b]) => b - a);
    answer.lines.push(`in ${all} s${slow.length ? `: ${slow.map(([name, s]) => `${name} ${s}`).join(', ')}` : ''}${checks(answer) ? `. ${checks(answer)} of ${answer.checks.length} passed before with the very same files: --anew does them again` : ''}`);
    // What an upgrade was ended before is done now.
    if (!named.quick && !named.tests && unjudged(game)) setAside(game, { ...asideState(game), state: answer.verdict === 'pass' ? 'done' : 'kept' });
    return answer;
  });
}
