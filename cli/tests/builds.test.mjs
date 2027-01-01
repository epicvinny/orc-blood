// What one folder built is there for all others, and of several that ask at once one builds. Without Blood: what is built here are a few bytes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { WINDOWS, importable } from './windows.mjs';

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orc-builds-')));
after(() => fs.rmSync(home, { recursive: true, force: true }));
process.env.ORC_BUILDS = path.join(home, 'builds');
const { FOLDER, keep, once, taken } = await import('../lib/builds.mjs');
const A = 'a'.repeat(64), B = 'b'.repeat(64), bytes = Buffer.from('a module'), files = () => fs.readdirSync(FOLDER).filter((f) => f.endsWith('.wasm'));

test('a module is there for the same inputs and for no others', () => {
  assert.equal(taken(A), null, 'nothing was kept yet');
  keep(A, bytes);
  assert.ok(taken(A).equals(bytes));
  assert.equal(taken(B), null);
  keep(A, bytes);
  assert.equal(files().length, 1, 'once is enough');
});

test('one that was changed since is not taken, and goes', () => {
  const at = path.join(FOLDER, files()[0]);
  fs.writeFileSync(at, 'a nodule');
  assert.equal(taken(A), null);
  assert.ok(!fs.existsSync(at));
});

test('a link is not taken for one', { skip: WINDOWS && 'files can\'t be linked there without a special right' }, () => {
  keep(A, bytes);
  const at = path.join(FOLDER, files()[0]), apart = path.join(home, 'apart');
  fs.renameSync(at, apart);
  fs.symlinkSync(apart, at);
  assert.equal(taken(A), null);
  fs.rmSync(at);
});

/** Another process that asks for A. Its work takes `ms`, writes a line that it did, and gives what `gives` says. */
const asks = (ms, gives = '{ bytes: Buffer.from("a module") }') => {
  const code = `const { once, keep } = await import(${importable(path.join(import.meta.dirname, '../lib/builds.mjs'))}), fs = await import('node:fs');
    const r = await once('${A}', async () => { fs.appendFileSync(process.env.LOG, 'built\\n'); await new Promise((d) => setTimeout(d, ${ms})); const r = ${gives}; if (r.bytes) keep('${A}', r.bytes); return r; });
    console.log(r.problems ? 'no' : (r.known ? 'taken ' : 'built ') + r.bytes);`;
  const c = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LOG: path.join(home, 'log') }, stdio: ['ignore', 'pipe', 'inherit'] }), said = [];
  c.stdout.on('data', (d) => said.push(d));
  return { c, ends: new Promise((done) => { c.on('close', () => done(Buffer.concat(said).toString().trim())); }) };
};
const built = () => { try { return fs.readFileSync(path.join(home, 'log'), 'utf8').split('\n').length - 1; } catch { return 0; } }, anew = () => { fs.rmSync(path.join(home, 'log'), { force: true }); fs.rmSync(FOLDER, { recursive: true, force: true }); };
const until = async (is) => { for (const end = Date.now() + 20e3; !is(); await wait(20)) if (Date.now() > end) throw Error('it never came'); };

test('of six that ask at once one builds, and all have it', async () => {
  anew();
  const said = await Promise.all(Array.from({ length: 6 }, () => asks(700).ends));
  assert.equal(built(), 1);
  assert.deepEqual(said.sort(), ['built a module', ...Array(5).fill('taken a module')]);
  assert.deepEqual(fs.readdirSync(FOLDER).filter((f) => !f.endsWith('.wasm')), [], 'nothing else is left');
});

test('who waits goes on when the one who builds is ended, or fails', async () => {
  anew();
  const first = asks(60e3);
  await until(() => built() === 1);
  const second = asks(10);
  await wait(400);
  assert.equal(built(), 1, 'it waits');
  first.c.kill('SIGKILL');
  assert.equal(await second.ends, 'built a module');
  anew();
  const fails = asks(400, '{ problems: [1] }');
  await until(() => built() === 1);
  const then = asks(10);
  assert.equal(await fails.ends, 'no');
  assert.equal(await then.ends, 'built a module');
  assert.equal(built(), 2);
});

test('a mark of one that has been silent for long holds nobody up', async () => {
  anew();
  fs.mkdirSync(FOLDER, { recursive: true });
  const mark = path.join(FOLDER, `${A}.works`), long = new Date(Date.now() - 600e3);
  // the number of a program that runs: this one
  fs.writeFileSync(mark, `${process.pid} builds`);
  fs.utimesSync(mark, long, long);
  const r = await once(A, async () => ({ bytes }));
  assert.ok(r.bytes.equals(bytes) && !r.known);
  assert.ok(!fs.existsSync(mark));
});

test('without a place for them everybody builds', async () => {
  anew();
  fs.writeFileSync(FOLDER, 'a file where the folder should be');
  try { for (let i = 0; i < 2; i++) { const r = await once(A, async () => { keep(A, bytes); return { bytes }; }); assert.ok(r.bytes && !r.known); } } finally { fs.rmSync(FOLDER); }
});
