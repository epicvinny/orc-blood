// When orc takes a game's last build, and when it builds. Needs what `orc doctor --install` brings, but no browser.
// The tools are links in a folder of its own, so that nothing here writes into the real one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { WINDOWS, importable, link } from './windows.mjs';

// Asked in another process: once tools.mjs is loaded here, its ORC_HOME stays.
const tools = execFileSync(process.execPath, ['--input-type=module', '-e', `console.log((await import(${importable(path.join(import.meta.dirname, '../lib/tools.mjs'))})).HOME)`], { encoding: 'utf8' }).trim();
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orc-build-home-')));
after(() => fs.rmSync(home, { recursive: true, force: true }));
for (const f of fs.readdirSync(tools)) if (/^(blood-\d|llvm-|packages$)/.test(f)) link(path.join(tools, f), path.join(home, f));
process.env.ORC_HOME = home;
process.env.ORC_CACHE_GB = 'off';
const { game } = await import('./kit.mjs'), { build, sum } = await import('../lib/project.mjs'), { Game } = await import('../web/game.js'), { FOLDER } = await import('../lib/builds.mjs'), { folderOf } = await import('../lib/tools.mjs');
assert.ok(folderOf('blood').startsWith(home) && FOLDER.startsWith(home), 'these tests must never reach the real folder');

const OTHER = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);      // a module, but no game
const its = game(), wasm = its.file('.orc/game.wasm'), web = its.read('game/web.blood').toString(), kept = () => fs.readdirSync(FOLDER).filter((f) => f.endsWith('.wasm')).sort();
after(() => its.end());
const good = await build(its.at);
assert.deepEqual(good.problems, []);
/** Whether the next build is made by Blood. Either way the same game must come out. */
async function builds(more, at = its) {
  const r = await build(at.at, more);
  assert.deepEqual(r.problems, []);
  assert.ok(r.bytes.equals(good.bytes) && fs.readFileSync(at.file('.orc/game.wasm')).equals(good.bytes), 'the same game');
  return !r.known;
}

test('what was built is taken only as orc itself kept it', async () => {
  assert.equal(await builds(), false, 'nothing changed');
  // whatever lies in the game's folder is not asked
  for (const other of [OTHER, null]) { if (other) fs.writeFileSync(wasm, other); else fs.rmSync(wasm); assert.equal(await builds(), false, 'the right one comes back'); }
  const [name] = kept(), file = path.join(FOLDER, name), cut = Buffer.from(good.bytes);
  cut[cut.length - 1] ^= 1;
  for (const wrong of [cut, OTHER, '']) { fs.writeFileSync(file, wrong); assert.equal(await builds(), true, 'another one under its name'); assert.deepEqual(kept(), [name]); }
  assert.equal(await builds({ anew: true }), true, 'when it is asked for, as orc publish does');
  assert.equal(await builds(), false);
});

test('another folder with the same files has it at once, and with one letter more builds its own', async () => {
  const other = game(), file = other.file('game/web.blood');
  try {
    assert.equal(await builds({}, other), false);
    fs.appendFileSync(file, '// more\n');
    const was = kept().length, r = await build(other.at);
    assert.deepEqual([r.problems, r.known, kept().length], [[], undefined, was + 1]);
    // and back
    fs.writeFileSync(file, web);
    assert.equal(await builds({}, other), false);
  } finally { other.end(); }
});

test('what is built for looking and trying is the same game, and the full one is taken where it is there', async () => {
  const other = game(), file = other.file('game/web.blood'), plays = (r) => {
    const g = new Game(r.module, { seed: 7 }), out = [];
    for (let i = 0; i < 90; i++) { g.step({ held: i % 3, look: [0, 0], point: [0, 0], wheel: 0 }); out.push(g.numbersText(), sum(g.draw(640, 360, 1))); }
    return out;
  };
  try {
    assert.ok((await build(other.at, { quick: true })).bytes.equals(good.bytes), 'the full one is there');
    fs.appendFileSync(file, `// ${process.pid} ${Date.now()}\n`);
    const quick = await build(other.at, { quick: true }), again = await build(other.at, { quick: true }), full = await build(other.at);
    assert.deepEqual([quick.problems, quick.known, again.known, full.known], [[], undefined, true, undefined]);
    assert.ok(again.bytes.equals(quick.bytes) && !full.bytes.equals(quick.bytes));
    assert.deepEqual(plays(quick), plays(full));
    assert.ok((await build(other.at, { quick: true })).bytes.equals(full.bytes));
  } finally { other.end(); }
});

