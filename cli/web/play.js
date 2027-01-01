// Written plays: reading them, and playing them one step at a time. Used by Node (`orc play`) and by the page (`orc see`),
// so that both do exactly the same.
//
//     # what this shows
//     seed 7                                       the game's seed, 1 without it
//     level medium                                 low, medium (without it), high or cinema
//     scene crowd                                  optional named scene, none without it
//     hold thrust+left 60                          these actions for 60 steps; 1.5s is the same as 90
//     hold thrust 60 look 90 0                     and the mouse turns 90 degrees right in that time, 0 up
//     wait 2s                                      nothing held; also with look, point and wheel
//     tap restart                                  held for one step, then let go for one
//     until state = won within 60s hold thrust     plays on until it is true; a fail when it never is
//     expect score >= 3                            is it true now?
//     expect sound.pass >= 3                       how often a sound was begun so far
//     voice silent                                 nobody answers the people who talk; `none`: written lines at once, as online; `pretend`, without this line, pretends
//     tell answer baker 2 One loaf.                words from outside before the next step: an answer to the baker's second question
//     type runa How old are you?                   the player types to somebody who talks; `leave runa`: Escape, or the cross beside the line
//     see [LABEL]                                  render checkpoint at this step during orc check
//     see at TIME [LABEL]                          render checkpoint at TIME during orc check
import { asMarked } from './diary.js';
import { GameError, STEPS } from './game.js';
import { VOICES, plain } from './voice.js';

