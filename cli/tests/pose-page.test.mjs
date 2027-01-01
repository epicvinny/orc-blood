// The page of orc pose that stays open: what it lists, which figure a movement goes on, and that it takes anew what changed, and only that.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { figureFor, listOf, where, workshop } from '../lib/pose-page.mjs';
import { NOWHERE } from '../studio/space.js';
import { game } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); });
const until = async (what, long = 30000) => { for (const from = Date.now(); Date.now() - from < long;) { const r = await what(); if (r) return r; await wait(40); } return null; };

/** A .glb of two joints, hips at `high` and a neck over them, with these clips, in which the hips go down by `deep`. `skin`: it is a figure and not only movements. */
function glb({ high = 1, clips = ['Rise'], deep = 0.3, skin = true, names = ['hips', 'neck'] } = {}) {
  const floats = [0, 1, /* times */ ...clips.flatMap(() => [0, high - deep, 0, 0, high, 0]), /* corners */ -0.1, 0, 0, 0.1, 0, 0, 0, high, 0], bin = Buffer.from(Float32Array.from(floats).buffer), corners = 8 + clips.length * 24;
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: skin ? [0, 2] : [0] }],
    nodes: [{ name: names[0], translation: [0, high, 0], children: [1] }, { name: names[1], translation: [0, high * 0.6, 0] }, ...(skin ? [{ name: 'body', mesh: 0, skin: 0 }] : [])],
    ...(skin && { skins: [{ joints: [0, 1] }], meshes: [{ primitives: [{ attributes: { POSITION: clips.length + 1 } }] }] }),
    animations: clips.map((name, i) => ({ name, samplers: [{ input: 0, output: i + 1 }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] })),
    accessors: [{ bufferView: 0, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] }, ...clips.map((_, i) => ({ bufferView: 1, byteOffset: i * 24, componentType: 5126, count: 2, type: 'VEC3' })), { bufferView: 2, componentType: 5126, count: 3, type: 'VEC3', min: [-0.1, 0, 0], max: [0.1, high, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: clips.length * 24 }, { buffer: 0, byteOffset: corners, byteLength: 36 }], buffers: [{ byteLength: bin.length }],
  };
  const text = Buffer.from(JSON.stringify(json)), pad = Buffer.alloc((4 - text.length % 4) % 4, 32), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + pad.length + bin.length, 8); head.writeUInt32LE(text.length + pad.length, 12); head.write('JSON', 16, 'latin1');
  mid.writeUInt32LE(bin.length, 0); mid.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head, text, pad, mid, bin]);
}

test('all plays, figures and movements are listed, and each movement goes on the figure it was made for', () => {
  const g = game(({ write }) => {
    write('assets/tall.glb', glb({ high: 1.1, clips: ['Walk', 'Run'] }));
    write('assets/small.glb', glb({ high: 0.6, clips: ['Sit'] }));
    write('assets/bird.glb', glb({ names: ['wing', 'beak'], clips: ['Fly'] }));
    write('assets/small_moves.glb', glb({ high: 0.62, skin: false, clips: ['Hop', 'Fall'] }));
    write('assets/broken.glb', Buffer.from('glTF nothing of it'));
  });
  try {
    const l = listOf(g.at), by = Object.fromEntries(l.files.map((f) => [f.file, f]));
    assert.deepEqual(Object.keys(by).sort(), ['bird.glb', 'small.glb', 'small_moves.glb', 'tall.glb']);
    assert.deepEqual([by['small_moves.glb'].on, by['small_moves.glb'].clips, by['tall.glb'].on], ['small.glb', ['Hop', 'Fall'], 'tall.glb']);
    assert.ok(l.plays.includes('win') && l.figures.length === 3 && l.marks.length === 0);
    // nobody has such joints
    assert.equal(figureFor({ nodes: [{ name: 'wheel' }] }, [{ file: 'tall.glb', size: 1, json: { nodes: [{ name: 'hips' }] } }]), null);
  } finally { g.end(); }
});

const put = (g, name, bytes) => fs.writeFileSync(path.join(g.at, name), bytes);
/** What `take` gives for one figure without a model, that stands at `x`. */
const stands = (x) => ({ models: new Map(), notes: [], title: 'somebody', making: null, taken: { first: 0, there: [], all: [{ about: { file: null, label: 'somebody', nodes: [{ name: 'hips', parent: -1 }], roles: { hips: 0 }, bony: [false], person: false, tall: 1.8, stands: 1 }, steps: [{ world: NOWHERE, feet: [x, 0, 0], yaw: 0, size: 1, legs: null, clip: null, joints: Float32Array.from(NOWHERE), held: [] }] }] } });
const ask = (url, headers = {}) => new Promise((done, fail) => { http.get(url, { headers }, (r) => { const all = []; r.on('data', (d) => all.push(d)); r.on('end', () => done({ status: r.statusCode, bytes: Buffer.concat(all), json: () => JSON.parse(Buffer.concat(all)) })); }).on('error', fail); });

