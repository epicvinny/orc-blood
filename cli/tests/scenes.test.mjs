// Named scenes across contract, plays, orc see, orc speed, orc check, orc open, and orc publish.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { judge, sceneRepro } from '../lib/check.mjs';
import { build } from '../lib/project.mjs';
import { measure } from '../lib/speed.mjs';
import { Stage } from '../lib/stage.mjs';
import { Game, readAbout } from '../web/game.js';
import { readPlay, writePlay } from '../web/play.js';
import { game, says } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs');
const running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); });

const until = async (what, long = 20000) => {
  for (const from = Date.now(); Date.now() - from < long;) {
    if (await what()) return true;
    await new Promise((r) => { setTimeout(r, 100); });
  }
  return false;
};

/** Patches the raw test fixture to define named scenes and export orc_scene. */
function withScenes({ scenes = ['moved', 'full bag', 'same'], trap = null, exportScene = true } = {}) {
  return ({ swap, write }) => {
    swap('game/game.blood', '"mouse": "none"', `"mouse": "none", "scenes": ${JSON.stringify(scenes)}`);
    swap('game/game.blood', '    pub over: u32 = 0\n', '    pub over: u32 = 0\n    pub trap_scene: bool = false\n');
    swap('game/game.blood', 'pub fn Game.step(mut g: Game, held: u32) {', `pub fn Game.scene(mut g: Game, name: str) {\n    if name == "moved" { g.x = 2.0 ; g.before = 2.0 }\n    if name == "full bag" { g.x = -1.5 ; g.before = -1.5 }\n    ${trap ? `if name == ${JSON.stringify(trap)} { g.trap_scene = true }\n` : ''}}\npub fn Game.step(mut g: Game, held: u32) {\n    if g.trap_scene { g.over = g.wants[7].len().to_u32() }`);
    if (exportScene) {
      swap('game/web.blood', '@export("orc_free")', '@export("orc_scene")\npub fn c_scene(h: u64, name: [u8]) {\n    let g = std.hot.box_take<Game>(h)\n    if (try std.text.from_utf8_slice(name)) is .Ok(text) { g.scene(text.clone()) }\n    std.hot.box_put(h, move g)\n}\n@export("orc_free")');
    }
    write('CREDITS.md', '# Credits\n\n## Who made this game\nTest author\n\n## What is by others\n- assets/colours.txt: test, CC0\n');
  };
}

async function startOpen(g, ...args) {
  const c = spawn(process.execPath, [ORC, 'open', ...args, '--no-browser', '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(c);
  let out = '', err = '';
  c.stderr.on('data', (d) => { err += d; });
  const over = new Promise((done) => { c.on('close', (code, signal) => { running.delete(c); done([code, signal]); }); });
  const first = await new Promise((done, fail) => {
    c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out)); } catch { /* wait */ } });
    over.then((r) => fail(Error(`orc open ended: ${r} ${out} ${err}`)));
  });
  return { first, url: first.url, said: () => err, end: (signal) => { interrupt(c, signal); return over; } };
}

test('readAbout validates scene names, count, spaces, #, and uniqueness', () => {
  const fake = (obj) => ({ text: () => JSON.stringify({ name: 'T', mouse: 'none', actions: [], ...obj }) });
  assert.deepEqual(readAbout(fake({ scenes: ['crowd', 'full bag', 'a'] })).scenes, ['crowd', 'full bag', 'a']);
  assert.equal(readAbout(fake({})).scenes, undefined);
  assert.throws(() => readAbout(fake({ scenes: 'crowd' })), /not a list/);
  assert.throws(() => readAbout(fake({ scenes: Array.from({ length: 33 }, (_, i) => `s${i}`) })), /33 scenes.*32/);
  for (const bad of ['', ' lead', 'trail ', 'two  spaces', 'a\tb', 'full\u00a0bag', 'wide\u2003space', 'has#hash', 'x'.repeat(65), 12]) {
    assert.throws(() => readAbout(fake({ scenes: [bad] })), /scene is called/, `bad scene ${JSON.stringify(bad)}`);
  }
  assert.throws(() => readAbout(fake({ scenes: ['boss', 'boss'] })), /two scenes are called/);
});