test('links are never taken for the game', { skip: WINDOWS && 'files can\'t be linked there without a special right' }, async () => {
  const apart = path.join(home, 'apart');
  fs.mkdirSync(apart);
  // the finished file
  fs.renameSync(wasm, path.join(apart, 'game.wasm'));
  fs.symlinkSync(path.join(apart, 'game.wasm'), wasm);
  await builds();
  assert.ok(fs.lstatSync(wasm).isFile());
  // what was kept of it
  const own = path.join(FOLDER, kept()[0]);
  fs.renameSync(own, path.join(apart, 'kept'));
  fs.symlinkSync(path.join(apart, 'kept'), own);
  assert.equal(await builds(), true);
  fs.rmSync(own);
  await builds();
  // what the game is made of
  for (const f of ['workspace.blood', 'package.lock', 'game/web.blood']) {
    if (!fs.existsSync(its.file(f))) continue;
    fs.renameSync(its.file(f), path.join(apart, 'file'));
    fs.symlinkSync(path.join(apart, 'file'), its.file(f));
    try {
      // Blood itself refuses some of them. Where it doesn't, it has to build each time.
      for (let i = 0; i < 2; i++) { const r = await build(its.at); if (r.problems.length) assert.match(JSON.stringify(r.problems), /symbolic link/, f); else assert.ok(!r.known, f); }
    } finally { fs.rmSync(its.file(f)); fs.renameSync(path.join(apart, 'file'), its.file(f)); }
  }
  // the folder itself: nothing is written behind it
  await builds();
  fs.renameSync(its.file('.orc'), path.join(apart, 'orc'));
  fs.symlinkSync(path.join(apart, 'orc'), its.file('.orc'));
  const before = fs.readdirSync(path.join(apart, 'orc')).sort();
  try {
    await assert.rejects(build(its.at), /\.orc is a link/);
    assert.deepEqual(fs.readdirSync(path.join(apart, 'orc')).sort(), before);
  } finally { fs.rmSync(its.file('.orc')); fs.renameSync(path.join(apart, 'orc'), its.file('.orc')); }
});

test('a build that fails is not remembered', async () => {
  await builds();
  const right = kept();
  try {
    fs.writeFileSync(its.file('game/web.blood'), `${web}\nthis is no Blood\n`);
    for (let i = 0; i < 2; i++) assert.ok((await build(its.at)).problems.length);
    assert.deepEqual(kept(), right);
    // it builds, and lacks what every game has
    fs.writeFileSync(its.file('game/web.blood'), web.replace('@export("orc_numbers")', '@export("orc_nombers")'));
    for (let i = 0; i < 2; i++) assert.match(JSON.stringify((await build(its.at)).problems), /orc_numbers/);
    assert.deepEqual(kept(), right);
  } finally { fs.writeFileSync(its.file('game/web.blood'), web); }
  assert.equal(await builds(), false);
});

test('other tools or settings build anew, and broken tools are told at once', { skip: WINDOWS && 'the tools are links' }, async () => {
  await builds();
  process.env.BLOOD_JOBS = process.env.BLOOD_JOBS === '1' ? '2' : '1';
  assert.equal(await builds(), false, 'how many work on it changes nothing in it');
  // the same llvm, with one word more in its stamp, and then one that is another version
  const at = folderOf('llvm'), real = fs.realpathSync(at), stamp = JSON.parse(fs.readFileSync(path.join(real, '.orc.json'), 'utf8'));
  fs.rmSync(at);
  fs.mkdirSync(at);
  try {
    for (const f of fs.readdirSync(real)) if (f !== '.orc.json') fs.symlinkSync(path.join(real, f), path.join(at, f));
    fs.writeFileSync(path.join(at, '.orc.json'), JSON.stringify({ ...stamp, note: 'again' }));
    assert.equal(await builds(), true, 'another stamp');
    fs.writeFileSync(path.join(at, '.orc.json'), JSON.stringify({ ...stamp, sha: '0' }));
    await assert.rejects(build(its.at), /is another version/);
  } finally { fs.rmSync(at, { recursive: true }); fs.symlinkSync(real, at); }
});

test('without a place to keep anything it builds as ever', async () => {
  fs.renameSync(FOLDER, `${FOLDER}-aside`);
  fs.writeFileSync(FOLDER, 'a file where the folder should be');
  try { assert.equal(await builds(), true); assert.equal(await builds(), true); } finally { fs.rmSync(FOLDER); fs.renameSync(`${FOLDER}-aside`, FOLDER); }
});
