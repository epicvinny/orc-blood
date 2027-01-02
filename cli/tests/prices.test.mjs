// orc speed --prices: WGSL markers, timestamp validation, paired ABBA noise floor, top-N coverage, refusals, and software WebGPU verification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { create } from '../lib/new.mjs';
import { MAX_ITEMS, PART_NOTES, abbaDeltas, classifyDelta, formatPrices, measurePrices, median, pickItems } from '../lib/prices.mjs';
import { build } from '../lib/project.mjs';
import { Stage } from '../lib/stage.mjs';
import { Host, applyPart, parseParts, streamBufferDraws, sumTimestamps } from '../web/host.js';
import { game } from './kit.mjs';

const g = game();
after(() => g.end());

const PLAIN_DIR = path.join(import.meta.dirname, '../../kit/plain');

test('every kit/plain/*.wgsl marker parses cleanly and covers all documented engine parts', () => {
  const found = new Set();
  for (const name of fs.readdirSync(PLAIN_DIR).filter((f) => f.endsWith('.wgsl'))) {
    const code = fs.readFileSync(path.join(PLAIN_DIR, name), 'utf8');
    const { parts, errors } = parseParts(code);
    assert.deepEqual(errors, [], `${name} has malformed markers: ${errors.join('; ')}`);
    for (const p of parts) {
      found.add(p.name);
      const applied = applyPart(code, p.name);
      assert.equal(applied.errors.length, 0);
      assert.ok(applied.count >= 1, `${name}: applying ${p.name} did nothing`);
    }
  }
  for (const expected of Object.keys(PART_NOTES)) {
    assert.ok(found.has(expected), `missing WGSL marker for "${expected}"`);
  }
});

test('malformed // part: markers are rejected with explicit errors', () => {
  const cases = [
    ['// part: haze\nreturn c;\n// end: haze', /missing =>/],
    ['// part:   => return c;\n// end: haze', /empty name/],
    ['// part: a =>\n// part: b =>\n// end: b\n// end: a', /nested/],
    ['// part: a =>\n// end:', /empty name/],
    ['// end: stray', /stray/],
    ['// part: a =>\n// end: b', /does not match/],
    ['// part: a =>\nx = 1;', /unclosed/],
  ];
  for (const [wgsl, match] of cases) {
    const parsed = parseParts(wgsl);
    assert.ok(parsed.errors.length > 0, `expected error for: ${wgsl}`);
    assert.match(parsed.errors.join('; '), match);
    const applied = applyPart(wgsl, 'a');
    assert.equal(applied.count, 0);
    assert.ok(applied.errors.length > 0);
  }
});

test('sumTimestamps validates GPU nanosecond pass pairs and rejects invalid timings', () => {
  assert.deepEqual(sumTimestamps(new BigUint64Array([1000n, 2_500_000n, 3_000_000n, 3_000_000n]), 2), { valid: true, ms: 2.499 });
  assert.equal(sumTimestamps(new BigUint64Array([0n, 0n, 0n, 0n]), 2).valid, false);
  assert.equal(sumTimestamps(new BigUint64Array([5000n, 4000n]), 1).valid, false);
  assert.equal(sumTimestamps(new BigUint64Array([0n, 70_000_000_000n]), 1).valid, false);
  assert.equal(sumTimestamps(new BigUint64Array([]), 0).valid, false);
});

test('ABBA pairing cancels linear drift and noise classification suppresses below-noise numbers in JSON and text', () => {
  // Linear drift of +0.1 ms per half-block cancels in ((a1+a2)/2) - ((b1+b2)/2)
  const deltas = abbaDeltas([
    { a1: 10.0, b1: 8.1, b2: 8.2, a2: 10.3 },
    { a1: 10.4, b1: 8.5, b2: 8.6, a2: 10.7 },
  ]);
  assert.ok(Math.abs(median(deltas) - 2.0) < 1e-9);
  assert.deepEqual(classifyDelta(0.11, 10, 0.15), { belowNoise: true, ms: null, share: null });
  assert.deepEqual(classifyDelta(-0.15, 10, 0.15), { belowNoise: true, ms: null, share: null });
  assert.deepEqual(classifyDelta(2.0, 10, 0.15), { belowNoise: false, ms: 2, share: 20 });

  const cov = pickItems(Array.from({ length: 15 }, (_, i) => ({ name: `m${i}.glb`, buffers: [1000 + i * 2], instances: 1, triangles: (i + 1) * 100 })), MAX_ITEMS);
  assert.equal(cov.measured, 12);
  assert.equal(cov.total, 15);
  assert.equal(cov.label, 'costliest measured');
  assert.equal(cov.picked[0].name, 'm14.glb');

  const lines = formatPrices({
    card: 'Mock GPU', size: '1920x1080', level: 'medium', seed: '1', step: 60, at: 1, counts: true,
    whole: { ms: 10, noiseMs: 0.15, passes: 8, draws: 12, triangles: 5000 },
    parts: [
      { name: 'sun shadow sampling', ms: 2.0, share: 20.0, belowNoise: false, swappedPipelines: 2, note: PART_NOTES['sun shadow sampling'] },
      { name: 'haze', ms: null, share: null, belowNoise: true, swappedPipelines: 3, note: PART_NOTES.haze },
    ],
    inactiveParts: ['sea shading'],
    items: [
      { name: 'm14.glb', submittedDraws: 2, submittedInstances: 2, submittedTriangles: 1500, sceneInstances: 1, skippedDraws: 2, ms: 1.2, share: 12.0, belowNoise: false },
      { name: 'm13.glb', submittedDraws: 2, submittedInstances: 2, submittedTriangles: 1400, sceneInstances: 1, skippedDraws: 2, ms: null, share: null, belowNoise: true },
    ],
    itemsCoverage: { measured: 12, total: 15, culled: 3, label: 'costliest measured', triangleShare: 95.0 },
  });
  const text = lines.join('\n');
  assert.match(text, /Costliest measured items \(measured 12 of 15 drawn, 95% of submitted triangles across all passes; 3 culled\)/);
  assert.match(text, /1500 submitted tris, 2 submitted inst, 2 draws skipped, 1 in scene/);
  assert.match(text, /\(below noise\)\s+haze/);
  assert.match(text, /\(below noise\)\s+m13\.glb/);
  assert.doesNotMatch(text, /total shader/i);
});

