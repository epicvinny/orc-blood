// Who else used the processor and the graphics card while something was measured. Nobody has a computer to himself, and a time without that list is a guess.
import { execFile } from 'node:child_process';
import os from 'node:os';

/** The helpers that are asked, which are no company. */
const helpers = new Set();
const ask = (program, args) => new Promise((done) => { const child = execFile(program, args, { encoding: 'utf8', timeout: 15000, windowsHide: true, maxBuffer: 16e6 }, (e, out) => done(e ? null : out)); helpers.add(child.pid); });

/** ps writes the processor's time as [[days-]hours:]minutes:seconds. */
export function secondsOf(text) { const [clock, days] = text.split('-').reverse(); return Number(days ?? 0) * 86400 + clock.split(':').reduce((n, x) => n * 60 + Number(x), 0); }
/** What `ps` or PowerShell said: Map of a process's number to { name, seconds }, how long it has used one core so far. */
export function processesOf(text) {
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+)[|\s]+([\d.:-]+)[|\s]+(.+?)\s*$/.exec(line);
    if (m) out.set(Number(m[1]), { name: m[3].split(/[\\/]/).at(-1).replace(/\.exe$/i, ''), seconds: secondsOf(m[2]) });
  }
  return out;
}
const processes = async () => {
  const text = process.platform === 'win32'
    ? await ask('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Process | ForEach-Object { if ($_.CPU) { "$($_.Id)|$($_.CPU.ToString([Globalization.CultureInfo]::InvariantCulture))|$($_.ProcessName)" } }'])
    : await ask('ps', ['-A', '-o', 'pid=,time=,comm=']);
  return text === null ? null : processesOf(text);
};
/** What `nvidia-smi pmon` said: Map of a process's number to { name, share } of the card's time in per cent. */
export function sharesOf(text) {
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    const w = line.trim().split(/\s+/);
    if (w.length >= 5 && /^\d+$/.test(w[0]) && /^\d+$/.test(w[1]) && /^\d+$/.test(w[3])) out.set(Number(w[1]), { name: w.at(-1).replace(/\.(exe|ex|e)?$/i, ''), share: Number(w[3]) });
  }
  return out;
}
const shares = async () => { const text = await ask('nvidia-smi', ['pmon', '-s', 'u', '-c', '1']); return text === null ? null : sharesOf(text); };

/** Sums by name, the largest first, without what is too little to tell. */
function byName(all, key, least) {
  const sums = new Map();
  for (const x of all) sums.set(x.name, (sums.get(x.name) ?? 0) + x[key]);
  return [...sums].map(([name, much]) => ({ name, [key]: Math.round(much * 10) / 10 })).filter((x) => x[key] >= least).sort((a, b) => b[key] - a[key]);
}
/** What others used between two looks at all processes, and in all looks at the card. `ours`: the numbers of the processes that were measured. */
export function othersOf({ before, after, seconds, card, ours }) {
  const processor = before && after ? [...after].flatMap(([pid, p]) => (ours.has(pid) ? [] : [{ name: p.name, cores: Math.max(0, p.seconds - (before.get(pid)?.name === p.name ? before.get(pid).seconds : 0)) / Math.max(0.1, seconds) }])) : null;
  return {
    processor: processor && byName(processor, 'cores', 0.1),
    card: card.length ? byName(card.flatMap((look) => [...look].flatMap(([pid, p]) => (ours.has(pid) ? [] : [{ name: p.name, share: p.share / card.length }]))), 'share', 0.5) : null,
  };
}

/** Looks on from now until `end()`, which gives { processor: [{ name, cores }], card: [{ name, share }] } of all others, each null where nobody tells. `ours`: gives the processes that are measured. */
export async function company(ours = async () => []) {
  const before = await processes(), from = performance.now(), card = [];
  let over = false, looking = null;
  const look = async () => { const s = await shares(); if (s) card.push(s); return !!s; };
  const on = async () => { if (!await look()) return; while (!over) { await new Promise((done) => { setTimeout(done, 700); }); if (!over) await look(); } };
  looking = on();
  return {
    async end() {
      over = true;
      const mine = new Set([process.pid, ...await ours().catch(() => [])]), after = await processes(), seconds = (performance.now() - from) / 1000;
      await looking;
      return othersOf({ before, after, seconds, card, ours: new Set([...mine, ...helpers]) });
    },
  };
}
/** The numbers of all processes of a browser. */
export async function pagesOf(browser) { const cdp = await browser.newBrowserCDPSession(); try { return (await cdp.send('SystemInfo.getProcessInfo')).processInfo.map((p) => p.id); } finally { await cdp.detach().catch(() => {}); } }
const list = (all, say) => `${all.slice(0, 3).map(say).join(', ')}${all.length > 3 ? ' ..' : ''}`, whole = (all, key) => Math.round(all.reduce((n, x) => n + x[key], 0) * 10) / 10;
/** One line of it. */
export function inWords({ processor, card }, cores = os.cpus().length) {
  const parts = [
    processor === null ? null : processor.length ? `${whole(processor, 'cores')} of ${cores} cores (${list(processor, (p) => `${p.name} ${p.cores}`)})` : 'hardly any of the processor',
    card === null ? null : card.length ? `${whole(card, 'share')}% of the graphics card (${list(card, (p) => `${p.name} ${p.share}%`)})` : 'nothing of the graphics card',
  ].filter(Boolean);
  return parts.length ? `Others used ${parts.join(' and ')} meanwhile.${card === null ? ' Who used the graphics card, nobody tells here.' : ''}` : 'Who else used this computer meanwhile, nobody tells here.';
}
