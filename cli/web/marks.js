// "Mark this": the key F8 on a page with ?stats. It keeps all that went into the game, so that `orc` plays the same again to the bit, and a picture of this
// moment. Play goes on. F8 once more, soon after, opens a line for a word about it, and the game stands still while somebody writes.
// Under `orc open` and `orc serve` the mark lies in .orc/marks/ of the game's folder: `orc marks` lists them. From any other host the browser saves it
// as a file, for `orc marks --take FILE`. The page loads this script only with ?stats.
import { BEFORE, Diary, FORM } from './diary.js';
import { STEPS } from './game.js';

/** Milliseconds in which a second press still means the last mark, and the longest side of its picture. */
const AGAIN = 8000, SIDE = 2560;
/** So many letters a word about it may have. */
export const MOST_NOTE = 300;
export const diary = () => new Diary();

export class Marks {
  /** `say(text, ms)`: a sentence over the game. `still()`: lets go of all that is held, when the line opens and when it closes. `own`: orc serves this page.
   *  `more`: what stands in every mark of this page: seed, level, scene, voice and the card's name. */
  constructor({ game, canvas, say, still, own, more, before }) {
    Object.assign(this, { game, canvas, say, still, own, more, before, writing: false, wanted: false, skips: false, last: null, number: 0 });
  }
  /** F8 was pressed. */
  press() {
    if (this.writing || this.wanted) return;
    if (this.last && performance.now() - this.last.at < AGAIN) this.write(this.last); else this.wanted = true;
  }
  /** Just after a picture was painted, while the canvas still has it. */
  painted(ms) {
    this.game.diary.painted(this.game.steps, this.skips ? 0 : ms);
    this.skips = this.wanted;      // the next picture waits for the copy of this one, and that is nobody's fault
    if (!this.wanted) return;
    this.wanted = false;
    const shot = createImageBitmap(this.canvas).catch(() => null), kept = this.keep(this.head({ numbers: this.game.told(), camera: this.game.camera() }), shot);
    // said at once, for its name comes only when it is written
    const last = this.last = { kept, at: performance.now() }, more = this.own ? ' F8 again to write a word about it.' : '';
    this.say(`Kept.${more}`, AGAIN);
    kept.then((name) => { if (name && this.last === last) this.say(this.own ? `Kept as ${name}.${more}` : `Kept as ${name}, in your downloads.`, AGAIN); });
  }
  /** The game fell. Nobody has to press anything for that. Gives the mark's name once it is kept. */
  fell(why) { return this.own ? this.keep(this.head({ fell: why }), null) : Promise.resolve(null); }

  /** What there is to know of this moment. All of it at once: the game goes on meanwhile. */
  head(more) {
    const { game } = this, { diary } = game, step = game.steps;
    return {
      head: {
        mark: FORM, game: game.about.name, at: new Date().toISOString(), step, from: Math.max(0, step - BEFORE * STEPS), ...this.more(), size: [this.canvas.width, this.canvas.height], note: '',
        ...more, pictures: diary.slow(step), files: [...game.loadedFiles], save: diary.save, sums: diary.sums.slice(), seconds: diary.seconds.slice(),
      },
      inputs: diary.inputs(), outside: diary.outside(),
    };
  }
  async keep({ head, inputs, outside }, shot) {
    const picture = await this.small(await shot), json = new TextEncoder().encode(JSON.stringify({ ...head, parts: [inputs.length, outside.length, picture?.size ?? 0] }));
    const body = new Blob([new Uint32Array([json.length]), json, inputs, outside, ...(picture ? [picture] : [])]);
    try {
      if (!this.own) return this.hand(body);
      const r = await fetch('orc-mark', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
      if (!r.ok) throw Error(await r.text() || `the answer was ${r.status}`);
      return (await r.json()).name;
    } catch (e) { this.say(`This mark could not be kept: ${e.message}`, AGAIN); return null; }
  }
  async small(shot) {
    if (!shot) return null;
    const k = Math.min(1, SIDE / Math.max(shot.width, shot.height)), c = new OffscreenCanvas(Math.max(1, Math.round(shot.width * k)), Math.max(1, Math.round(shot.height * k)));
    c.getContext('2d').drawImage(shot, 0, 0, c.width, c.height);
    shot.close();
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }).catch(() => null);
  }
  /** Without orc behind the page the browser puts it among its downloads. */
  hand(body) {
    const a = document.createElement('a'), name = `mark-${(this.number += 1)}`;
    a.href = URL.createObjectURL(body);
    a.download = `${name}.orcmark`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return name;
  }

  /** A line for a word about it. None of its keys reaches the game. */
  write({ kept }) {
    if (!this.own) return;
    this.last = null;
    this.writing = true;
    this.still();
    document.querySelector('#again')?.remove();
    const form = document.createElement('form'), line = form.appendChild(document.createElement('input')), hint = form.appendChild(document.createElement('div'));
    form.id = 'mark';
    form.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);width:min(640px,calc(100vw - 32px));padding:12px 14px;border-radius:8px;background:#07080cf0;color:#c9ced8;font-size:14px;z-index:9';
    line.style.cssText = 'width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #ffffff33;border-radius:5px;background:#ffffff12;color:#fff;font:inherit;font-size:17px;outline:none';
    hint.style.cssText = 'margin-top:8px;opacity:.75';
    line.maxLength = MOST_NOTE;
    line.setAttribute('aria-label', line.placeholder = 'What is wrong here?');
    hint.textContent = 'Enter keeps it, Escape leaves it out';
    const close = () => { if (!this.writing) return; this.writing = false; form.remove(); this.still(); this.canvas.focus?.(); };
    const done = () => {
      const note = line.value.trim();
      close();
      if (note) this.note(kept, note).then((name) => this.say(`${name}: “${note}”`, 3000), (e) => this.say(`This word could not be kept: ${e.message}`, 5000));
    };
    for (const e of ['keydown', 'keyup', 'keypress', 'pointerdown', 'wheel']) form.addEventListener(e, (ev) => {
      ev.stopPropagation();
      if (e !== 'keydown') return;
      if (ev.code === 'Escape') { ev.preventDefault(); close(); } else if (ev.code === 'F8') { ev.preventDefault(); done(); }
    });
    form.addEventListener('submit', (ev) => { ev.preventDefault(); done(); });
    this.before.before(form);
    line.focus();
  }
  async note(kept, note) {
    const name = await kept;
    if (!name) throw Error('its mark is not there');
    const r = await fetch('orc-mark-note', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, note }) });
    if (!r.ok) throw Error(await r.text());
    return name;
  }
  end() { document.querySelector('#mark')?.remove(); this.writing = false; }
}