test('wrong --prices CLI combinations are refused before building', async () => {
  for (const [args, what] of [
    [['--whole'], /--whole needs --prices/],
    [['--prices', '--least', '60'], /--least doesn't go with --prices/],
    [['--prices', '--at', '1s', '--at', '2s'], /one moment at a time/],
  ]) {
    const { code, json } = await g.orc('speed', ...args, '--json');
    assert.equal(code, 2);
    assert.match(JSON.stringify(json), what);
  }
});

test('measurePrices refuses unsupported timestamp-query, handles absent stats, malformed markers, whole/whole control and top-N coverage', async () => {
  // 1. Unsupported timestamp-query
  const noTimer = { stands: true, do: async (k) => (k === 'card' ? { fallback: false, name: 'Test GPU', timestamps: false } : null), problems: async () => [] };
  await assert.rejects(() => measurePrices(noTimer, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200' }), /timestamp-query/);

  // 2. Malformed markers fail cleanly
  const badMarkers = {
    stands: true,
    problems: async () => [],
    do: async (k) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'go') return { gone: 60, over: false };
      if (k === 'freeze') return { step: 60, passes: 4, draws: 5, instances: 5, triangles: 100, usedPipelines: 2, hasStats: false, items: [], parts: [], inactiveParts: [], markerErrors: [{ shader: 10, error: 'line 4: unclosed // part: haze' }] };
      return true;
    },
  };
  const badRes = await measurePrices(badMarkers, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200', pause: async () => {} });
  assert.equal(badRes.verdict, 'fail');
  assert.match(JSON.stringify(badRes.problems), /unclosed \/\/ part: haze/);

  // 3. Absent drawStats works cleanly and records unchecked note
  let callIdx = 0;
  const noStats = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'go') return { gone: arg, over: false };
      if (k === 'freeze') return { step: 60, passes: 4, draws: 8, instances: 8, triangles: 200, usedPipelines: 2, hasStats: false, items: [], parts: ['lamps', 'haze'], inactiveParts: ['sea shading'], markerErrors: [] };
      if (k === 'priceWarm') return { ok: true, swappedPipelines: arg?.part ? 2 : 0, swappedShaders: arg?.part ? 1 : 0, skippedDraws: 0, keptDraws: 8, errors: [] };
      if (k === 'priceRun') {
        callIdx += 1;
        // Whole/whole control has ±0.10 ms block jitter between first and middle halves -> noiseMs = 0.10
        const phase = (callIdx - 1) % 4;
        const jitter = (phase === 0 || phase === 3) ? 0.05 : -0.05;
        const base = arg?.part === 'lamps' ? 7.5 : arg?.part === 'haze' ? 9.98 : 10.0;
        return { samples: [{ valid: true, ms: base + jitter }], drawn: { passes: 4, draws: 8 } };
      }
      return true;
    },
  };
  const fast = { ...noStats, do: async (k, ...args) => {
    if (k === 'pace') {
      assert.deepEqual(args, [1, 0, true]);
      return { gameTimes: [5, 1.5, 2], pictures: 90, seconds: 1 };
    }
    assert.ok(!args[0]?.part);
    return noStats.do(k, ...args);
  } };
  const sample = await measurePrices(fast, { whole: true, seed: 1n, level: 'high', size: '5120x1440', pause: async () => {} });
  assert.equal(sample.verdict, 'pass');
  assert.equal(sample.gameMs, 2);
  assert.equal(sample.rate, 90);
  assert.ok(Math.abs(sample.wholeMs - 10) < 0.1);
  callIdx = 0;
  const r = await measurePrices(noStats, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(r.verdict, 'pass');
  assert.equal(r.step, 60);
  assert.equal(r.itemsCoverage.label, 'unavailable');
  assert.equal(r.itemsCoverage.measured, 0);
  assert.equal(r.itemsCoverage.triangleShare, null);
  assert.ok(r.unchecked.some((u) => /orc_draw_stats/.test(u)));
  const lamps = r.parts.find((p) => p.name === 'lamps');
  const haze = r.parts.find((p) => p.name === 'haze');
  assert.equal(lamps.belowNoise, false);
  assert.ok(lamps.ms > 2.0);
  assert.equal(haze.belowNoise, true);
  assert.equal(haze.ms, null, 'below-noise delta must be null in JSON');
  assert.equal(haze.share, null);

  // 3b. Active part with 0 swapped pipelines is reported explicitly, and unskipped items are excluded from itemsCoverage.measured
  const edgeStage = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'go') return { gone: arg, over: false };
      if (k === 'freeze') return { step: 60, passes: 4, draws: 10, instances: 10, triangles: 300, usedPipelines: 2, hasStats: true, items: [{ name: 'a.glb', buffers: [1000], instances: 1, triangles: 200 }, { name: 'stale.glb', buffers: [1002], instances: 1, triangles: 100 }], parts: ['ghost'], inactiveParts: [], markerErrors: [] };
      if (k === 'priceWarm') {
        if (arg?.part === 'ghost') return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: 0, keptDraws: 10, errors: [] };
        if (arg?.skipBuffers?.[0] === 1002) return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: 0, keptDraws: 10, errors: [] };
        return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: arg?.skipBuffers ? 2 : 0, keptDraws: arg?.skipBuffers ? 8 : 10, errors: [] };
      }
      if (k === 'priceRun') return { samples: [{ valid: true, ms: arg?.skipBuffers?.[0] === 1000 ? 8.0 : 10.0 }], drawn: { passes: 4, draws: 10 } };
      return true;
    },
  };
  const er = await measurePrices(edgeStage, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(er.verdict, 'pass');
  assert.equal(er.parts.length, 1);
  assert.equal(er.parts[0].name, 'ghost');
  assert.equal(er.parts[0].notActive, true);
  assert.equal(er.parts[0].swappedPipelines, 0);
  assert.equal(er.parts[0].ms, null);
  assert.match(er.lines.join('\n'), /\(not swapped\)\s+ghost/);
  assert.equal(er.itemsCoverage.measured, 1, 'unskipped stale item must not count in itemsCoverage.measured');
  assert.equal(er.itemsCoverage.total, 2);
  assert.equal(er.itemsCoverage.triangleShare, 66.7);

  // 3c. Insufficient valid ABBA rounds (1 valid + remaining invalid/zero) on an idle card fails per part & item without misreporting busy GPU
  const partRuns = { lamps: 0 }, itemRuns = { 'rock.glb': 0 };
  const flakyStage = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'go') return { gone: arg, over: false };
      if (k === 'freeze') return { step: 60, passes: 4, draws: 10, instances: 10, triangles: 500, usedPipelines: 2, hasStats: true, items: [{ name: 'rock.glb', buffers: [1000], instances: 1, triangles: 500 }], parts: ['lamps'], inactiveParts: [], markerErrors: [] };
      if (k === 'priceWarm') return { ok: true, swappedPipelines: arg?.part ? 2 : 0, swappedShaders: arg?.part ? 1 : 0, skippedDraws: arg?.skipBuffers ? 2 : 0, keptDraws: arg?.skipBuffers ? 8 : 10, errors: [] };
      if (k === 'priceRun') {
        if (arg?.part === 'lamps') {
          partRuns.lamps += 1;
          // First ABBA round (2 B calls) valid, all subsequent B calls inverted/zero
          if (partRuns.lamps <= 2) return { samples: [{ valid: true, ms: 7.5, reason: null }], drawn: { passes: 4, draws: 10 } };
          return { samples: [{ valid: false, ms: null, reason: 'inverted timestamp on pass 0' }], drawn: { passes: 4, draws: 10 } };
        }
        if (arg?.skipBuffers?.[0] === 1000) {
          itemRuns['rock.glb'] += 1;
          if (itemRuns['rock.glb'] <= 2) return { samples: [{ valid: true, ms: 8.0, reason: null }], drawn: { passes: 4, draws: 8 } };
          return { samples: [{ valid: false, ms: null, reason: 'all-zero GPU timestamps' }], drawn: { passes: 4, draws: 8 } };
        }
        return { samples: [{ valid: true, ms: 10.0, reason: null }], drawn: { passes: 4, draws: 10 } };
      }
      return true;
    },
  };
  const fr = await measurePrices(flakyStage, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200', rounds: 3, reps: 1, quiet: async () => 5, pause: async () => {} });
  assert.equal(fr.verdict, 'fail');
  assert.equal(fr.counts, true, 'insufficient valid timestamps on an idle card must not be misreported as card busy');
  assert.doesNotMatch(fr.lines.join('\n'), /something else used the graphics card/);
  assert.equal(fr.parts[0].ms, null);
  assert.equal(fr.parts[0].invalidTiming, true);
  assert.equal(fr.items[0].ms, null);
  assert.equal(fr.items[0].invalidTiming, true);
  assert.equal(fr.itemsCoverage.measured, 0);
  assert.ok(fr.problems.some((p) => /shader part "lamps"/.test(p.where) && /too few valid GPU timestamp rounds/.test(p.what)), JSON.stringify(fr.problems));
  assert.ok(fr.problems.some((p) => /item "rock\.glb"/.test(p.where) && /too few valid GPU timestamp rounds/.test(p.what)), JSON.stringify(fr.problems));

  // 4. Play defaults to midpoint and reports costliest-measured coverage when >12 items
  const manyItems = Array.from({ length: 14 }, (_, i) => ({ name: `rock_${i}.glb`, buffers: [1000 + i * 2], instances: 2, triangles: (i + 1) * 500 }));
  let stepNow = 0;
  const playStage = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'again') { stepNow = 0; return true; }
      if (k === 'go') {
        const take = Math.min(arg, 240 - stepNow);
        stepNow += take;
        return { gone: take, over: stepNow >= 240 };
      }
      if (k === 'freeze') return { step: stepNow, passes: 4, draws: 30, instances: 40, triangles: 52500, usedPipelines: 2, hasStats: true, items: manyItems, parts: [], inactiveParts: [], markerErrors: [] };
      if (k === 'priceWarm') return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: arg?.skipBuffers ? 2 : 0, keptDraws: arg?.skipBuffers ? 28 : 30, errors: [] };
      if (k === 'priceRun') {
        const big = arg?.skipBuffers?.[0] === 1026;
        return { samples: [{ valid: true, ms: big ? 8.0 : 10.0 }], drawn: { passes: 4, draws: 30 } };
      }
      return true;
    },
  };
  const pr = await measurePrices(playStage, { play: { seed: 3n, level: 1, orders: [] }, playName: 'mid', asked: [], seed: 3n, level: 'medium', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(pr.verdict, 'pass');
  assert.equal(pr.step, 120, 'play without --at measures midpoint');
  assert.equal(pr.itemsCoverage.label, 'costliest measured');
  assert.equal(pr.itemsCoverage.measured, 12);
  assert.equal(pr.itemsCoverage.total, 14);
  assert.equal(pr.items[0].name, 'rock_13.glb');
  assert.equal(pr.items[0].ms, 2);
});

