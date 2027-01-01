// orc speed --prices: paired ABBA GPU timestamp-query ablation of WGSL `// part:` markers and drawn items on one frozen steady picture.
import os from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { STEPS } from '../web/game.js';
import { LEVELS } from '../web/play.js';
import { onPage } from './project.mjs';
import { stopped, tell } from './say.mjs';

export const MAX_ITEMS = 12;
const IDLE = 40, ROUNDS = 5, EXTRA_BUSY = 3, FLOOR_MS = 0.05;

export const PART_NOTES = {
  'sun shadow sampling': 'removes sun shadow sampling in surface shaders; shadow map passes still run',
  'cloud shade': 'removes the shadows of clouds from surfaces, water, smoke and beams',
  'light from around': 'removes sky/reflection lookup in surface shaders; around-map passes still run',
  lamps: 'removes local lamp shading loop in surface shaders; lamp shadow passes still run',
  'surface patterns': 'removes procedural and laid surface patterns in surface shaders',
  'wet floor shading': 'removes wet-floor reflection lookup in surface shaders; mirror pass still runs',
  haze: 'removes distance haze and mist blending in surface, water, and sprite shaders',
  'sea shading': 'replaces water waves, refraction, and foam with flat tint; sea pass still runs',
  'light beams': 'skips ray-march loop in light-beams pass; blur and composite passes still run',
  'glow composite': 'drops bloom term in finish shader; bright/shrink/grow bloom passes still run',
  'smooth edges': 'skips edge-smoothing and sharpening taps in final pass; pass still blits to screen',
};

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