test('what changed is taken anew once, what did not stays, and what fails leaves the last one', async () => {
  const g = game(({ write }) => { write('assets/a.glb', glb()); write('assets/b.glb', glb()); });
  let times = 0, wrong = null;
  const w = await workshop({ game: g.at, first: null, take: async () => { times += 1; if (wrong) throw Error(wrong); return stands(times); } });
  const get = (q) => ask(where(w.server, q)), x = async (q) => { const b = (await get(`take.bin?${q}`)).bytes; return b.readFloatLE(13 * 4); }, id = 'clip=a.glb%3ARise';
  try {
    assert.equal((await get(`take.json?${id}`)).json().v, 1);
    assert.deepEqual([await x(id), times], [1, 1]);
    // nothing of it, and nothing at all
    put(g, 'assets/b.glb', glb({ deep: 0.1 }));
    await wait(700);
    assert.equal((await get(`now.json?${id}`)).json().v, 1);
    await wait(100);
    assert.deepEqual([(await get(`now.json?${id}`)).json().v, times], [1, 1]);
    put(g, 'assets/a.glb', glb({ deep: 0.2 }));
    assert.ok(await until(async () => (await get(`now.json?${id}`)).json().v === 2));
    const now = (await get(`take.json?${id}&before`)).json();
    assert.deepEqual([now.hasBefore, now.figures.length, now.figures[1].label, now.figures[1].set, await x(id)], [true, 2, 'before', 1, 2]);
    // a file that is only half there
    wrong = 'half a file';
    put(g, 'assets/a.glb', glb({ deep: 0.25 }));
    const fault = await until(async () => { const n = (await get(`now.json?${id}`)).json(); return n.wrong && !n.busy && n; });
    assert.deepEqual([fault.wrong.what, fault.v, await x(id)], ['half a file', 2, 2]);
    wrong = null;
    put(g, 'assets/a.glb', glb({ deep: 0.3 }));
    assert.ok(await until(async () => { const n = (await get(`now.json?${id}`)).json(); return n.v === 3 && !n.wrong; }));
    // only its own page may ask
    assert.equal((await ask(where(w.server, 'list.json'), { 'sec-fetch-site': 'cross-site' })).status, 404);
    assert.equal((await ask(where(w.server, 'list.json'), { host: 'elsewhere.example' })).status, 404);
    assert.equal((await get('../lib/pose.mjs')).status, 404);
    assert.equal((await get('list.json')).json().files.length, 2);
  } finally { w.end(); g.end(); }
});

test('in a browser: a movement is chosen, seen from all sides, and seen again at the same step when its file changes', async () => {
  const g = game(({ write }) => write('assets/man.glb', glb({ clips: ['Rise', 'Bow'] }))), c = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'pose', '--open', '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(c);
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  const url = await until(() => /"url": "([^"]+)"/.exec(out)?.[1]);
  assert.ok(url, out);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 700 } }), wrong = [], says = () => page.textContent('#says');
    page.on('pageerror', (e) => wrong.push(e.message));
    await page.goto(`${url}&software#clip=man.glb%3ABow`);
    assert.ok(await until(async () => (await page.textContent('#title')) === 'man.glb Bow' && /^(taken \d|as in)/.test(await says())), await page.textContent('#stage'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.fill('#find', 'rise');
    assert.equal(await page.locator('#list details:not([hidden]) button:not([hidden])').count(), 1);
    await page.keyboard.press('Escape');
    const step = () => page.evaluate(() => window.pose.state.i);
    assert.equal(await step(), 2);
    fs.writeFileSync(path.join(g.at, 'assets/man.glb'), glb({ clips: ['Rise', 'Bow'], deep: 0.5 }));
    assert.ok(await until(async () => (await page.locator('#keys button:visible').allTextContents()).some((t) => t.startsWith('as it was before'))));
    assert.equal(await step(), 2);
    assert.deepEqual(wrong, []);
  } finally { await browser.close(); interrupt(c, 'SIGINT'); g.end(); }
});