test('software WebGPU: every kit/plain WGSL part compiles cleanly and changes pixels, and slot-0 item skip keeps non-target draws alive', async () => {
  // Scaffold a real kit/plain game via orc new and draw a picture exercising all WGSL markers and multiple shapes sharing passes.
  const src = `namespace game
pub struct Play { t: f32 = 0.0 }
impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Price Probe") }
    fn meshes(level: u32) -> Vec<kit.Mesh> { [] }
    fn start(seed: u64, level: u32) -> Self { Play {} }
    fn step(mut g: Self, i: kit.Input, mut s: kit.Sound) { g.t += kit.STEP }
    fn draw(g: Self, mut p: kit.Picture) {
        p.camera = kit.camera(kit.vec3(0.0, 4.5, 11.0), kit.vec3(0.0, 1.0, 0.0), 50.0)
        p.sun = kit.vec3(0.6, 0.5, -0.7)
        p.sun_color = kit.rgb(0xFFE4B5)
        p.sky = kit.rgb(0x3B6EA5)
        p.horizon = kit.rgb(0xB8CFE5)
        p.shade = 0.5
        p.haze = 24.0
        p.bloom = 1.6
        p.wet = .Some(kit.Wet { level: 0.0, much: 0.85 })
        p.sea = .Some(kit.Sea { level: -0.35, color: kit.rgb(0x164B60), waves: 0.7, clear: 2.0 })
        p.beams = .Some(kit.Beams { much: 0.65, reach: 20.0 })
        p.cloud_shade = .Some(kit.CloudShade { much: 0.5, large: 3.0, dark: 0.5 })
        // wet stone floor in foreground
        p.add(kit.Thing { shape: .Box, at: kit.vec3(0.0, -0.25, 2.5), size: kit.vec3(9.0, 0.5, 7.0), color: kit.rgb(0x88847B), stuff: .Stone, rough: 0.45 })
        // shadow-casting pillar, glowing box, ball and cylinder sharing the same passes
        p.add(kit.Thing { shape: .Box, at: kit.vec3(-2.0, 1.5, 1.5), size: kit.vec3(1.4, 3.0, 1.4), color: kit.rgb(0xA65E3E), stuff: .Brick, rough: 0.7 })
        p.add(kit.Thing { shape: .Box, at: kit.vec3(2.4, 1.3, 1.0), size: kit.vec3(1.0, 2.4, 1.0), color: kit.rgb(0xFFF0B0), glow: 6.0 })
        // crisp shallow-angle (8 deg) dark bar against a bright backdrop so FXAA ("smooth edges") has long stair-steps
        p.add(kit.Thing { shape: .Box, at: kit.vec3(-1.4, 2.6, 5.2), size: kit.vec3(2.6, 1.6, 0.2), color: kit.rgb(0xFFFFFF), glow: 0.9, lights: false })
        p.add(kit.Thing { shape: .Box, at: kit.vec3(-1.4, 2.6, 6.2), size: kit.vec3(2.4, 0.28, 0.2), turn: kit.turn_about(kit.AHEAD, kit.degrees(8.0)), color: kit.rgb(0x020204), rough: 0.95, shaded: false })
        p.add(kit.Thing { shape: .Ball, at: kit.vec3(0.0, 1.2, 2.5), size: kit.vec3(1.6, 1.6, 1.6), color: kit.rgb(0x2F70AF), stuff: .Metal, rough: 0.15, metal: 0.9 })
        p.add(kit.Thing { shape: .Cylinder, at: kit.vec3(1.5, 1.0, 4.0), size: kit.vec3(0.9, 2.0, 0.9), color: kit.rgb(0x4E8A44), stuff: .Wood, rough: 0.6 })
        p.lamp(kit.vec3(-0.5, 1.8, 3.5), kit.rgb(0xFF5522), 9.0, 2.8)
    }
    fn state(g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.number("t", g.t) }
    fn auto(g: Self) -> Option<kit.Moves> { .None }
}
`;
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-prices-probe-'));
  try {
    const mk = await create([at, '--from', 'space']);
    assert.equal(mk.verdict, 'pass', JSON.stringify(mk));
    const gameDir = path.join(at, 'game');
    for (const f of fs.readdirSync(gameDir)) if (f.endsWith('.blood') && f !== 'web.blood' && f !== 'package.blood') fs.rmSync(path.join(gameDir, f));
    fs.writeFileSync(path.join(gameDir, 'game.blood'), src);
    const made = await build(at);
    assert.ok(made.module, JSON.stringify(made.problems));

    // Ordinary page never requests timestamp-query
    const plainStage = await Stage.open(at, made.bytes, { width: 320, height: 180, seed: 1n, level: 'medium', card: false, prices: false });
    try {
      const card = await plainStage.do('card');
      assert.equal(card.timestamps, false);
    } finally { await plainStage.close(); }

    // Prices page freezes one steady picture and verifies all WGSL parts + slot-0 item skip
    const stage = await Stage.open(at, made.bytes, { width: 320, height: 180, seed: 1n, level: 'high', card: false, prices: true });
    try {
      const frozen = await stage.do('freeze');
      assert.ok(frozen, JSON.stringify(await stage.problems()));
      assert.deepEqual(frozen.markerErrors, []);
      assert.equal(frozen.hasStats, true);
      assert.ok(frozen.passes >= 8);
      for (const expected of Object.keys(PART_NOTES)) {
        assert.ok(frozen.parts.includes(expected), `expected "${expected}" active in frozen picture, got: ${frozen.parts.join(', ')}`);
      }
      const ball = frozen.items.find((it) => it.name === 'ball');
      const box = frozen.items.find((it) => it.name === 'box');
      const cyl = frozen.items.find((it) => it.name === 'cylinder');
      assert.ok(ball && box && cyl, `expected box/ball/cylinder in draw_stats items, got: ${JSON.stringify(frozen.items)}`);
      assert.notEqual(ball.buffers[0], box.buffers[0]);
      assert.notEqual(ball.buffers[0], cyl.buffers[0]);

      const basePng = await stage.bare();
      for (const part of Object.keys(PART_NOTES)) {
        const warm = await stage.do('priceWarm', { part });
        assert.ok(warm && warm.ok, `part "${part}" failed to compile: ${JSON.stringify(warm?.errors)}`);
        assert.ok(warm.swappedPipelines > 0, `part "${part}" swapped 0 pipelines`);
        const varPng = await stage.bare();
        const diff = await stage.differ(basePng, varPng);
        assert.ok(diff > 0, `part "${part}" produced identical pixels (diff=${diff})`);
      }

      // Skip only the ball: target draws are skipped, non-target draws (box, cylinder, sky, sea, beams, etc.) survive
      const skipWarm = await stage.do('priceWarm', { skipBuffers: ball.buffers });
      assert.ok(skipWarm && skipWarm.ok);
      assert.ok(skipWarm.skippedDraws > 0, 'ball should skip at least one draw');
      assert.ok(skipWarm.keptDraws > 0, 'non-target draws must survive');
      assert.equal(skipWarm.keptDraws + skipWarm.skippedDraws, frozen.draws);
      const skipPng = await stage.bare();
      assert.ok((await stage.differ(basePng, skipPng)) > 0, 'skipping ball must change rendered pixels');

      // Exercise priceRun (non-timed in software, and timed smoke check if software adapter ever exposes timestamp-query)
      const card = await stage.do('card');
      const runRes = await stage.do('priceRun', { reps: 2, timed: !!card?.timestamps });
      assert.ok(runRes && runRes.drawn.draws === frozen.draws);

      // Restoring whole picture matches baseline pixel-for-pixel
      await stage.do('priceClear');
      const restoredPng = await stage.bare();
      assert.ok(basePng.equals(restoredPng), 'restored picture must match baseline pixel-for-pixel');
      assert.deepEqual(await stage.problems(), []);
    } finally { await stage.close(); }
  } finally {
    throwAway(at);
  }
});