export function median(values) {
  const s = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Paired ABBA deltas: each round has `{ a1, b1, b2, a2 }` so linear clock/thermal drift cancels. */
export function abbaDeltas(rounds) {
  const out = [];
  for (const r of rounds) {
    if (!r || ![r.a1, r.b1, r.b2, r.a2].every((x) => Number.isFinite(x) && x > 0)) continue;
    out.push(((r.a1 + r.a2) / 2) - ((r.b1 + r.b2) / 2));
  }
  return out;
}

/** Classifies a median paired delta against the whole-vs-whole noise floor. Below-noise numbers are suppressed (null). */
export function classifyDelta(rawDelta, wholeMs, noiseMs) {
  if (!Number.isFinite(rawDelta) || !Number.isFinite(noiseMs)) return { belowNoise: true, ms: null, share: null };
  if (Math.abs(rawDelta) <= noiseMs) return { belowNoise: true, ms: null, share: null };
  return {
    belowNoise: false,
    ms: round2(rawDelta),
    share: Number.isFinite(wholeMs) && wholeMs > 0 ? round1((rawDelta / wholeMs) * 100) : null,
  };
}

const itemTris = (it) => it.submittedTriangles ?? it.triangles ?? 0;
const itemInst = (it) => it.submittedInstances ?? it.instances ?? 0;
const itemDraws = (it) => it.submittedDraws;

/** Selects up to `limit` items actually submitted in the frozen stream (excluding culled 0-draw items), sorted by submitted triangles across all passes descending. */
export function pickItems(items, limit = MAX_ITEMS) {
  const active = items.filter((it) => itemDraws(it) === undefined || itemDraws(it) > 0);
  const culled = items.length - active.length;
  const sorted = [...active].sort((a, b) => (itemTris(b) - itemTris(a)) || ((itemDraws(b) ?? itemInst(b)) - (itemDraws(a) ?? itemInst(a))) || a.name.localeCompare(b.name));
  const picked = sorted.slice(0, limit);
  const totalTriangles = sorted.reduce((sum, it) => sum + itemTris(it), 0);
  const pickedTriangles = picked.reduce((sum, it) => sum + itemTris(it), 0);
  const truncated = sorted.length > limit;
  return {
    picked,
    total: sorted.length,
    culled,
    measured: picked.length,
    truncated,
    label: truncated ? 'costliest measured' : 'all drawn',
    triangleShare: totalTriangles > 0 ? round1((pickedTriangles / totalTriangles) * 100) : 100,
  };
}

/** Formats a price report into human-readable lines. Never prints below-noise numbers or sums shader deltas. */
export function formatPrices(r) {
  const header = `${r.card || 'the graphics card'}, ${os.cpus()[0]?.model ?? os.arch()}, ${r.size}, level ${r.level}, seed ${r.seed}${r.scene ? `, scene ${r.scene}` : ''}${r.play ? `, play ${r.play}` : ''}, at ${r.at.toFixed(1)}s (step ${r.step})`;
  const lines = [
    header,
    `whole steady picture: ${r.whole.ms.toFixed(2)} ms GPU (${r.whole.passes} passes, ${r.whole.draws} draws, ${r.whole.triangles} triangles; noise ±${r.whole.noiseMs.toFixed(2)} ms)${r.counts ? '' : '   DOESN\'T COUNT: something else used the graphics card'}`,
  ];
  if (r.parts.length) {
    lines.push('Shader parts (individual ablations, not additive; separate map/blur passes still run):');
    for (const p of r.parts) {
      const share = p.share === null ? ' n/a' : String(p.share.toFixed(1)).padStart(4);
      const cost = p.notActive ? '(not swapped)  ' : p.invalidTiming ? '(invalid timer)' : p.belowNoise ? '(below noise)  ' : `${p.ms.toFixed(2).padStart(6)} ms (${share}%)`;
      lines.push(`  ${cost}  ${p.name}  [${p.swappedPipelines} ${p.swappedPipelines === 1 ? 'pipeline' : 'pipelines'}]${p.notActive || p.invalidTiming || p.belowNoise ? '' : ` — ${p.note}`}`);
    }
  } else {
    lines.push('Shader parts: none marked with // part: in the active pipelines.');
  }
  if (r.inactiveParts.length) lines.push(`Inactive shader parts in this picture: ${r.inactiveParts.join(', ')}`);
  if (r.items.length) {
    const cov = r.itemsCoverage;
    const culledNote = cov.culled ? `; ${cov.culled} culled` : '';
    const title = cov.label === 'costliest measured'
      ? `Costliest measured items (measured ${cov.measured} of ${cov.total} drawn, ${cov.triangleShare}% of submitted triangles across all passes${culledNote}):`
      : `Items (all ${cov.measured} drawn, counts submitted across all passes${culledNote}):`;
    lines.push(title);
    for (const it of r.items) {
      const share = it.share === null ? ' n/a' : String(it.share.toFixed(1)).padStart(4);
      const cost = it.notActive ? '(not skipped)  ' : it.invalidTiming ? '(invalid timer)' : it.belowNoise ? '(below noise)  ' : `${it.ms.toFixed(2).padStart(6)} ms (${share}%)`;
      const sceneNote = it.sceneInstances !== undefined ? `, ${it.sceneInstances} in scene` : '';
      lines.push(`  ${cost}  ${it.name}  (${itemTris(it)} submitted tris, ${itemInst(it)} submitted inst, ${it.skippedDraws} ${it.skippedDraws === 1 ? 'draw' : 'draws'} skipped${sceneNote})`);
    }
  } else if (r.itemsCoverage?.culled) {
    lines.push(`Items: none drawn (${r.itemsCoverage.culled} declared in scene, all culled from every pass).`);
  }
  return lines;
}

const sampleMedian = (run) => {
  const valid = (run?.samples ?? []).filter((s) => s.valid && Number.isFinite(s.ms) && s.ms > 0).map((s) => s.ms);
  return valid.length ? median(valid) : null;
};

/** Runs `rounds` paired ABBA batches comparing untouched whole picture (`A`) against `variant` (`B`). */
async function pairedABBA(stage, variant, { rounds, reps, quiet, pause }) {
  const minRounds = Math.min(3, rounds);
  const good = [], all = [];
  let told = true, busy = false;
  for (let k = 0; k < rounds + EXTRA_BUSY && good.length < rounds; k++) {
    const before = await quiet(10);
    const start = await stage.do('priceRun', { reps, timed: true });
    const a1 = sampleMedian(start);
    const b1 = sampleMedian(await stage.do('priceRun', { ...variant, reps, timed: true }));
    const b2 = sampleMedian(await stage.do('priceRun', { ...variant, reps, timed: true }));
    const end = await stage.do('priceRun', { reps, timed: true });
    const a2 = sampleMedian(end);
    await pause(100);
    const after = await quiet(2);
    told &&= before !== null;
    if (![a1, b1, b2, a2].every((x) => x !== null)) continue;
    const idle = (before ?? 0) < IDLE && (after ?? 0) < IDLE;
    if (!idle) busy = true;
    const compute = [start, end].flatMap((batch) => batch.samples.filter((s) => s.valid && Number.isFinite(s.computeMs)).map((s) => s.computeMs));
    const rec = { a1, b1, b2, a2, counts: idle, compute };
    all.push(rec);
    if (idle) good.push(rec);
  }
  const enough = all.length >= minRounds;
  const picked = good.length >= minRounds ? good : all;
  return {
    deltas: abbaDeltas(picked),
    wholes: picked.flatMap((r) => [r.a1, r.a2]),
    compute: picked.flatMap((r) => r.compute),
    validRounds: all.length,
    minRounds,
    enough,
    // Separate card-busy from insufficient valid timestamps: only mark busy when enough valid rounds ran beside other GPU work.
    counts: !enough ? !busy : good.length >= minRounds,
    told,
  };
}

/** Measures GPU cost breakdown of one frozen steady picture via WebGPU timestamp queries. */
export async function measurePrices(stage, { play, playName = null, asked = [], seed, level, scene = null, size, quiet = async () => null, pause = wait, whole = false, rounds = whole ? 3 : ROUNDS, reps = whole ? 2 : null, allowSoftware = false }) {
  const failed = async () => ({ verdict: 'fail', problems: await stage.problems(), lines: [] });
  if (!stage.stands) return failed();
  const card = await stage.do('card');
  if (!card) return failed();
  if (!allowSoftware && (card.fallback || /swiftshader|llvmpipe/i.test(card.name))) {
    throw stopped('the browser got no real graphics card here, only one worked out in software', 'Run it on a computer with a graphics card, outside of a sandbox or a virtual machine.', 'the graphics card');
  }
  if (!card.timestamps) {
    throw stopped('this graphics card or browser does not support WebGPU timestamp-query, which --prices needs', 'Run on a graphics card and driver that expose WebGPU timestamp-query, or run orc speed without --prices.', 'the graphics card');
  }
  const effectiveScene = scene ?? play?.scene ?? null;
  const begin = () => stage.do('again', play ? onPage(play, effectiveScene) : { seed: String(seed), level: LEVELS[level], ...(effectiveScene && { scene: effectiveScene }) });
  let here = 0;
  const go = async (n) => { for (let left = n; left > 0;) { const r = await stage.do('go', Math.min(600, left)); if (!r) return false; here += r.gone; left -= r.gone; if (r.over) break; } return true; };
  let moment;
  if (play) {
    if (!await begin() || !await go(3600 * STEPS)) return failed();
    if (asked.length && asked[0] > here) throw stopped(`the play is over after ${(here / STEPS).toFixed(1)}s`, 'Take an earlier time.', `--at ${(asked[0] / STEPS).toFixed(1)}s`);
    moment = asked.length ? asked[0] : Math.floor(here * 0.5);
    here = 0;
    if (!await begin() || !await go(moment)) return failed();
  } else {
    moment = asked.length ? asked[0] : STEPS;
    if (!await go(moment)) return failed();
  }

  tell(`freezing steady picture at ${(moment / STEPS).toFixed(1)}s (step ${moment})`);
  const frozen = await stage.do('freeze');
  if (!frozen) return failed();
  if (frozen.markerErrors?.length) {
    const problems = frozen.markerErrors.map((e) => ({ where: `shader ${e.shader}`, what: e.error, fix: 'Match every `// part: NAME => REPLACEMENT` line with `// end: NAME` without nesting.' }));
    return { verdict: 'fail', problems, lines: [] };
  }

  if (!await stage.do('priceWarm', {})) return failed();
  const probe = await stage.do('priceRun', { reps: whole ? 9 : 1, timed: true });
  if (!probe) return failed();
  const probeMs = sampleMedian(probe);
  if (probeMs === null) {
    const reason = probe.samples?.[0]?.reason ?? 'invalid GPU timestamps';
    return { verdict: 'fail', problems: [{ where: 'the graphics card', what: `GPU timestamps did not produce valid timings (${reason})`, fix: 'Update the graphics driver or run orc speed without --prices.' }], lines: [] };
  }
  const sampleReps = reps ?? Math.max(2, Math.min(8, Math.round(50 / Math.max(1, probeMs))));

  tell(`measuring whole-vs-whole noise (${rounds} ABBA rounds, ${sampleReps} frames each)`);
  const control = await pairedABBA(stage, {}, { rounds, reps: sampleReps, quiet, pause });
  if (!control.enough) {
    return { verdict: 'fail', problems: [{ where: 'the graphics card', what: `too few valid GPU timestamp rounds in whole-vs-whole control (${control.validRounds} of at least ${control.minRounds})`, fix: 'Close other GPU work or update the graphics driver and run again.' }], lines: [] };
  }
  const wholeMs = median(control.wholes);
  const noiseMs = Math.max(FLOOR_MS, ...control.deltas.map(Math.abs));
  if (whole) {
    await stage.do('priceClear');
    const run = await stage.do('pace', play ? 4 : 1, 0, true);
    if (!run) return failed();
    const samples = probe.samples.filter((s) => s.valid && s.groups);
    const groupMs = Object.fromEntries(Object.keys(samples[0]?.groups ?? {}).map((key) => [key, round2(median(samples.map((s) => s.groups[key])))]));
    const gpu = samples.map((s) => s.ms);
    const peakMs = gpu.length ? round2(Math.max(...gpu)) : null;
    const timed = run.trace?.filter(Boolean);
    const slowest = timed?.reduce((worst, frame) => !worst || frame.ms > worst.ms ? frame : worst, null);
    const walk = slowest && {
      samples: timed.length, invalid: run.trace.length - timed.length,
      meanMs: round2(timed.reduce((t, frame) => t + frame.ms, 0) / timed.length),
      peakMs: round2(slowest.ms), peakAt: moment + 1 + run.trace.indexOf(slowest),
      peakGroups: slowest.groups, gamePeakMs: round2(Math.max(...run.gameTimes)),
    };
    const gameMs = run.gameTimes.length ? round2(median(run.gameTimes)) : null;
    const unchecked = ['individual shaders and items, sustained speed and other computers'];
    if (!control.told) unchecked.push('whether other programs used the card during the sample');
    if (gameMs === null) unchecked.push('step and draw together because the play ended');
    const problems = await stage.problems();
    const rate = round1(run.pictures / run.seconds);
    const lines = [
      `${card.name}, ${size}, level ${level}, at ${moment / STEPS}s${control.counts ? '' : ' (card busy, does not count)'}`,
      `Frozen picture: ${round2(wholeMs)} ms on the card, noise ${round2(noiseMs)} ms.`,
      ...(control.compute.length ? [`Compute passes: ${round2(median(control.compute))} ms on the card.`] : []),
      `Short sample: ${rate} pictures a second, step and draw together ${gameMs === null ? 'unavailable' : gameMs + ' ms'} (${run.gameTimes.length} steps).`,
    ];
    if (walk) lines.push(`Timed play, one frame in flight: ${walk.samples} GPU times, mean ${walk.meanMs} ms, slowest ${walk.peakMs} ms at step ${walk.peakAt}, ${walk.invalid} unavailable.`);
    return { verdict: problems.length ? 'fail' : control.counts ? 'pass' : 'void', card: card.name, level, scene, size, seed: String(seed), play: playName, step: moment,
      wholeMs: round2(wholeMs), noiseMs: round2(noiseMs), gameMs, ...(control.compute.length && { computeMs: round2(median(control.compute)) }), ...(walk && { walk }), groupMs, peakMs, gpuSamples: gpu.length, features: card.features, steps: run.gameTimes.length, rate, problems, unchecked, lines };
  }
  let allCounted = control.counts, told = control.told;
  const problems = [];

  const parts = [];
  for (const name of frozen.parts) {
    tell(`measuring shader part: ${name}`);
    const warm = await stage.do('priceWarm', { part: name });
    if (!warm) return failed();
    if (!warm.ok) {
      problems.push({ where: `shader part "${name}"`, what: `variant shader failed to compile: ${warm.errors.join('; ')}`, fix: 'Fix the replacement in `// part: ... => ...` so the shader still compiles.' });
      continue;
    }
    if (!warm.swappedPipelines) {
      parts.push({
        name,
        belowNoise: false,
        notActive: true,
        ms: null,
        share: null,
        swappedPipelines: 0,
        swappedShaders: warm.swappedShaders ?? 0,
        note: PART_NOTES[name] ?? 'shader-only ablation in game shader',
        counts: true,
      });
      continue;
    }
    const res = await pairedABBA(stage, { part: name }, { rounds, reps: sampleReps, quiet, pause });
    told &&= res.told;
    allCounted &&= res.counts;
    if (!res.enough) {
      problems.push({ where: `shader part "${name}"`, what: `too few valid GPU timestamp rounds (${res.validRounds} of at least ${res.minRounds}) while measuring this shader part`, fix: 'Update the graphics driver or close other GPU work and run again.' });
      parts.push({
        name,
        belowNoise: false,
        invalidTiming: true,
        ms: null,
        share: null,
        swappedPipelines: warm.swappedPipelines,
        swappedShaders: warm.swappedShaders,
        note: PART_NOTES[name] ?? 'shader-only ablation in game shader',
        counts: res.counts,
      });
      continue;
    }
    const raw = median(res.deltas);
    const classified = classifyDelta(raw, wholeMs, noiseMs);
    parts.push({
      name,
      ...classified,
      swappedPipelines: warm.swappedPipelines,
      swappedShaders: warm.swappedShaders,
      note: PART_NOTES[name] ?? 'shader-only ablation in game shader',
      counts: res.counts,
    });
  }
  parts.sort((a, b) => {
    const rank = (x) => (x.notActive ? 3 : x.invalidTiming ? 2 : x.belowNoise ? 1 : 0);
    return (rank(a) - rank(b)) || (rank(a) ? a.name.localeCompare(b.name) : b.ms - a.ms);
  });

  const cov = pickItems(frozen.items, MAX_ITEMS);
  const items = [];
  for (const item of cov.picked) {
    tell(`measuring item: ${item.name}`);
    const warm = await stage.do('priceWarm', { skipBuffers: item.buffers });
    if (!warm) return failed();
    const baseItem = {
      name: item.name,
      submittedDraws: itemDraws(item) ?? warm.skippedDraws,
      submittedInstances: itemInst(item),
      submittedTriangles: itemTris(item),
      ...(item.sceneInstances !== undefined && { sceneInstances: item.sceneInstances }),
      buffers: item.buffers.length,
      skippedDraws: warm.skippedDraws,
      keptDraws: warm.keptDraws,
    };
    if (!warm.skippedDraws) {
      items.push({ ...baseItem, belowNoise: false, notActive: true, ms: null, share: null, counts: true });
      continue;
    }
    if (warm.keptDraws + warm.skippedDraws !== frozen.draws) {
      problems.push({ where: `item "${item.name}"`, what: `skipping ${item.name} changed draw count from ${frozen.draws} to ${warm.keptDraws} + ${warm.skippedDraws} skipped`, fix: 'Report this bug in host.js slot-0 skip tracking.' });
    }
    const res = await pairedABBA(stage, { skipBuffers: item.buffers }, { rounds, reps: sampleReps, quiet, pause });
    told &&= res.told;
    allCounted &&= res.counts;
    if (!res.enough) {
      problems.push({ where: `item "${item.name}"`, what: `too few valid GPU timestamp rounds (${res.validRounds} of at least ${res.minRounds}) while measuring this item`, fix: 'Update the graphics driver or close other GPU work and run again.' });
      items.push({
        ...baseItem,
        belowNoise: false,
        invalidTiming: true,
        ms: null,
        share: null,
        counts: res.counts,
      });
      continue;
    }
    const classified = classifyDelta(median(res.deltas), wholeMs, noiseMs);
    items.push({
      ...baseItem,
      ...classified,
      counts: res.counts,
    });
  }
  items.sort((a, b) => {
    const rank = (x) => (x.notActive ? 3 : x.invalidTiming ? 2 : x.belowNoise ? 1 : 0);
    return (rank(a) - rank(b)) || (rank(a) ? b.submittedTriangles - a.submittedTriangles : b.ms - a.ms);
  });

  await stage.do('priceClear');
  const stageProblems = await stage.problems();
  problems.push(...stageProblems);

  const activeItems = frozen.items.filter((it) => itemDraws(it) === undefined || itemDraws(it) > 0);
  const skippedItems = items.filter((it) => !it.notActive && !it.invalidTiming);
  const totalTriangles = activeItems.reduce((sum, it) => sum + itemTris(it), 0);
  const skippedTriangles = skippedItems.reduce((sum, it) => sum + it.submittedTriangles, 0);
  const itemsCoverage = !frozen.hasStats
    ? { measured: 0, total: 0, label: 'unavailable', triangleShare: null }
    : {
      measured: skippedItems.length,
      total: cov.total,
      ...(cov.culled > 0 && { culled: cov.culled }),
      label: cov.truncated || skippedItems.length < cov.total ? 'costliest measured' : 'all drawn',
      triangleShare: totalTriangles > 0 ? round1((skippedTriangles / totalTriangles) * 100) : (skippedItems.length === cov.total ? 100 : 0),
    };
  const report = {
    card: card.name,
    size,
    level,
    seed: String(seed),
    ...(effectiveScene && { scene: effectiveScene }),
    ...(playName && { play: playName }),
    step: frozen.step,
    at: frozen.step / STEPS,
    counts: allCounted,
    whole: {
      ms: round2(wholeMs),
      noiseMs: round2(noiseMs),
      passes: frozen.passes,
      draws: frozen.draws,
      instances: frozen.instances,
      triangles: frozen.triangles,
      usedPipelines: frozen.usedPipelines,
    },
    parts,
    inactiveParts: frozen.inactiveParts,
    items,
    itemsCoverage,
  };
  const unchecked = [
    'shader-only cuts leave separate map, mirror, and bloom passes running, and individual deltas are not additive',
    'other computers, and how warm this one gets after a longer time',
    ...(!frozen.hasStats ? ['per-item breakdown: the game does not export drawn items in orc_draw_stats'] : []),
    ...(cov.truncated ? [`${cov.total - cov.measured} smaller drawn items beyond the top ${MAX_ITEMS} by submitted triangles`] : []),
    ...(told ? [] : ['whether other programs used the graphics card meanwhile: here nobody tells']),
  ];
  return {
    verdict: problems.length ? 'fail' : allCounted ? 'pass' : 'void',
    ...report,
    problems,
    unchecked,
    lines: formatPrices(report),
  };
}