const OPS = { '=': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
export const LEVELS = { low: 0, medium: 1, high: 2, cinema: 3 };
const LONGEST = STEPS * 60 * 60;

export const steps = (word) => {
  const m = /^(\d+(?:\.\d+)?)(s?)$/.exec(word ?? '');
  const n = m ? Math.round(Number(m[1]) * (m[2] ? STEPS : 1)) : NaN;
  return n >= 1 && n <= LONGEST && (m[2] || !m[1].includes('.')) ? n : null;
};
const number = (word) => (/^[-+]?\d+(\.\d+)?$/.test(word ?? '') ? Number(word) : null);

/** Text to { seed, level, scene, orders, wrong }. `wrong` has { line, what, fix } for each line that can't be read. */
export function readPlay(text) {
  const play = { seed: 1n, level: 1, scene: null, voice: 'pretend', orders: [], wrong: [] };
  text.split(/\r?\n/).forEach((raw, k) => {
    const line = k + 1, said = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!said) return;
    const w = said.split(/\s+/), order = { line, said, kind: w[0], held: [], look: [0, 0], point: null, wheel: 0, steps: 0 };
    const no = (what, fix) => { play.wrong.push({ line, what, fix }); };
    // `hold`, `look`, `point` and `wheel` may follow in any order.
    const rest = (from) => {
      const had = new Set(w[0] === 'hold' ? ['hold'] : []);
      for (let p = from; p < w.length;) {
        if (had.has(w[p])) return `"${w[p]}" stands there twice`;
        had.add(w[p]);
        const [a, b] = [number(w[p + 1]), number(w[p + 2])];
        if (w[p] === 'hold' && w[p + 1]) { order.held = w[p + 1].split('+'); p += 2; }
        else if ((w[p] === 'look' || w[p] === 'point') && a !== null && b !== null) { order[w[p]] = [a, b]; p += 3; }
        else if (w[p] === 'wheel' && a !== null) { order.wheel = a; p += 2; }
        else return `can't read "${w.slice(p).join(' ')}"`;
      }
      return null;
    };
    const time = 'A time is a number of steps, such as 60, or seconds, such as 1.5s. Sixty steps are a second.';
    const compare = () => {
      const [, name, op, value] = w;
      if (!OPS[op] || value === undefined) return 'Write it as `NAME = VALUE`, with one of = != < <= > >= and spaces around it.';
      Object.assign(order, { name, op, value: value === 'true' ? true : value === 'false' ? false : number(value) ?? value });
      return typeof order.value !== 'number' && op !== '=' && op !== '!=' ? `${op} needs a number.` : null;
    };
    switch (w[0]) {
      case 'seed':
        if (!/^\d+$/.test(w[1] ?? '') || w.length > 2) return no('a seed is a whole number', 'For example: seed 7');
        if (play.orders.length) return no('the seed comes too late', 'Put it above the first step.');
        play.seed = BigInt(w[1]);
        return;
      case 'level':
        if (!(w[1] in LEVELS) || w.length > 2) return no('a level is low, medium, high or cinema', 'For example: level low');
        if (play.orders.length) return no('the level comes too late', 'Put it above the first step.');
        play.level = LEVELS[w[1]];
        return;
      case 'scene': {
        const name = w.slice(1).join(' ');
        if (!name) return no('it does not say which scene', 'For example: scene crowd');
        if (play.orders.length) return no('the scene comes too late', 'Put it above the first step.');
        if (play.scene !== null) return no('the scene stands there twice', 'Name only one scene at the top of the play.');
        play.scene = name;
        return;
      }
      case 'voice':
        if (w.length !== 2 || !Object.hasOwn(VOICES, w[1])) return no(`a voice is ${Object.keys(VOICES).join(', ').replace(/, (\w+)$/, ' or $1')}`, 'For example: voice silent');
        if (play.orders.length) return no('the voice comes too late', 'Put it above the first step.');
        play.voice = w[1];
        return;
      case 'tell':
        order.text = said.slice(4).trim();
        if (!/^answer [A-Za-z0-9_.]+ \d+( |$)/.test(order.text)) return no(`can't read "${said}"`, 'Write: tell answer WHO NUMBER WORDS. Without words the person says the written line.');
        if (play.voice !== 'silent') return no(play.voice === 'none' ? 'with `voice none` every question has its answer already' : 'the pretended voice would answer, too', 'Write above the first step: voice silent');
        break;
      case 'wire': {
        // wire 80ms jitter 20ms loss 5%
        const m = /^wire (\d+(?:\.\d+)?)ms(?: jitter (\d+(?:\.\d+)?)ms)?(?: loss (\d+(?:\.\d+)?)%)?$/.exec(w.join(' '));
        if (!m) return no(`can't read "${said}"`, 'Write: wire 40ms jitter 10ms loss 2%. The first is how long a message takes one way; jitter and loss may be left out.');
        const [delay, jitter, loss] = m.slice(1).map((x) => Number(x ?? 0));
        if (delay > 5000 || jitter > 5000 || loss > 100) return no('no line is that bad', 'At most 5000ms, and 100%.');
        order.kind = 'tell';
        order.wire = { delay, jitter, loss: loss / 100 };
        break;
      }
      case 'type': case 'leave': {
        const [, who, words] = /^\w+\s+(\S+)\s*(.*)$/.exec(said) ?? [], text = plain(words ?? '');
        if (!/^[A-Za-z0-9_.]{1,64}$/.test(who ?? '') || (w[0] === 'type' ? !text : text)) return no(`can't read "${said}"`, 'Write: type WHO WORDS, or leave WHO.');
        if (play.voice === 'none') return no('with `voice none` nobody is there who could answer', 'As online: only the ready questions. Take `voice silent`, or no voice at all.');
        order.kind = 'tell';
        order.text = w[0] === 'type' ? `typed ${who} ${text}` : `left ${who}`;
        break;
      }
      case 'hold': case 'wait': {
        const at = w[0] === 'hold' ? 2 : 1;
        if (w[0] === 'hold') order.held = (w[1] ?? '').split('+');
        order.steps = steps(w[at]);
        if (!order.steps) return no(`"${said}" has no time`, time);
        const bad = rest(at + 1);
        if (bad) return no(bad, 'After the time there may be, each once: look RIGHT UP (degrees), point X Y (-1 to 1; X may be more in a game with .even()), wheel NOTCHES. Several actions at once: hold left+jump 30');
        break;
      }
      case 'tap':
        if (w.length !== 2) return no('a tap is one word', 'For example: tap jump, or tap jump+left');
        order.held = w[1].split('+');
        order.steps = 1;
        break;
      case 'until': {
        const bad = compare();
        if (bad) return no(`can't read "${said}"`, bad);
        order.steps = w[4] === 'within' ? steps(w[5]) : null;
        if (!order.steps) return no('it does not say how long to try', `Write: until ${w.slice(1, 4).join(' ')} within 30s. ${time}`);
        const more = rest(6);
        if (more) return no(more, 'After the time there may be, each once: hold ACTIONS, look RIGHT UP, point X Y, wheel NOTCHES.');
        break;
      }
      case 'expect': {
        const bad = compare() ?? (w.length > 4 ? 'One comparison a line.' : null);
        if (bad) return no(`can't read "${said}"`, bad);
        break;
      }
      case 'see': {
        const labelOk = (s) => /^[A-Za-z0-9._-]+$/.test(s);
        if (w.length === 1) break;
        if (w[1] === 'at') {
          if (w.length < 3) return no('it does not say when to look', `Write: see at TIME [LABEL]. ${time}`);
          const at = /^0+(\.0+)?s?$/.test(w[2]) ? 0 : steps(w[2]);
          if (at === null) return no(`"${w[2]}" is no time`, time);
          if (w.length > 4) return no('a see label is one word', 'Write: see at TIME [LABEL].');
          if (w[3] !== undefined && !labelOk(w[3])) return no(`"${w[3]}" is no label`, 'Use letters, digits, ., _ or - for a see label.');
          order.at = at;
          if (w[3] !== undefined) order.label = w[3];
          break;
        }
        if (w.length > 2) return no('a see label is one word', 'Write: see [LABEL] or see at TIME [LABEL].');
        if (!labelOk(w[1])) return no(`"${w[1]}" is no label`, 'Use letters, digits, ., _ or - for a see label.');
        order.label = w[1];
        break;
      }
      default: return no(`there is no order "${w[0]}"`, 'The orders are seed, level, scene, voice, hold, wait, tap, until, expect, tell, type, leave, wire and see.');
    }
    play.orders.push(order);
  });
  return play;
}