test('freeze() fails on a drawable game that reports orc_problem', async () => {
  const broken = game(({ swap }) => swap('game/web.blood', 'pub fn c_problem(_h: u64, mut _out: [u8]) -> u32 { 0 }', 'pub fn c_problem(_h: u64, mut out: [u8]) -> u32 { copy_out(mut out, std.bytes.of_str("broken draw state")) }'));
  try {
    const made = await build(broken.at);
    assert.ok(made.module, JSON.stringify(made.problems));
    const stage = await Stage.open(broken.at, made.bytes, { width: 160, height: 100, seed: 1n, level: 'low', card: false, prices: true });
    try {
      const frozen = await stage.do('freeze');
      assert.equal(frozen, null, 'freeze() must refuse a game with orc_problem even when its command stream draws');
      const probs = await stage.problems();
      assert.match(JSON.stringify(probs), /broken draw state/);
    } finally { await stage.close(); }
  } finally { broken.end(); }
});

test('Host.runTimed creates timestamp querySet, resolves/copies/maps/unmaps, validates stamps, and destroys resources on clear', async () => {
  const prev = {
    gpu: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    buf: globalThis.GPUBufferUsage,
    tex: globalThis.GPUTextureUsage,
    map: globalThis.GPUMapMode,
  };
  globalThis.GPUBufferUsage = { COPY_DST: 8, COPY_SRC: 4, QUERY_RESOLVE: 512, MAP_READ: 1 };
  globalThis.GPUTextureUsage = { COPY_DST: 2 };
  globalThis.GPUMapMode = { READ: 1 };
  const origNav = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { value: { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }, configurable: true });
  try {
    const log = [];
    let nextStamps = new BigUint64Array([1_000_000n, 2_250_000n]);
    let throwInRange = false;
    const device = {
      addEventListener() {},
      createQuerySet(desc) {
        log.push(['createQuerySet', desc]);
        return { desc, destroy() { log.push(['destroyQuerySet']); } };
      },
      createBuffer(desc) {
        const b = {
          desc,
          async mapAsync(mode, offset, size) { log.push(['mapAsync', mode, offset, size]); },
          getMappedRange(offset, size) {
            log.push(['getMappedRange', offset, size]);
            if (throwInRange) throw Error('boom');
            return nextStamps.buffer.slice(0, size);
          },
          unmap() { log.push(['unmap']); },
          destroy() { log.push(['destroyBuffer', desc.usage]); },
        };
        log.push(['createBuffer', desc]);
        return b;
      },
      createCommandEncoder() {
        return {
          beginRenderPass(desc) {
            log.push(['beginRenderPass', desc.timestampWrites]);
            log.push(['targets', desc.colorAttachments, desc.colorAttachments.map((t) => [t.loadOp, ...t.clearValue])]);
            return { end() { log.push(['endPass']); } };
          },
          resolveQuerySet(qs, first, count, dst, offset) { log.push(['resolveQuerySet', first, count, offset]); },
          copyBufferToBuffer(src, srcOff, dst, dstOff, size) { log.push(['copyBufferToBuffer', srcOff, dstOff, size]); },
          finish() { return { cmd: true }; },
        };
      },
      queue: { submit(cmds) { log.push(['submit', cmds.length]); } },
    };
    const canvas = { getContext: () => ({ configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) }) };
    const host = new Host(device, canvas);
    host.enablePrices();
    // 1-pass command stream: pass(1 color target to screen 0, clear=1, rgba=0,0,0,1, depth=0) + end_pass()
    const words = new Uint32Array([12, 11, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0x3f800000, 0, 19, 0]);
    const stream = new Uint8Array(words.buffer);

    const ok = await host.runTimed(stream);
    assert.equal(ok.valid, true);
    assert.equal(ok.ms, 1.25);
    assert.equal(ok.drawn.passes, 1);
    assert.ok(log.some(([k, d]) => k === 'createQuerySet' && d.type === 'timestamp' && d.count === 2));
    assert.ok(log.some(([k, tw]) => k === 'beginRenderPass' && tw?.beginningOfPassWriteIndex === 0 && tw?.endOfPassWriteIndex === 1));
    assert.ok(log.some(([k, f, c]) => k === 'resolveQuerySet' && f === 0 && c === 2));
    assert.ok(log.some(([k, , , s]) => k === 'copyBufferToBuffer' && s === 16));
    assert.equal(log.filter(([k]) => k === 'unmap').length, 1);

    // Inverted timestamps rejected cleanly
    nextStamps = new BigUint64Array([5000n, 1000n]);
    const bad = await host.runTimed(stream);
    assert.equal(bad.valid, false);
    assert.equal(bad.ms, null);
    assert.match(bad.reason, /inverted/);
    assert.equal(log.filter(([k]) => k === 'unmap').length, 2);

    // unmap still runs when getMappedRange throws
    throwInRange = true;
    await assert.rejects(() => host.runTimed(stream), /boom/);
    assert.equal(log.filter(([k]) => k === 'unmap').length, 3);

    // clear() destroys querySet + resolveBuffer + readBuffer
    host.clear();
    assert.equal(log.filter(([k]) => k === 'destroyQuerySet').length, 1);
    assert.equal(log.filter(([k]) => k === 'destroyBuffer').length, 2);

    // Two pictures in flight, two passes each, with a gap between passes.
    throwInRange = false;
    nextStamps = new BigUint64Array([1_000_000n, 2_000_000n, 3_000_000n, 3_500_000n]);
    const pair = new Uint8Array([...stream, ...stream]), slots = [{}, {}];
    const pending = slots.map((slot) => host.runTimed(pair, null, slot));
    assert.notEqual(slots[0].timer.readBuffer, slots[1].timer.readBuffer);
    for (const t of await Promise.all(pending)) {
      assert.equal(t.span, 2.5);
      assert.equal(t.end, 3_500_000n);
      assert.equal(t.ms, 1.5);
      assert.deepEqual(t.peak, { pass: 1, timer: 0, ms: 1 });
      assert.deepEqual(t.traffic, { bufferBytes: 0, textures: 0, textureWrites: 0, mipWrites: 0, shaders: 0, pipelines: 0 });
      assert.deepEqual(t.groups, { 0: 1.5 });
    }
    const smaller = await host.runTimed(stream, null, slots[0]);
    assert.deepEqual(smaller.groups, { 0: 1 });
    assert.equal(log.filter(([k]) => k === 'createQuerySet').length, 3);
    nextStamps = new BigUint64Array([3_000_000n, 3_500_000n, 1_000_000n, 2_000_000n]);
    assert.equal((await host.runTimed(pair, null, slots[1])).valid, false);
    for (const slot of slots) host.freeTimer(slot);
    assert.equal(log.filter(([k]) => k === 'destroyQuerySet').length, 3);
    assert.equal(log.filter(([k]) => k === 'destroyBuffer').length, 6);
    const changed = words.slice();
    changed[7] = 0;
    changed[8] = 0x3f000000;
    host.run(stream);
    host.run(new Uint8Array(changed.buffer));
    const [first, last] = log.filter(([k]) => k === 'targets').slice(-2);
    assert.equal(first[1], last[1]);
    assert.deepEqual(first[2], [['clear', 0, 0, 0, 1]]);
    assert.deepEqual(last[2], [['load', 0.5, 0, 0, 1]]);
    assert.equal(last[1][0].view, null, 'the saved description does not keep the screen alive');
    assert.throws(() => host.run(new Uint8Array(Uint32Array.of(3, 3, 1, 0, 4).buffer)), /cut off/);
  } finally {
    if (prev.gpu) Object.defineProperty(globalThis, 'navigator', prev.gpu); else Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
    globalThis.GPUBufferUsage = prev.buf;
    globalThis.GPUTextureUsage = prev.tex;
    globalThis.GPUMapMode = prev.map;
  }
});

