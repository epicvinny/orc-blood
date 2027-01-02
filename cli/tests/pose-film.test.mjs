// orc pose --film: a figure beside a film of somebody else, both at the same moment.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { following } from '../studio/film.js';
import { launch } from '../lib/browser.mjs';
import { filmAsked } from '../lib/pose-film.mjs';
import { webm } from '../lib/webm.mjs';
import { game } from './kit.mjs';
import { glb } from './rise.mjs';

let browser, page, server;
before(async () => {
  // films are coded and read only on a page of this computer
  server = http.createServer((_, r) => r.end('<!doctype html>')).listen(0, '127.0.0.1');
  await new Promise((done) => { server.once('listening', done); });
  browser = await launch();
  page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});
after(async () => { await browser?.close(); server?.close(); server?.closeAllConnections(); });

/** A second of film whose left half gets brighter with every one of its thirty pictures. */
async function brighter() {
  const all = await page.evaluate(async () => {
    const out = [], c = new VideoEncoder({ output: (k, about) => { const b = new Uint8Array(k.byteLength); k.copyTo(b); out.push({ at: Math.round(k.timestamp / 1000), key: k.type === 'key', data: btoa(String.fromCharCode(...b)), colour: about?.decoderConfig?.colorSpace }); }, error: (e) => { throw e; } }), paper = new OffscreenCanvas(200, 100), g = paper.getContext('2d');
    c.configure({ codec: 'vp8', width: 200, height: 100, bitrate: 4e6, framerate: 30 });
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgb(${30 + 6 * k},${30 + 6 * k},${30 + 6 * k})`; g.fillRect(0, 0, 100, 100); g.fillStyle = '#c03030'; g.fillRect(100, 0, 100, 100); const f = new VideoFrame(paper, { timestamp: Math.round(k * 1e6 / 30) }); c.encode(f, { keyFrame: k === 0 }); f.close(); }
    await c.flush();
    return out;
  });
  return webm(all.map((p) => ({ ...p, data: Buffer.from(p.data, 'base64') })), { width: 200, height: 100, long: 1000 });
}
/** How bright a film is at some seconds, a quarter of the way across its first `wide` points, and how large and long it is. */
const greys = (bytes, seconds, wide) => page.evaluate(async ({ b64, seconds, wide }) => {
  const v = document.createElement('video');
  v.muted = true;
  await new Promise((done, fail) => { v.onloadeddata = done; v.onerror = () => fail(Error(v.error.message)); v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' })); });
  const g = new OffscreenCanvas(v.videoWidth, v.videoHeight).getContext('2d'), out = [];
  for (const t of seconds) { await new Promise((done) => { v.onseeked = done; v.currentTime = t + 0.002; }); g.drawImage(v, 0, 0); out.push(g.getImageData(Math.round(wide / 4), Math.round(v.videoHeight / 2), 1, 1).data[1]); }
  return { out, size: [v.videoWidth, v.videoHeight], long: v.duration };
}, { b64: bytes.toString('base64'), seconds, wide });

test('each moment stands beside the same moment of the film, once fast and once slowly', async () => {
  const ref = await brighter(), g = game(({ write }) => { write('assets/rise.glb', glb()); write('ref.webm', ref); });
  try {
    const { code, json, out } = await g.orc('pose', 'assets/rise.glb', '--clip', 'Rise', '--film', 'ref.webm', '--crop', '0,0,100,100', '--at-ref', '0.2', '--at', '0.1s', '--for', '0.5s', '--slow', '2', '--json');
    assert.equal(code, 0, out);
    assert.deepEqual([json.film, json.sheet, json.pictures, json.steps, json.seconds], ['.orc/pose/film.webm', '.orc/pose/film.png', 30, [6, 35], 1.5]);
    assert.deepEqual([json.of.file, json.of.from, json.of.width, json.of.height], ['ref.webm', 0.2, 200, 100]);
    const at = [0, 0.1, 0.25, 0.45], wide = json.height, film = await greys(g.read('.orc/pose/film.webm'), [...at, ...at.map((t) => 0.5 + 2 * t)], wide), own = await greys(ref, at.map((t) => 0.2 + t), 100);
    assert.deepEqual(film.size, [json.width, json.height]);
    assert.ok(Math.abs(film.long - 1.5) < 0.1, `${film.long}`);
    // and it is as bright as it was painted: no player has to guess how its colours are coded
    own.out.forEach((v, i) => assert.ok(Math.abs(v - 30 - 6 * Math.floor((0.2 + at[i]) * 30 + 0.06)) < 4, `${own.out}`));
    film.out.forEach((v, i) => assert.ok(Math.abs(v - own.out[i % 4]) < 4, `${film.out} beside ${own.out}`));
    const png = g.read('.orc/pose/film.png');
    assert.ok(png.toString('latin1', 1, 4) === 'PNG' && png.readUInt32BE(16) === json.sheetSize[0] && png.length > 20000);
    // where the film ends the other one does, too
    const late = await g.orc('pose', 'assets/rise.glb', '--clip', 'Rise', '--film', 'ref.webm', '--at-ref', '0.8', '--for', '2s', '--slow', '1', '--json');
    assert.ok(late.json.pictures >= 12 && late.json.pictures <= 14, `${late.json.pictures}`);
  } finally { g.end(); }
});

test('what can\'t be: no film, one that nobody can read, a part or a second outside of it', async () => {
  const ref = await brighter(), g = game(({ write }) => { write('assets/rise.glb', glb()); write('ref.webm', ref); write('words.mp4', 'no film'); }), clip = ['pose', 'assets/rise.glb', '--clip', 'Rise'];
  try {
    for (const [args, says] of [[['--film', 'gone.mp4'], /there is no film gone\.mp4/], [['--film', 'words.mp4'], /words\.mp4 can't be read/], [['--film', 'ref.webm', '--crop', '150,0,100,100'], /beyond the film, which is 200 x 100/], [['--film', 'ref.webm', '--at-ref', '5'], /only 1\.\d+ s long/], [['--crop', '0,0,9,9'], /--crop goes with --film/], [['--film', 'ref.webm', '--sides', 'left,right'], /seen from one side/]]) {
      const { code, json } = await g.orc(...clip, ...args, '--json');
      assert.equal(code, 2);
      assert.match(json.problems[0].what, says);
    }
  } finally { g.end(); }
  assert.throws(() => filmAsked({ film: import.meta.filename, slow: '0' }), /--slow is a number from 1 to 20/);
});

test('the camera goes softly along, and not with every step', () => {
  // he stands, then goes three metres in a fifth of a second, and stands again
  const at = (i) => [Math.max(0, Math.min(3, (i - 30) * 0.25)), 0, 0], way = following({ frames: 90, there: (i) => i >= 0 && i < 90, walker: () => null, feet: at }, 0, 90), by = way.slice(1).map((p, i) => p[0] - way[i][0]);
  assert.ok(Math.max(...by) < 0.2 && Math.min(...by) >= -1e-9, `${Math.max(...by)}`);
  assert.ok(way[0][0] === 0 && Math.abs(way[89][0] - 3) < 1e-9 && Math.abs(way[36][0] - 1.5) < 0.3);
  // between his body and where the game has him
  assert.ok(Math.abs(following({ frames: 9, there: () => true, walker: () => [2, 0, 0], feet: () => [0, 1, 0] }, 0, 1)[0][0] - 1) < 1e-9);
});
