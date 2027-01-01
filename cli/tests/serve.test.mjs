// `orc serve` with the example of engine/net: its real server as a program of this computer, and two real pages that play with each other.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { throwAway } from '../lib/cache.mjs';
import { systemClang } from '../lib/tools.mjs';
import { netGame } from './net-game.mjs';
import { APART, interrupt } from './windows.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-serve-')), skip = systemClang() < 16 && 'no clang of 16 or newer';
let game, child = null, over, first, told = '', browser = null;
const until = async (what, long = 25000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
before(async () => {
  if (skip) return;
  game = netGame(at, 'yard');
  child = spawn(process.execPath, [ORC, 'serve', '--json', '--no-browser', '--seats', '3'], { cwd: game, ...APART, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stderr.on('data', (d) => { told += d; });
  over = new Promise((done) => { child.on('close', done); });
  first = await new Promise((done, fail) => { child.stdout.on('data', (d) => { text += d; const end = /\n}\n/.exec(text); if (end) { try { done(JSON.parse(text.slice(0, end.index + 2))); } catch { /* not all of it yet */ } } }); over.then(() => fail(Error(text + told))); });
  browser = await launch();
});
after(async () => { await browser?.close(); if (child && child.exitCode === null) { await interrupt(child); await over; } throwAway(at); });

const state = (page) => page.evaluate(() => window.orcWire?.() ?? null);
/** A page of its own that has a seat. */
async function visit() {
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  await page.goto(`${first.url}?level=low`);
  assert.ok(await until(async () => (await state(page))?.numbers.seen >= 1 && (await state(page)).numbers.line === 'open'), `a page comes in: ${JSON.stringify(await state(page))} ${told}`);
  return page;
}

test('two pages see each other, and the blow of one is seen by the other', { skip }, async () => {
  const [a, b] = [await visit(), await visit()];
  assert.ok(await until(async () => (await state(a)).numbers.seen === 2 && (await state(b)).numbers.seen === 2), 'each sees two');
  const [one, two] = [(await state(a)).numbers, (await state(b)).numbers];
  assert.notEqual(one.me, two.me);
  assert.equal((await state(a)).kind, 'WebSocket');
  await a.keyboard.down('Space');
  assert.ok(await until(async () => (await state(b)).numbers.other_strikes > 0), 'the blow is seen');
  await a.keyboard.up('Space');
  await a.close();
  assert.ok(await until(async () => (await state(b)).numbers.seen === 1, 12000), 'who closes the page is gone after some seconds');
  await b.close();
});
test('the page may speak with its own server and no other', { skip }, async () => {
  const head = await new Promise((done) => { http.get(first.url, (r) => { r.resume(); done(r.headers['content-security-policy']); }); });
  assert.match(head, new RegExp(`connect-src 'self' ${first.server.web.replace(/\/$/, '')}`));
  assert.ok(!/\*/.test(head));
});
test('the server hears only this computer, and only pages of this computer', { skip }, async () => {
  const port = Number(new URL(first.server.web).port);
  const ask = (origin) => new Promise((done) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: ${origin}\r\n\r\n`));
    let text = '';
    s.on('data', (d) => { text += d; if (/\r\n\r\n/.test(text)) { s.destroy(); done(text); } });
    s.on('close', () => done(text));
    s.on('error', () => done(text));
  });
  assert.match(await ask(new URL(first.url).origin), /^HTTP\/1\.1 101/);
  assert.match(await ask('https://example.com'), /^HTTP\/1\.1 403/);
  const mine = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal);
  if (mine) assert.ok(await new Promise((done) => { const s = net.connect({ port, host: mine.address, timeout: 1500 }, () => { s.destroy(); done(false); }); s.on('error', () => done(true)); s.on('timeout', () => { s.destroy(); done(true); }); }), 'nothing listens on the address that others see');
});
test('a page whose server ends says so, and stays', { skip }, async () => {
  const page = await visit();
  await interrupt(child);
  await over;
  assert.ok(await until(async () => (await state(page)).numbers.line === 'broken'));
  const steps = (await state(page)).tries;
  assert.ok(await until(async () => (await state(page)).tries > steps), 'it goes on trying');
  await page.close();
});