test('legacy lights-only orc_draw_stats reports hasStats false (items unavailable) while malformed items fails', async () => {
  const lightsOnly = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', '@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str("{\\"lights\\":{\\"selected\\":1,\\"total\\":1,\\"rejected\\":0,\\"prioritySelected\\":0,\\"priorityRejected\\":0,\\"cap\\":4}}"))\n}\n@export("orc_words")'));
  const bad = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', '@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str("{\\"items\\":[{\\"name\\":\\"\\",\\"buffers\\":[]}]}"))\n}\n@export("orc_words")'));
  try {
    const lo = await build(lightsOnly.at);
    assert.ok(lo.module, JSON.stringify(lo.problems));
    const loStage = await Stage.open(lightsOnly.at, lo.bytes, { width: 160, height: 100, seed: 1n, level: 'low', card: false, prices: true });
    try {
      const frozen = await loStage.do('freeze');
      assert.ok(frozen);
      assert.equal(frozen.hasStats, false, 'lights-only orc_draw_stats without items must report hasStats=false');
      assert.deepEqual(frozen.items, []);
    } finally { await loStage.close(); }

    const made = await build(bad.at);
    assert.ok(made.module, JSON.stringify(made.problems));
    const stage = await Stage.open(bad.at, made.bytes, { width: 160, height: 100, seed: 1n, level: 'low', card: false, prices: true });
    try {
      const frozen = await stage.do('freeze');
      assert.equal(frozen, null);
      const probs = await stage.problems();
      assert.match(JSON.stringify(probs), /orc_draw_stats\.items/);
    } finally { await stage.close(); }
  } finally { lightsOnly.end(); bad.end(); }
});

