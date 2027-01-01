// The line of a game for many. It carries messages between the game and its server and knows nothing of what they mean. Where the server offers WebTransport that is taken: there a
// message that is lost holds up no other. A WebSocket is the way where that doesn't go; on a line that loses nothing it is as quick.
import { MOST_MESSAGE } from './game.js';

/** So many messages wait for the next step at most. A page that was hidden has no use for older ones. */
const MOST_WAITING = 64;
/** More than this still on its way out, and a WebSocket stands: then nothing new goes behind it, for the next message says all of it again. */
const MOST_BEHIND = 4096;
/** Milliseconds: how long WebTransport may take to open, and the first and the longest pause before the next try. */
const PATIENCE = 3000, FIRST = 400, LONGEST = 5000;

/** The server that stands in this page, or null: `orc serve` writes it there. Never from the page's address, for a link by a stranger could name any server. */
export function serverIn(doc) {
  const text = doc.querySelector('#orc-server')?.textContent;
  if (!text) return null;
  const { web = null, fast = null, sum = null } = JSON.parse(text);
  if (web && !/^wss?:\/\//.test(web)) throw Error(`the server of this page has an address that is none for a WebSocket: ${web}`);
  return web || fast ? { web, fast, sum } : null;
}

export class Wire {
  /** `make`: the browser's own WebSocket and WebTransport, or others in a test. */
  constructor(server, make = globalThis) {
    Object.assign(this, { server, make, state: 'waits', told: 'waits', waiting: [], send: null, over: false, pause: FIRST, kind: null, sent: 0, got: 0, left: 0, tries: 0 });
    this.open();
  }
  // A quick page can send many pictures to a busy card. By the time it shows a blow the server may already have answered it.
  drawing = 0;
  shown = null;
  /** Time since the previous picture, or null to leave this one out. The game and the line go on either way. */
  picture(now) {
    if (this.drawing >= 2) return null;
    const between = this.shown === null ? 0 : now - this.shown;
    this.shown = now;
    return between;
  }
  painted(finished) {
    this.drawing += 1;
    const done = () => { this.drawing -= 1; };
    finished.then(done, done);
  }
  /** Just before a step: what came since the last one. */
  before(game) {
    if (this.state !== this.told) { this.told = this.state; game.wire(this.state); }
    for (const bytes of this.waiting.splice(0)) game.receive(bytes);
  }
  /** Just after it, and at once: what is written now is on its way before the picture is drawn. */
  after(game) {
    const bytes = game.toSend();
    if (!bytes || this.state !== 'open') return;
    if (this.send(bytes)) this.sent += 1; else this.left += 1;
  }
  took(bytes) {
    this.got += 1;
    if (bytes.length > MOST_MESSAGE) return;
    this.waiting.push(bytes);
    if (this.waiting.length > MOST_WAITING) this.waiting.shift();
  }
  async open() {
    if (this.over) return;
    this.tries += 1;
    const { web, fast } = this.server;
    if (fast && this.make.WebTransport && await this.openFast().catch(() => false)) return;
    if (this.over) return;
    if (web) this.openWeb(); else this.lost();
  }
  opened(kind, send, close) {
    Object.assign(this, { kind, send, shut: close, state: 'open', told: 'waits', waiting: [], pause: FIRST });
  }
  lost() {
    if (this.over) return;
    if (this.state === 'open') this.state = 'broken';
    this.shut = null;
    setTimeout(() => this.open(), this.pause);
    this.pause = Math.min(this.pause * 2, LONGEST);
  }
  openWeb() {
    const line = new this.make.WebSocket(this.server.web);
    line.binaryType = 'arraybuffer';
    this.shut = () => line.close();
    line.onopen = () => { if (this.over) line.close(); else this.opened('WebSocket', (bytes) => { if (line.readyState !== 1 || line.bufferedAmount > MOST_BEHIND) return false; line.send(bytes); return true; }, () => line.close()); };
    line.onmessage = ({ data }) => { if (data instanceof ArrayBuffer) this.took(new Uint8Array(data)); };
    line.onclose = () => this.lost();
  }
  async openFast() {
    const { fast, sum } = this.server, line = new this.make.WebTransport(fast, { congestionControl: 'low-latency', requireUnreliable: true, ...(sum && { serverCertificateHashes: [{ algorithm: 'sha-256', value: Uint8Array.from(atob(sum), (c) => c.charCodeAt(0)) }] }) });
    this.shut = () => line.close();
    line.closed.catch(() => {});
    line.ready.catch(() => {});
    const late = new Promise((_, fail) => { setTimeout(() => fail(Error('late')), PATIENCE); });
    try { await Promise.race([line.ready, late]); } catch (e) { try { line.close(); } catch { /* it never opened */ } throw e; }
    if (this.over) { line.close(); return true; }
    const out = line.datagrams.writable.getWriter(), from = line.datagrams.readable.getReader();
    // a message that couldn't leave within three steps is of no use any more
    line.datagrams.outgoingMaxAge = 50;
    this.opened('WebTransport', (bytes) => { out.write(bytes).catch(() => {}); return true; }, () => line.close());
    (async () => { for (;;) { const { value, done } = await from.read(); if (done) return; this.took(value); } })().catch(() => {}).finally(() => { if (this.kind === 'WebTransport') this.lost(); });
    return true;
  }
  /** What one may ask of it: for measuring, may change. */
  stats() { const { kind, state, sent, got, left, tries } = this; return { kind, state, sent, got, left, tries }; }
  close() { this.over = true; this.shut?.(); }
}