const rad = Math.PI / 180;

/** Plays the orders. Each `next()` is one step of the game or null at the end; `judged` collects what was expected. */
export class Player {
  constructor(game, play) {
    this.game = game;
    this.play = play;
    this.judged = [];
    this.sees = [];
    this.tells = [];     // words from outside since the last step, for a second game that plays along
    if (play.voice) game.speaks(play.voice);
    if (play.mark) asMarked(game, play.mark);
    this.point = [0, 0];
    this.order = 0;
    this.gone = 0;       // steps of this order that are done
    this.stopped = false;
    for (const o of play.orders) {
      try { game.held(o.held); } catch (e) { e.line = o.line; throw e; }
    }
  }
  judge(o, numbers) {
    if (!(o.name in numbers)) throw Object.assign(new GameError(`the game has no number called ${o.name}`, `It has: ${Object.keys(numbers).join(', ')}.`, 'play'), { line: o.line });
    const got = numbers[o.name], kind = (v) => ({ number: 'a number', boolean: 'true or false', string: 'a word' })[typeof v];
    // `true >= 1` is true in JavaScript, and a word is never equal to a number: neither says anything about the game.
    if (typeof got !== typeof o.value) throw Object.assign(new GameError(`${o.name} is ${kind(got)} (${got}), and ${o.value} is ${kind(o.value)}`, `Compare it with ${kind(got)}.`, 'play'), { line: o.line });
    return OPS[o.op](got, o.value);
  }
  /** The input for the next step, or null when the play is over. */
  input() {
    for (; !this.stopped && this.order < this.play.orders.length; this.order++, this.gone = 0) {
      const o = this.play.orders[this.order], now = () => this.game.told();
      if (o.kind === 'see') {
        this.sees.push({ line: o.line, step: o.at ?? this.game.steps, ...(o.label && { label: o.label }), ...(o.at !== undefined && { at: true }) });
        continue;
      }
      if (o.kind === 'tell') {
        if (o.wire) { this.game.wire(o.wire); this.tells.push(o.wire); continue; }
        if (!this.game.talks) throw Object.assign(new GameError('nobody in this game talks', 'Its engine is older than `tell`: orc upgrade.', 'play'), { line: o.line });
        this.game.says(o.text);
        this.tells.push(o.text);
        continue;
      }
      if (o.kind === 'expect' || o.kind === 'until') {
        const numbers = now(), ok = this.judge(o, numbers), late = o.kind === 'until' && !ok && this.gone >= o.steps;
        if (o.kind === 'expect' || ok || late) this.judged.push({ line: o.line, said: o.said, ok, got: numbers[o.name], step: this.game.steps });
        // What comes after a wait that never ended means nothing.
        if (late) { this.stopped = true; return null; }
        if (o.kind === 'expect' || ok) continue;
      }
      const long = o.kind === 'tap' ? 2 : o.steps;
      if (this.gone >= long) continue;
      if (o.point) this.point = o.point;
      const first = this.gone === 0;
      this.gone += 1;
      return {
        held: o.kind === 'tap' && !first ? 0 : this.game.held(o.held),
        look: [o.look[0] * rad / o.steps, o.look[1] * rad / o.steps],
        point: this.point,
        wheel: first ? o.wheel : 0,
      };
    }
    return null;
  }
  next() {
    const input = this.input();
    if (input) this.game.step(input);
    return input;
  }
}