test('orc speed --prices propagates scene across both play resets, reports it in JSON/lines, refuses --scene with PLAY, and opens Stage with both prices and scene', async () => {
  // 1. CLI refusal: --prices + --scene + PLAY
  fs.mkdirSync(g.file('plays'), { recursive: true });
  fs.writeFileSync(g.file('plays/demo.play'), 'scene moved\nwait 10\nexpect state = playing\n');
  const bad = await g.orc('speed', '--prices', '--scene', 'moved', 'plays/demo.play', '--json');
  assert.equal(bad.code, 2);
  assert.match(JSON.stringify(bad.json), /a play says its own scene/);

  // 2. measurePrices with PLAY + scene forwards scene to BOTH begin() resets (length probe + midpoint rewind)
  const againCalls = [];
  let stepsDone = 0;
  const playStage = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'again') { againCalls.push(arg); stepsDone = 0; return true; }
      if (k === 'go') {
        const left = Math.max(0, 120 - stepsDone);
        const gone = Math.min(arg, left);
        stepsDone += gone;
        return { gone, over: stepsDone >= 120 };
      }
      if (k === 'freeze') return { step: stepsDone, passes: 4, draws: 5, instances: 5, triangles: 100, usedPipelines: 2, hasStats: false, items: [], parts: [], inactiveParts: [], markerErrors: [] };
      if (k === 'priceWarm') return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: 0, keptDraws: 5, errors: [] };
      if (k === 'priceRun') return { samples: [{ valid: true, ms: 5.0 }], drawn: { passes: 4, draws: 5 } };
      return true;
    },
  };
  const play = { seed: 7n, level: 2, scene: 'boss room', orders: [] };
  const pr = await measurePrices(playStage, { play, playName: 'plays/demo.play', asked: [], seed: 7n, level: 'high', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(pr.verdict, 'pass');
  assert.equal(pr.step, 60);
  assert.equal(pr.scene, 'boss room');
  assert.match(pr.lines[0], /scene boss room, play plays\/demo\.play/);
  assert.deepEqual(againCalls, [
    { seed: '7', level: 2, scene: 'boss room', orders: [] },
    { seed: '7', level: 2, scene: 'boss room', orders: [] },
  ]);

  // 3. measurePrices without PLAY + explicit scene reports scene in JSON and header
  stepsDone = 0;
  const sceneOnly = await measurePrices(playStage, { play: null, asked: [], seed: 3n, level: 'medium', scene: 'crowd', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(sceneOnly.verdict, 'pass');
  assert.equal(sceneOnly.scene, 'crowd');
  assert.match(sceneOnly.lines[0], /seed 3, scene crowd, at 1\.0s/);

  // 4. Real software Stage.open with both prices: true and scene: 'moved' starts in that scene and freezes cleanly
  const sg = game(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "scenes": ["moved"]');
    swap('game/game.blood', 'pub fn Game.step(mut g: Game, held: u32) {', 'pub fn Game.scene(mut g: Game, name: str) {\n    if name == "moved" { g.x = 2.0 ; g.before = 2.0 }\n}\npub fn Game.step(mut g: Game, held: u32) {');
    swap('game/web.blood', '@export("orc_free")', '@export("orc_scene")\npub fn c_scene(h: u64, name: [u8]) {\n    let g = std.hot.box_take<Game>(h)\n    if (try std.text.from_utf8_slice(name)) is .Ok(text) { g.scene(text.clone()) }\n    std.hot.box_put(h, move g)\n}\n@export("orc_free")');
  });
  try {
    const made = await build(sg.at);
    assert.ok(made.module, JSON.stringify(made.problems));
    const stage = await Stage.open(sg.at, made.bytes, { width: 160, height: 100, seed: 1n, level: 'low', scene: 'moved', card: false, prices: true });
    try {
      const seen = await stage.do('draw');
      assert.equal(seen?.numbers?.x, 2, 'Stage.open with prices + scene must activate the named scene');
      const frozen = await stage.do('freeze');
      assert.ok(frozen && frozen.passes >= 1);
      await stage.do('priceClear');
    } finally { await stage.close(); }
  } finally { sg.end(); }
});

test('streamBufferDraws sums nonzero draws across passes by slot-0 buffer, ignores vertexless pipelines and zero-instance draws', () => {
  // Pass 1: pipeline 1 (hasSlot0=true), buf 1000 -> drawIndexed(36, 2) + drawIndexed(36, 0) [ignored]; pipeline 2 (vertexless, slots=0) -> draw(3, 1) [ignored]
  // Pass 2 (e.g. shadow): pipeline 1, buf 1000 -> drawIndexed(36, 3); buf 1002 -> draw(12, 1)
  const words = new Uint32Array([
    12, 11, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0x3f800000, 0,
    13, 1, 1,
    15, 3, 0, 1000, 0,
    18, 5, 36, 2, 0, 0, 0,
    18, 5, 36, 0, 0, 0, 0,
    13, 1, 2,
    17, 4, 3, 1, 0, 0,
    19, 0,
    12, 11, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0x3f800000, 0,
    13, 1, 1,
    15, 3, 0, 1000, 0,
    18, 5, 36, 3, 0, 0, 0,
    15, 3, 0, 1002, 0,
    17, 4, 12, 1, 0, 0,
    19, 0,
  ]);
  const byBuf = streamBufferDraws(new Uint8Array(words.buffer), (pid) => pid === 1);
  assert.deepEqual(byBuf.get(1000), { draws: 2, instances: 5, triangles: 60 });
  assert.deepEqual(byBuf.get(1002), { draws: 1, instances: 1, triangles: 4 });
  assert.equal(byBuf.size, 2);
});

test('culling: >12 culled heavy items never crowd out a small visible item, partial groups use submitted counts, and shadow-only draws stay measured', async () => {
  // 1. Unit check: 13 culled heavy items (submittedDraws=0) + 1 small active item -> small item is ranked, measured, and gets 100% active coverage
  const culledItems = Array.from({ length: 13 }, (_, i) => ({
    name: `heavy_${i}.glb`, buffers: [2000 + i * 2], sceneInstances: 10, submittedDraws: 0, submittedInstances: 0, submittedTriangles: 0,
  }));
  const activeItem = { name: 'box', buffers: [1000], sceneInstances: 1, submittedDraws: 2, submittedInstances: 2, submittedTriangles: 24 };
  const cov = pickItems([...culledItems, activeItem], MAX_ITEMS);
  assert.equal(cov.total, 1);
  assert.equal(cov.culled, 13);
  assert.equal(cov.measured, 1);
  assert.equal(cov.label, 'all drawn');
  assert.equal(cov.triangleShare, 100);
  assert.deepEqual(cov.picked.map((x) => x.name), ['box']);

  const warmed = [];
  const culledStage = {
    stands: true,
    problems: async () => [],
    do: async (k, arg) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU', timestamps: true };
      if (k === 'go') return { gone: arg, over: false };
      if (k === 'freeze') return { step: 60, passes: 4, draws: 4, instances: 4, triangles: 40, usedPipelines: 2, hasStats: true, items: [...culledItems, activeItem], parts: [], inactiveParts: [], markerErrors: [] };
      if (k === 'priceWarm') {
        if (arg?.skipBuffers) warmed.push(arg.skipBuffers);
        return { ok: true, swappedPipelines: 0, swappedShaders: 0, skippedDraws: arg?.skipBuffers ? 2 : 0, keptDraws: arg?.skipBuffers ? 2 : 4, errors: [] };
      }
      if (k === 'priceRun') return { samples: [{ valid: true, ms: arg?.skipBuffers ? 7.5 : 10.0 }], drawn: { passes: 4, draws: 4 } };
      return true;
    },
  };
  const cr = await measurePrices(culledStage, { play: null, asked: [], seed: 1n, level: 'medium', size: '320x200', rounds: 3, reps: 1, pause: async () => {} });
  assert.equal(cr.verdict, 'pass');
  assert.deepEqual(warmed, [[1000]], 'only the active drawn item should be warmed/measured');
  assert.equal(cr.items.length, 1);
  assert.equal(cr.items[0].name, 'box');
  assert.equal(cr.items[0].submittedTriangles, 24);
  assert.equal(cr.items[0].submittedInstances, 2);
  assert.equal(cr.items[0].sceneInstances, 1);
  assert.equal(cr.itemsCoverage.measured, 1);
  assert.equal(cr.itemsCoverage.total, 1);
  assert.equal(cr.itemsCoverage.culled, 13);
  assert.equal(cr.itemsCoverage.label, 'all drawn');
  assert.equal(cr.itemsCoverage.triangleShare, 100);
  assert.match(cr.lines.join('\n'), /Items \(all 1 drawn, counts submitted across all passes; 13 culled\)/);

  // 2. Real software WebGPU kit/plain test: 13 off-camera non-casting heavy custom meshes + 1 small visible box
  //    + partially culled group of 6 cylinders (2 visible, 4 behind camera, casts: false)
  //    + 1 off-camera shadow-only ball behind the camera casting into the sun shadow map.
  const src = `namespace game
pub struct Play { t: f32 = 0.0 }
impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Culling Probe") }
    fn meshes(_level: u32) -> Vec<kit.Mesh> {
        let out: Vec<kit.Mesh> = []
        for _ in 0..13 { out.push(kit.ball_mesh(12)) }
        out
    }
    fn start(_seed: u64, _level: u32) -> Self { Play {} }
    fn step(mut g: Self, _i: kit.Input, mut _s: kit.Sound) { g.t += kit.STEP }
    fn draw(_g: Self, mut p: kit.Picture) {
        p.camera = kit.camera(kit.vec3(0.0, 3.0, 10.0), kit.vec3(0.0, 0.0, 0.0), 50.0)
        // Sun behind the camera shining forward onto the visible ground
        p.sun = kit.vec3(0.0, 0.6, 0.8)
        p.sun_color = kit.rgb(0xFFE4B5)
        // 13 heavy custom meshes far behind the camera, non-shadow-casting -> fully culled in every pass
        for i in 0..13u32 {
            p.add(kit.Thing { shape: .Own(i), at: kit.vec3(i.to_f32() * 2.0, 0.0, 40.0), size: kit.vec3(2.0, 2.0, 2.0), color: kit.rgb(0x888888), casts: false })
        }
        // 1 small visible box (ground) in front of the camera, non-casting
        p.add(kit.Thing { shape: .Box, at: kit.vec3(0.0, -0.5, 0.0), size: kit.vec3(12.0, 0.5, 12.0), color: kit.rgb(0x708060), casts: false })
        // Partial group: 6 cylinders (2 visible in front, 4 behind camera), non-casting
        p.add(kit.Thing { shape: .Cylinder, at: kit.vec3(-2.0, 1.0, 0.0), size: kit.vec3(0.8, 2.0, 0.8), color: kit.rgb(0x4E8A44), casts: false })
        p.add(kit.Thing { shape: .Cylinder, at: kit.vec3(2.0, 1.0, 0.0), size: kit.vec3(0.8, 2.0, 0.8), color: kit.rgb(0x4E8A44), casts: false })
        for k in 0..4u32 {
            p.add(kit.Thing { shape: .Cylinder, at: kit.vec3(k.to_f32() * 2.0, 1.0, 40.0), size: kit.vec3(0.8, 2.0, 0.8), color: kit.rgb(0x4E8A44), casts: false })
        }
        // Shadow-only off-camera ball: behind camera (z=13 > 10), casts into sun shadow map
        p.add(kit.Thing { shape: .Ball, at: kit.vec3(0.0, 2.0, 13.0), size: kit.vec3(2.0, 2.0, 2.0), color: kit.rgb(0xCC5533), casts: true })
    }
    fn state(_g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.number("t", g.t) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
}
`;
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-prices-cull-'));
  try {
    const mk = await create([at, '--from', 'space']);
    assert.equal(mk.verdict, 'pass', JSON.stringify(mk));
    const gameDir = path.join(at, 'game');
    for (const f of fs.readdirSync(gameDir)) if (f.endsWith('.blood') && f !== 'web.blood' && f !== 'package.blood') fs.rmSync(path.join(gameDir, f));
    fs.writeFileSync(path.join(gameDir, 'game.blood'), src);
    const made = await build(at);
    assert.ok(made.module, JSON.stringify(made.problems));

    // Low level: single main light pass (no depth prepass/mirror) + 1 sun shadow map pass -> exact pass/instance counts
    const stage = await Stage.open(at, made.bytes, { width: 320, height: 180, seed: 1n, level: 'low', card: false, prices: true });
    try {
      const frozen = await stage.do('freeze');
      assert.ok(frozen, JSON.stringify(await stage.problems()));
      assert.equal(frozen.hasStats, true);

      // All 13 heavy off-camera non-casting custom meshes are declared but have 0 submitted draws
      const shapes = frozen.items.filter((it) => it.name.startsWith('shape '));
      assert.equal(shapes.length, 13, `expected 13 custom meshes in draw_stats, got ${shapes.length}`);
      for (const s of shapes) {
        assert.equal(s.submittedDraws, 0, `${s.name} should be completely culled (0 submitted draws)`);
        assert.equal(s.submittedTriangles, 0);
      }

      // Visible box is active (1 draw, 1 instance, 12 triangles on low)
      const box = frozen.items.find((it) => it.name === 'box');
      assert.ok(box && box.submittedDraws === 1 && box.submittedInstances === 1 && box.submittedTriangles === 12, JSON.stringify(box));

      // Partial cylinder group: 6 declared in scene, only 2 submitted in main pass
      const cyl = frozen.items.find((it) => it.name === 'cylinder');
      assert.ok(cyl, 'cylinder item missing');
      assert.equal(cyl.sceneInstances, 6);
      assert.equal(cyl.submittedDraws, 1);
      assert.equal(cyl.submittedInstances, 2, 'partially culled group must report 2 submitted instances, not 6');
      assert.ok(cyl.submittedTriangles > 0 && cyl.submittedTriangles % 2 === 0);

      // Shadow-only off-camera ball: 0 camera instances, yet drawn in sun shadow pass!
      const ball = frozen.items.find((it) => it.name === 'ball');
      assert.ok(ball, 'shadow-only ball item missing');
      assert.equal(ball.sceneInstances, 1);
      assert.ok(ball.submittedDraws >= 1 && ball.submittedTriangles > 0, `shadow-only ball must have submitted shadow draws: ${JSON.stringify(ball)}`);
      const skipBall = await stage.do('priceWarm', { skipBuffers: ball.buffers });
      assert.ok(skipBall && skipBall.ok);
      assert.equal(skipBall.skippedDraws, ball.submittedDraws, 'skipping shadow-only ball must skip its exact shadow draws');
      assert.equal(skipBall.keptDraws + skipBall.skippedDraws, frozen.draws);

      // Ranking picks ONLY the 3 active items (box, cylinder, shadow-only ball) and excludes all 13 culled heavy shapes
      const picked = pickItems(frozen.items, MAX_ITEMS);
      assert.equal(picked.culled, 13);
      assert.equal(picked.total, 3);
      assert.equal(picked.measured, 3);
      assert.equal(picked.label, 'all drawn');
      assert.equal(picked.triangleShare, 100);
      assert.deepEqual(new Set(picked.picked.map((x) => x.name)), new Set(['box', 'cylinder', 'ball']));
    } finally { await stage.close(); }
  } finally { throwAway(at); }
});
