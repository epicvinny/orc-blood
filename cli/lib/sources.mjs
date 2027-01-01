// From the name that a function has in a built module back to its lines, and marks in a copy of the source that say at which line the game was.
import fs from 'node:fs';
import path from 'node:path';
import { filesIn } from './project.mjs';

/** What stands open at the beginning of each line of a Blood file, the innermost last: 'block' for statements, 'match', 'items' for what has functions in it, 'other' for a record, a list
 *  or a closure, '(' and '['. Null for a line that begins inside a text. */
export function openAt(text) {
  const out = [], stack = [];
  let i = 0;
  const line = () => out.push(stack.map((s) => s.kind));
  const kindOf = () => {
    const before = text.slice(Math.max(0, i - 400), i).split(/[;{}]/).at(-1);
    if (/\bmatch\b/.test(before)) return 'match';
    if (/^\s*(pub\s+|priv\s+)?(impl|trait)\b/m.test(before)) return 'items';
    if (/(=>|\belse)\s*$/.test(before) || /(^|[^\w.])(if|for|while|loop|fn|test|try|catch|defer|errdefer)\b/.test(before)) return 'block';
    return 'other';
  };
  /** Goes over a text in quotes, with what is reckoned inside of it. */
  const quoted = () => {
    for (i += 1; i < text.length; i++) {
      if (text[i] === '\\') i += 1; else if (text[i] === '\n') out.push(null); else if (text[i] === '"') return;
      else if (text[i] === '$' && text[i + 1] === '{') { let deep = 0; for (i += 1; i < text.length; i++) { if (text[i] === '{') deep += 1; else if (text[i] === '}') { deep -= 1; if (!deep) break; } else if (text[i] === '"') quoted(); else if (text[i] === '\n') out.push(null); } }
    }
  };
  line();
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line();
    else if (c === '/' && text[i + 1] === '/') { while (i + 1 < text.length && text[i + 1] !== '\n') i += 1; }
    else if (c === '"') quoted();
    else if (c === 'r' && /^r#*"/.test(text.slice(i, i + 8)) && !/\w/.test(text[i - 1] ?? '')) { const marks = /^r(#*)"/.exec(text.slice(i, i + 8))[1], end = text.indexOf(`"${marks}`, i + 2 + marks.length); for (let k = i; k < end; k++) if (text[k] === '\n') out.push(null); i = end < 0 ? text.length : end + marks.length; }
    else if (c === '\'' && /^'(\\.[^']*|[^'\\])'/.test(text.slice(i, i + 12))) i += /^'(\\.[^']*|[^'\\])'/.exec(text.slice(i, i + 12))[0].length - 1;
    else if (c === '(' || c === '[') stack.push({ kind: c, at: i });
    else if (c === '{') stack.push({ kind: kindOf(), at: i });
    else if (c === ')' || c === ']' || c === '}') stack.pop();
  }
  return out;
}
/** Lines of a function that begin a statement, counted from 0: there a mark can stand before it. */
export function statements(lines, open, from, to) {
  const out = [];
  let before = '{';
  for (let i = from + 1; i <= to; i++) {
    const t = lines[i].trim(), first = /^(let|if|for|while|loop|match|return|break|continue|assert|defer|try)\b|^[\w(["[$]/.test(t) && !/^(else|catch|is|and|or|needs|fails|fn|pub|priv|impl|test)\b/.test(t) && !/^"""/.test(t);
    if (!t || t.startsWith('//')) continue;
    if (open[i]?.at(-1) === 'block' && first && !/([+\-*/%=<>&|^,(\[.:]|\b(and|or|else|in|return))$/.test(before)) out.push(i);
    before = t.replace(/\s*\/\/.*$/, '');
  }
  return out;
}

/** The folders of a game's packages. Another package may lie inside one of them, such as an example that comes with it: that is no part of the game, even where it has the same names. */
function packagesOf(game, files) {
  const list = /\bmembers\s*:\s*\[([^\]]*)\]/.exec(fs.readFileSync(path.join(game, 'workspace.blood'), 'utf8').replace(/\/\/.*$/gm, ''))?.[1] ?? '', members = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  const packages = files.filter((f) => path.posix.basename(f) === 'package.blood').map((f) => path.posix.dirname(f));
  return (file) => members.has(packages.filter((p) => file.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0]);
}
/** All sources of a game's packages: looks for the lines of a function by its name in the module. */
export function sourcesOf(game) {
  const all = filesIn(game).filter((f) => f.endsWith('.blood')).map((f) => f.split(path.sep).join('/')), within = packagesOf(game, all), files = all.filter(within).map((f) => { const text = fs.readFileSync(path.join(game, f), 'utf8'); return { file: f, text, space: /^\s*namespace\s+([\w.]+)/m.exec(text)?.[1] ?? '' }; });
  const known = new Map(), opened = new Map();
  const read = (f) => { if (!opened.has(f)) opened.set(f, { lines: f.text.split(/\r?\n/), open: openAt(f.text) }); return opened.get(f); };
  /** { file, from, to, name, head } with lines from 0, or null. `symbol`: blood$PACKAGE.NAME$SUM. */
  const find = (symbol) => {
    if (known.has(symbol)) return known.get(symbol);
    const full = /^\$?blood\$(?:\w+_)??([\w.]+?)(?:_[0-9a-f]{20,})?\$[0-9a-f]+$/.exec(symbol)?.[1], parts = full?.split('.') ?? [];
    let found = null;
    // the package stands before its first name, and how much of the rest is the namespace is known only from the files
    for (const f of full ? files : []) {
      const spaces = f.space.split('.'), root = spaces[0], at = parts[0] === root || parts[0].endsWith(`_${root}`) ? parts.slice(1) : null;
      if (!at || spaces.slice(1).some((s, k) => at[k] !== s)) continue;
      const name = at.slice(spaces.length - 1).join('.'), { lines, open } = read(f), trait = /^(\w+)_for_(\w+)$/.exec(name), plain = (w) => w.replace(/[^A-Za-z0-9]+/g, '_').replace(/_$/, '');
      const is = trait ? (l) => { const m = /^\s*impl\s+(.+?)\s+for\s+([^{]+?)\s*\{/.exec(l); return m && plain(m[1]) === trait[1] && plain(m[2]).startsWith(trait[2]); } : (l) => new RegExp(`^\\s*(?:@\\w+(?:\\([^)]*\\))?\\s*)*(?:pub\\s+|priv\\s+)?fn\\s+${name.replaceAll('.', '\\.')}\\s*[(<]`).test(l);
      const from = lines.findIndex(is);
      if (from < 0) continue;
      const deep = open[from]?.length ?? 0;
      let to = from;
      while (to + 1 < lines.length && !(open[to + 1] && open[to + 1].length <= deep)) to += 1;
      found = { file: f.file, from, to, name: trait ? `${trait[1].replace('_', '.')} for ${trait[2]}` : [...spaces, name].join('.'), head: lines.slice(from, to + 1).join('\n'), lines, open, trait: !!trait };
      break;
    }
    known.set(symbol, found);
    return found;
  };
  return { find, files };
}

/** Puts marks into `text`, one before each statement in these lines: a call with the number of its line. Nothing moves to another line. */
export function marked(text, at, name) {
  const lines = text.split('\n');
  for (const i of at) lines[i] = lines[i].replace(/^(\s*)/, (_, room) => `${room}${name}(${i + 1}) ; `);
  return `${lines.join('\n')}${text.endsWith('\n') ? '' : '\n'}fn ${name}(n: u32) { assert n > 0 }\n`;
}

/** What a function was called with, by its words in the source and the numbers of its parameters: 'all: 2 long, k: 11'. Only what is surely known. */
export function calledWith(head, takes, values, textAt = () => null) {
  const open = head.indexOf('('), all = [];
  if (open < 0) return '';
  let deep = 0, part = '', k = open;
  for (; k < head.length; k++) { const c = head[k]; if ('([{<'.includes(c)) deep += 1; if (')]}>'.includes(c) && head.slice(k - 1, k + 1) !== '->') { deep -= 1; if (!deep) break; } if (c === ',' && deep === 1) { all.push(part); part = ''; } else if (k > open) part += c; }
  if (part.trim()) all.push(part);
  const slots = all.map((p) => { const [, name, type] = /^\s*(?:(?:mut|move)\s+)?(\w+)\s*:\s*(?:(?:mut|move)\s+)?([\s\S]+?)(?:\s*=[\s\S]*)?$/.exec(p) ?? []; return { name, type, takes: /^(\[|str\b)/.test(type ?? '') ? ['i32', 'i64'] : /^(u64|i64)$/.test(type) ? ['i64'] : type === 'f32' || type === 'f64' ? [type] : /^(u8|i8|u16|i16|u32|i32|bool)$/.test(type) ? ['i32'] : null }; });
  // a place for what it gives back may come first
  const sure = slots.every((s) => s.takes), need = slots.reduce((n, s) => n + (s.takes?.length ?? 1), 0), begin = takes.length - need;
  if (begin < 0 || begin > 1 || (begin === 1 && takes[0] !== 'i32')) return '';
  let at = begin;
  const out = [];
  for (const s of slots) {
    const mine = s.takes ?? ['i32'];
    if (!mine.every((t, n) => takes[at + n] === t)) return sure ? '' : out.join(', ');
    const v = values.slice(at, at + mine.length);
    at += mine.length;
    if (!s.takes || v.some((x) => x === undefined)) continue;
    if (mine.length === 2) { const words = s.type === 'str' ? textAt(Number(v[0]) >>> 0, Number(v[1])) : null; out.push(words === null ? `${s.name}: ${v[1]} long` : `${s.name}: "${words}"`); } else out.push(`${s.name}: ${s.type === 'bool' ? v[0] !== 0 : s.type === 'u32' ? Number(v[0]) >>> 0 : s.type === 'u64' ? BigInt.asUintN(64, BigInt(v[0])) : typeof v[0] === 'number' && !Number.isInteger(v[0]) ? Math.round(v[0] * 1e4) / 1e4 : v[0]}`);
  }
  return out.join(', ');
}