test('readPlay and writePlay keep scene alongside seed and level, including multi-word names', () => {
  const p = readPlay('seed 7\nlevel high\nscene full bag\nwait 10\nexpect state = playing\n');
  assert.deepEqual(p.wrong, []);
  assert.equal(p.seed, 7n);
  assert.equal(p.level, 2);
  assert.equal(p.scene, 'full bag');
  // Multiple spaces collapse to single space as words are joined.
  assert.equal(readPlay('scene  full   bag\nwait 1\n').scene, 'full bag');
  assert.equal(readPlay('wait 1\n').scene, null);
  assert.match(readPlay('scene\nwait 1\n').wrong[0].what, /which scene/);
  assert.match(readPlay('wait 1\nscene crowd\n').wrong[0].what, /comes too late/);
  assert.match(readPlay('scene a\nscene b\nwait 1\n').wrong[0].what, /stands there twice/);

  const stub = { about: { actions: [{ name: 'right', keys: [] }] } };
  const text = writePlay(stub, [{ held: 1, look: [0, 0], point: [0, 0], wheel: 0 }], { seed: 3n, level: 1, scene: 'full bag', title: 'Test', last: ['expect state = won'] });
  assert.match(text, /^# Test\nseed 3\nlevel medium\nscene full bag\nhold right 1\nexpect state = won\n$/);
  const plain = writePlay(stub, [{ held: 1, look: [0, 0], point: [0, 0], wheel: 0 }], { seed: 3n, level: 1, title: 'Test', last: ['expect state = won'] });
  assert.doesNotMatch(plain, /^scene /m);
});

test('Game errors cleanly for unknown scene or missing orc_scene, and old games work unchanged', async () => {
  const plain = game();
  const withListOnly = game(withScenes({ scenes: ['moved'], exportScene: false }));
  const full = game(withScenes({ scenes: ['moved', 'full bag'] }));
  try {
    const [mPlain, mNoExport, mFull] = await Promise.all([build(plain.at), build(withListOnly.at), build(full.at)]);
    assert.ok(mPlain.module && mNoExport.module && mFull.module);
    // Old game without scenes or orc_scene works identically.
    const g0 = new Game(mPlain.module);
    assert.equal(g0.scene, null);
    g0.free();
    assert.throws(() => new Game(mPlain.module, { scene: 'boss' }), (e) => /no scene called "boss"/.test(e.message) && /defines no scenes/.test(e.fix));
    // Game listing scenes without exporting orc_scene tells how to add it from upgrade.
    assert.throws(() => new Game(mNoExport.module, { scene: 'moved' }), (e) => /does not export orc_scene/.test(e.message) && /\.orc\/upgrade\/game\/web\.blood/.test(e.fix));
    // Unknown scene lists the scenes that exist.
    assert.throws(() => new Game(mFull.module, { scene: 'boss' }), (e) => /no scene called "boss"/.test(e.message) && /moved, full bag/.test(e.fix));
    // Valid scene starts there immediately.
    const g1 = new Game(mFull.module, { scene: 'full bag' });
    assert.equal(g1.scene, 'full bag');
    assert.equal(g1.numbers().x, -1.5);
    g1.free();
  } finally { plain.end(); withListOnly.end(); full.end(); }
});

test('orc play: scene in .play replays deterministically, --auto --scene --write round-trips, and --scene with play is refused', async () => {
  const g = game((o) => {
    withScenes({ scenes: ['moved', 'full bag'] })(o);
    o.write('plays/bag.play', 'scene full bag\nwait 2\nexpect x = -1.5\n');
  });
  try {
    const bag = await g.orc('play', 'plays/bag.play', '--json');
    assert.equal(bag.code, 0, JSON.stringify(bag.json));
    assert.equal(bag.json.plays[0].numbers.x, -1.5);

    // --auto --scene moved starts at x=2.0, so it wins in 16 steps (instead of 48 from x=0).
    const auto = await g.orc('play', '--auto', '--scene', 'moved', '--write', 'plays/from-moved.play', '--json');
    assert.equal(auto.code, 0, JSON.stringify(auto.json));
    assert.equal(auto.json.steps, 16);
    assert.equal(auto.json.scene, 'moved');
    const written = g.read('plays/from-moved.play').toString();
    assert.match(written, /^scene moved$/m);
    const replay = await g.orc('play', 'plays/from-moved.play', '--json');
    assert.equal(replay.code, 0, JSON.stringify(replay.json));
    assert.equal(replay.json.plays[0].steps, 16);
    assert.equal(replay.json.plays[0].numbers.state, 'won');

    // --scene with a play is refused on play, see, and speed.
    assert.equal((await g.orc('play', 'plays/bag.play', '--scene', 'moved', '--json')).code, 2);
    assert.equal((await g.orc('see', 'plays/bag.play', '--scene', 'moved', '--json')).code, 2);
    assert.equal((await g.orc('speed', 'plays/bag.play', '--scene', 'moved', '--json')).code, 2);
  } finally { g.end(); }
});

test('orc see supports --scene with multiple --at and --strip (again keeps scene)', async () => {
  const g = game((o) => {
    withScenes({ scenes: ['moved', 'full bag'] })(o);
    o.write('plays/moved.play', 'scene moved\nhold right 16\nexpect state = won\n');
  });
  try {
    const multi = await g.orc('see', '--scene', 'full bag', '--at', '0', '--at', '0.2s', '--size', '160x90', '--json');
    assert.equal(multi.code, 0, JSON.stringify(multi.json));
    assert.equal(multi.json.looks.length, 2);
    assert.equal(multi.json.looks[0].numbers.x, -1.5);
    assert.equal(multi.json.looks[1].numbers.x, -1.5);

    // --strip with a play calls `again` after measuring length: the second run must keep `scene moved`.
    const strip = await g.orc('see', 'plays/moved.play', '--strip', '3', '--size', '160x90', '--json');
    assert.equal(strip.code, 0, JSON.stringify(strip.json));
    assert.equal(strip.json.numbers.state, 'won');
    assert.equal(strip.json.step, 16);
  } finally { g.end(); }
});

test('orc speed measure forwards scene across resets and reports it', async () => {
  const calls = [];
  const stage = {
    stands: true,
    browser: { newBrowserCDPSession: async () => ({ send: async () => ({ processInfo: [{ cpuTime: 0 }] }) }) },
    problems: async () => [],
    do: async (k, ...a) => {
      if (k === 'card') return { fallback: false, name: 'Test GPU' };
      calls.push([k, ...a]);
      if (k === 'again') return true;
      if (k === 'go') return { gone: a[0], over: false };
      if (k === 'draw') return true;
      if (k === 'pace') return { pictures: 120, seconds: 1, between: [8], own: [1], steps: 400, over: false };
      return null;
    },
  };
  const out = await measure(stage, { play: null, asked: [60, 120], least: null, seed: 5n, level: 'medium', scene: 'crowd', size: '320x200', quiet: async () => null, pause: async () => {} });
  assert.equal(out.verdict, 'pass');
  assert.equal(out.scene, 'crowd');
  assert.match(out.lines[0], /scene crowd/);
  assert.deepEqual(calls.filter(([k]) => k === 'again'), [['again', { seed: '5', level: 1, scene: 'crowd' }]]);
});

test('orc check runs every scene, flags an unchanged scene with LOOK, and keeps checking scenes and checkpoints after a trapping scene', async () => {
  const g = game(withScenes({ scenes: ['moved', 'same'] }));
  const broken = game((o) => {
    withScenes({ scenes: ['moved', 'broken', 'full bag'], trap: 'broken' })(o);
    o.write('plays/kept-cp.play', 'scene moved\nhold right 16\nsee end\nexpect state = won\n');
  });
  try {
    const ok = await g.orc('check', '--json');
    assert.equal(ok.code, 0, JSON.stringify(ok.json.problems));
    assert.ok(ok.json.checks.some((c) => c.name === 'scenes' && c.ok && /2 scenes/.test(c.what)), JSON.stringify(ok.json.checks));
    const look = (ok.json.hints ?? []).find((h) => h.where === 'scene "same"');
    assert.ok(look && /the scene same is the same as the beginning/.test(look.what), JSON.stringify(ok.json.hints));
    assert.ok(!(ok.json.hints ?? []).some((h) => h.where === 'scene "moved"'), 'a scene that differs gets no LOOK');

    assert.equal((await broken.orc('play', 'kept-cp')).code, 0);
    const fail = await broken.orc('check', '--json');
    assert.equal(fail.code, 1, JSON.stringify(fail.json));
    assert.ok(fail.json.checks.some((c) => c.name === 'scenes' && !c.ok && /3 scenes/.test(c.what)), JSON.stringify(fail.json.checks));
    assert.ok(fail.json.checks.some((c) => c.name === 'checkpoints' && c.ok && /1 render checkpoint/.test(c.what)), JSON.stringify(fail.json.checks));
    assert.ok(says(fail.json, /scene "broken"/, /orc_step: an index past the end of a list/), JSON.stringify(fail.json.problems));
    assert.ok(!fail.json.problems.some((p) => /scene "full bag"/.test(p.where ?? '')), 'scenes after the trap still run and pass');
  } finally { g.end(); broken.end(); }
});

test('many scenes are shared out between two browsers, told in their order, and all of them are seen when the second one doesn\'t come', async () => {
  const same = ['one', 'two', 'three', 'four', 'five', 'six'], scenes = ['moved', 'one', 'broken', 'two', 'three', 'full bag', 'four', 'five', 'six'], g = game(withScenes({ scenes, trap: 'broken' }));
  try {
    for (const comes of [true, false]) {
      const seen = [];
      let opened = 0;
      const { answer } = await judge(g.at, false, false, { again: true, openStage: async (...a) => {
        const which = ++opened;
        if (!comes && which === 1) throw Error('this browser is gone');
        const s = await Stage.open(...a), reset = s.reset.bind(s);
        s.reset = (play) => { seen.push([which, play.scene]); return reset(play); };
        return s;
      } });
      assert.equal(opened, 2);
      assert.deepEqual(seen.map(([, name]) => name).sort(), [...scenes].sort(), 'each scene once');
      assert.equal(new Set(seen.map(([which]) => which)).size, comes ? 2 : 1);
      assert.deepEqual(answer.problems.map((p) => p.where), ['scene "broken"'], JSON.stringify(answer.problems));
      assert.deepEqual(answer.hints.filter((h) => /the same as the beginning/.test(h.what)).map((h) => h.where), same.map((n) => `scene "${n}"`));
      assert.match(answer.checks.find((c) => c.name === 'scenes').what, /^9 scenes begun/);
    }
  } finally { g.end(); }
});

test('sceneRepro formats safe --scene commands for simple/leading-dash names and avoids pasteable commands for tricky shell chars', async () => {
  assert.equal(sceneRepro('boss'), 'Reproduce with: orc see --scene boss');
  assert.equal(sceneRepro('--intro'), 'Reproduce with: orc see --scene=--intro');
  assert.equal(sceneRepro('@boss'), 'Reproduce with: orc see --scene "@boss"');
  assert.equal(sceneRepro('full bag'), 'Reproduce with: orc see --scene "full bag"');
  assert.equal(sceneRepro('--big boss'), 'Reproduce with: orc see --scene="--big boss"');
  for (const tricky of ['boss "2"', 'a\\b', '$home', '`id`', "a'b", 'a;rm']) {
    const line = sceneRepro(tricky);
    assert.ok(!line.includes('Reproduce with:'), `tricky scene ${tricky} must not emit pasteable command: ${line}`);
    assert.ok(line.includes(JSON.stringify(tricky)), line);
  }
  // End-to-end orc check repro with --intro and a quoted scene name
  const special = game(withScenes({ scenes: ['--intro', 'boss "2"'], trap: '--intro' }));
  try {
    // Also make 'boss "2"' trap so both failing repro lines are checked end to end
    const src = special.read('game/game.blood').toString().replace('name == "--intro"', 'name == "--intro" || name == "boss \\"2\\""');
    fs.writeFileSync(special.file('game/game.blood'), src);
    const res = await special.orc('check', '--json');
    assert.equal(res.code, 1);
    const dash = says(res.json, /scene "--intro"/, /orc_step/);
    const q = says(res.json, /scene "boss "2""/, /orc_step/);
    assert.ok(dash && dash.fix.includes('Reproduce with: orc see --scene=--intro'), JSON.stringify(res.json.problems));
    assert.ok(q && !q.fix.includes('Reproduce with:') && q.fix.includes('Reproduce by passing scene'), JSON.stringify(res.json.problems));
  } finally { special.end(); }
});

test('orc open serves --scene, shows named scenes on reload after rename, and never parses HTML from ?scene=', async () => {
  const g = game(withScenes({ scenes: ['moved', 'full bag'] }));
  const browser = await launch();
  const o = await startOpen(g, '--scene', 'moved');
  try {
    assert.match(o.url, /\?scene=moved$/);
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await page.goto(o.url);
    assert.ok(await until(async () => /place 2\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'starts in scene moved');

    // Renaming "moved" -> "shifted" while open reloads into the clear error message naming available scenes, not a blank page.
    fs.writeFileSync(g.file('game/game.blood'), g.read('game/game.blood').toString().replace('"moved"', '"shifted"'));
    assert.ok(await until(async () => /no scene called "moved"/.test(await page.locator('#stop').innerText().catch(() => '')) && /shifted, full bag/.test(await page.locator('#stop').innerText().catch(() => ''))), o.said());

    // HTML in ?scene= is shown as plain text, never injected as markup.
    await page.goto(`${o.url.split('?')[0]}?scene=${encodeURIComponent('<b>xss</b>')}`);
    assert.ok(await until(async () => /<b>xss<\/b>/.test(await page.locator('#stop').innerText().catch(() => ''))));
    assert.equal(await page.locator('#stop b').count(), 0);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a scene after others is the same picture as on a page of its own, and the card makes nothing twice', async () => {
  const g = game(withScenes()), alone = async (scene) => { const s = await Stage.open(g.at, wasm, { width: 320, height: 180, scene }); try { await s.do('go', 20); await s.do('draw'); return { png: await s.bare(), made: (await s.ask(async () => (await window.orc).snapshot())).made }; } finally { await s.close(); } };
  const { bytes: wasm, problems } = await build(g.at);
  assert.deepEqual(problems, []);
  try {
    const moved = await alone('moved'), plain = await alone(null), stage = await Stage.open(g.at, wasm, { width: 320, height: 180 });
    try {
      for (const [scene, one] of [[null, plain], ['moved', moved], [null, plain], ['moved', moved]]) {
        assert.ok(await stage.reset({ seed: '1', level: 1, scene }));
        await stage.do('go', 20);
        await stage.do('draw');
        assert.ok((await stage.bare()).equals(one.png), `${scene}`);
        assert.equal((await stage.ask(async () => (await window.orc).snapshot())).made, one.made);
      }
      assert.deepEqual(await stage.problems(), []);
      assert.ok(plain.made > 0 && !plain.png.equals(moved.png));
    } finally { await stage.close(); }
  } finally { g.end(); }
});

test('published folder and --one-file pages ignore ?scene=', async () => {
  const g = game(withScenes({ scenes: ['moved'] }));
  const browser = await launch();
  let server = null;
  try {
    const pub = await g.orc('publish', '--json');
    assert.equal(pub.code, 0, JSON.stringify(pub.json.problems));
    const one = await g.orc('publish', '--one-file', '--json');
    assert.equal(one.code, 0, JSON.stringify(one.json.problems));

    // Serve published folder and open with ?scene=moved: it must start at x=0, not x=2.
    const dir = g.file('publish');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.txt': 'text/plain' };
    server = http.createServer((q, a) => {
      const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1) || 'index.html';
      const at = path.join(dir, name);
      if (!fs.existsSync(at) || !fs.statSync(at).isFile()) { a.writeHead(404).end(); return; }
      a.writeHead(200, { 'content-type': types[path.extname(name)] ?? 'application/octet-stream' }).end(fs.readFileSync(at));
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${server.address().port}/?scene=moved`;

    const p1 = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await p1.goto(url);
    assert.ok(await until(async () => /place 0\b/.test(await p1.locator('#words').innerText().catch(() => ''))), 'folder publish ignores ?scene=moved');
    assert.equal(await p1.locator('#stop').isVisible(), false);

    // Even ?tool&scene=moved on a published page ignores ?scene= because meta[name="orc-dev"] is absent.
    const pTool = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await pTool.goto(`http://127.0.0.1:${server.address().port}/?tool&scene=moved`);
    const toolDraw = await pTool.evaluate(async () => { const o = await window.orc; return o.ok ? (await o.draw()).ok : null; });
    assert.equal(toolDraw?.numbers?.x, 0, 'published ?tool&scene=moved still ignores scene');

    // Also test --one-file opened with ?scene=moved.
    const p2 = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await p2.goto(`file://${g.file('publish.html')}?scene=moved`);
    assert.ok(await until(async () => /place 0\b/.test(await p2.locator('#words').innerText().catch(() => ''))), 'one-file publish ignores ?scene=moved');
    assert.equal(await p2.locator('#stop').isVisible(), false);
  } finally {
    server?.close();
    await browser.close();
    g.end();
  }
});

test('named scenes neither load nor overwrite a saved game on the live page', async () => {
  const g = game((o) => {
    withScenes({ scenes: ['moved'] })(o);
    o.swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "saves": "scene-save"');
    o.swap('game/web.blood', '@export("orc_free")',
      '@export("orc_save")\npub fn c_save(_h: u64, mut out: [u8]) -> u32 {\n'
      + '    let bytes = std.bytes.of_str("orc-save 1 1\\nx 20\\nend 1\\n")\n'
      + '    if bytes.len() <= out.len() { for i in 0..bytes.len() { out[i] = bytes[i] } }\n'
      + '    bytes.len().to_u32()\n}\n'
      + '@export("orc_load")\npub fn c_load(h: u64, _data: [u8]) -> u32 {\n'
      + '    let g = std.hot.box_take<Game>(h)\n'
      + '    g.x = 7.0 ; g.before = 7.0\n'
      + '    std.hot.box_put(h, move g)\n'
      + '    1\n}\n'
      + '@export("orc_free")');
  });
  const browser = await launch();
  const o = await startOpen(g, '--scene', 'moved');
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    const originUrl = o.url.split('?')[0];
    await page.goto(originUrl);
    await page.evaluate(() => { localStorage.setItem('orc save scene-save', 'orc-save 1 1\nx 70\nend 1\n'); });
    // Opening with ?scene=moved must ignore the stored save (x=2, not x=7) and leave localStorage untouched.
    await page.goto(o.url);
    assert.ok(await until(async () => /place 2\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'scene skips stored save');
    await new Promise((r) => setTimeout(r, 1200));
    const kept = await page.evaluate(() => localStorage.getItem('orc save scene-save'));
    assert.equal(kept, 'orc-save 1 1\nx 70\nend 1\n', 'scene never overwrites stored save');
    // Opening without ?scene= still loads the stored save (x=7).
    await page.goto(originUrl);
    assert.ok(await until(async () => /place 7\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'normal page loads stored save');
  } finally { await browser.close(); await o.end(); g.end(); }
});