/** How many steps a play has, if every `until` takes its whole time. */
export const longest = (play) => play.orders.reduce((n, o) => n + (o.kind === 'expect' || o.kind === 'see' || o.kind === 'tell' ? 0 : o.kind === 'tap' ? 2 : o.steps), 0);

/** The fewest digits, from six on, that give a step the same number back: a game takes each in 32 bits. `back`: what the reader makes of it. */
function exactly(x, step, back) {
  if (Object.is(step, -0)) return '-0';
  for (let digits = 6; digits < 30; digits++) { const text = x.toFixed(digits).replace(/\.?0+$/, ''); if (Object.is(Math.fround(back(Number(text))), step)) return text; }
  return x.toFixed(30);
}

/** Steps that were taken, as a play that does the same. `inputs`: what each step got, and one with an `n` stands for so many. `exact`: to the bit, in as many digits as that takes. */
export function writePlay(game, inputs, { seed, level, scene = null, title, last, exact = false }) {
  const lines = [`# ${title}`, `seed ${seed}`, `level ${Object.keys(LEVELS)[level]}`, ...(scene ? [`scene ${scene}`] : [])];
  const short = (x) => String(Number(x.toFixed(6)));
  let run = null;
  const line = (n, wheel) => {
    const names = game.about.actions.filter((_, k) => run.held & (1 << k)).map((a) => a.name).join('+');
    const turn = (x) => (exact ? exactly(x / rad * n, Math.fround(x), (t) => t * rad / n) : short(x / rad * n)), place = (x) => (exact ? exactly(x, Math.fround(x), (t) => t) : short(x));
    const look = run.look.some((x) => x || (exact && Object.is(x, -0))) ? ` look ${run.look.map(turn).join(' ')}` : '';
    lines.push(`${names ? `hold ${names}` : 'wait'} ${n}${look}${run.point.some((x) => x) || run.moved ? ` point ${run.point.map(place).join(' ')}` : ''}${wheel ? ` wheel ${place(wheel)}` : ''}`);
  };
  const close = () => { for (let left = run?.n ?? 0, wheel = run?.wheel; left > 0; left -= LONGEST, wheel = 0) line(Math.min(left, LONGEST), wheel); };
  const like = exact ? Object.is : (a, b) => a === b;
  for (const i of inputs) {
    const same = run && !i.wheel && run.held === i.held && ['look', 'point'].every((k) => like(run[k][0], i[k][0]) && like(run[k][1], i[k][1]));
    if (same) { run.n += i.n ?? 1; continue; }
    close();
    run = { ...i, n: i.n ?? 1, moved: run ? run.point[0] !== i.point[0] || run.point[1] !== i.point[1] : false };
  }
  close();
  return `${[...lines, ...last].join('\n')}\n`;
}
