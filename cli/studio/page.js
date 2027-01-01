// The page of orc pose. With ?sheet it only answers orc, which wants a picture of some moments from some sides. Else somebody looks at the take here: all sides at once beside a
// free one, forwards and backwards in any speed, with bones, feet, ways and the last poses over it.
import { PLAIN, ROW, SIDES, Studio } from './scene.js';
import { opened } from './take.js';
import { add, wayOf } from './space.js';

/** What the card found wrong with what was drawn. */
const params = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), faults = [];
async function card() {
  if (!navigator.gpu) throw Error('This browser has no WebGPU.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', ...(params.has('software') && { forceFallbackAdapter: true }) });
  if (!adapter) throw Error('This browser gives no graphics card.');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', (e) => { faults.push(e.error.message); console.error(e.error.message); });
  return device;
}
/** What figures did for a while, as numbers. `id`: what was chosen in the page that stays open. */
async function taken(id = '') {
  const about = await fetch(`take.json?${id}`).then((r) => r.json());
  if (about.wrong) throw Object.assign(Error(about.wrong.what), about.wrong);
  return opened(about, new Float32Array(await fetch(`take.bin?${id}`).then((r) => r.arrayBuffer())));
}
const bring = async (file) => { const r = await fetch(`model/${encodeURIComponent(file)}`); if (!r.ok) throw Error(`${file} didn't come`); return new Uint8Array(await r.arrayBuffer()); };
async function began() {
  const [device, take] = await Promise.all([card(), taken()]), studio = new Studio(device, 'rgba8unorm', take, bring);
  await studio.load();
  return studio;
}
const FONT = 'system-ui, "Segoe UI", sans-serif', FIVE = ['front', 'front left', 'left', 'back', 'above'];

/** A sheet: `frames` beside each other, `sides` below each other, or for a single moment its sides in rows of `across`. Another version has a row of its own below each, or with
 *  `over` lies on the first. Gives a PNG in base64. */
async function sheet(studio, { frames, sides, tile: [w, h], across, title, note = '', show, lanes = 150, from, to, zoom = null, aim, over = false }) {
  zoom ??= studio.fits(frames, w / h);
  const sets = studio.leads.length < 2 ? [0] : over ? [null] : [0, 1], one = frames.length === 1, columns = one ? Math.min(across ?? 5, sides.length) : frames.length, lines = one ? Math.ceil(sides.length / columns) : sides.length, rows = lines * sets.length, head = 46, top = one ? 0 : 18, gap = 2;
  const width = columns * (w + gap) - gap, tall = rows * (h + gap) - gap, size = [width, tall], { device } = studio, fields = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) { const line = Math.floor(r / sets.length), side = sides[one ? line * columns + c : line]; if (side) fields.push({ i: frames[one ? 0 : c], side, set: sets[r % sets.length], field: [c * (w + gap), r * (h + gap), w, h], zoom, aim, thick: Math.min(1, h / 420) }); }
  const target = device.createTexture({ size, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }), seen = studio.render(target, width, tall, fields, { ...PLAIN, ...show });
  const row = Math.ceil(width * 4 / 256) * 256, back = device.createBuffer({ size: row * tall, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), work = device.createCommandEncoder();
  work.copyTextureToBuffer({ texture: target }, { buffer: back, bytesPerRow: row }, size);
  device.queue.submit([work.finish()]);
  await back.mapAsync(GPUMapMode.READ);
  const all = new Uint8Array(back.getMappedRange()), image = new ImageData(width, tall);
  for (let y = 0; y < tall; y++) image.data.set(all.subarray(y * row, y * row + width * 4), y * width * 4);
  back.destroy();
  target.destroy();
  const low = lanes ? lanes + studio.rows(from, to).length * ROW : 0, paper = new OffscreenCanvas(width, head + top + tall + (low ? low + 4 : 0)), g = paper.getContext('2d');
  g.fillStyle = '#12151b';
  g.fillRect(0, 0, paper.width, paper.height);
  const drawn = new OffscreenCanvas(width, tall);
  drawn.getContext('2d').putImageData(image, 0, 0);
  g.drawImage(drawn, 0, head + top);
  g.fillStyle = '#fff';
  g.textBaseline = 'top';
  g.font = `600 15px ${FONT}`;
  g.fillText(title, 8, 6);
  const end = g.measureText(title).width + 22;
  g.font = `13px ${FONT}`;
  g.fillStyle = '#ffd166';
  if (note) g.fillText(note, end, 8, width - end - 8);
  g.fillStyle = '#c9d1de';
  if (sets.length > 1 || over) g.fillText(`${studio.words(frames[0]).split('   ')[0]}   ${studio.leads.map((_, set) => `${studio.lead(set).label}: ${studio.words(frames[0], set).split('   ').slice(1, 3).join('  ')}`).join('   |   ')}`, 8, 26, width - 16);
  else g.fillText(one ? studio.words(frames[0]) : `steps ${frames[0] + studio.take.first} to ${frames.at(-1) + studio.take.first}   ${studio.words(frames[0])}`, 8, 26, width - 16);
  g.save();
  g.translate(0, head + top);
  for (const [k, s] of seen.entries()) studio.label(g, s, { ...PLAIN, ...show }, { small: h < 300, name: one || k % columns === 0 ? `${s.side}${s.set === 1 ? `  ${studio.lead(1).label}` : ''}` : false });
  g.restore();
  if (!one) frames.forEach((i, c) => { g.fillStyle = '#8a93a3'; g.font = `12px ${FONT}`; g.textBaseline = 'top'; const clip = studio.take.figures[0].clip(i), text = `${i + studio.take.first}${clip ? `  ${clip.name}` : ''}`; g.fillText(text, c * (w + gap) + 4, head + 3, w - 6); });
  if (lanes) studio.lanes(g, [0, head + top + tall + 4, width, low], { from, to, shown: frames });
  const bytes = new Uint8Array(await (await paper.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { png: btoa(s), width: paper.width, height: paper.height, wrong: faults };
}

/** For somebody who looks at it. `again(with the version before)`: brings the same once more. */
function live(studio, { again }) {
  const { device } = studio, canvas = $('#picture'), over = $('#over'), lanes = $('#lanes'), context = canvas.getContext('webgpu'), g = over.getContext('2d'), l = lanes.getContext('2d'), names = Object.keys(SIDES);
  context.configure({ device, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT, alphaMode: 'opaque' });
  const show = { ...PLAIN, ghosts: 0 }, state = { i: 0, plays: false, rate: 1, turn: Math.PI * 0.75, tilt: 0.16, zoom: 1, all: true, side: null, follows: true, over: params.has('over'), before: false };
  let take = studio.take;
  let dirty = true, lane = null, last = 0, part = 0;
  const toggles = [['skin', 'T', 'body'], ['bones', 'B', 'bones'], ['axes', 'X', 'joint axes'], ['feet', 'F', 'planned feet'], ['path', 'P', 'ways'], ['clip', 'C', 'its clip alone'], ['held', 'H', 'what it holds'], ['lines', 'L', 'heights']];
  const keys = $('#keys'), button = (text, key, act, pressed) => { const b = keys.appendChild(document.createElement('button')); b.innerHTML = `${text}<kbd>${key}</kbd>`; b.onclick = () => { act(); b.blur(); }; if (pressed) b.look = () => b.setAttribute('aria-pressed', String(pressed())); return b; }, gap = () => { keys.appendChild(document.createElement('span')).className = 'gap'; };
  const acts = new Map(), on = (text, key, act, pressed) => { acts.set(key.toLowerCase(), act); return button(text, key, () => { act(); changed(); }, pressed); };
  const step = (n) => { state.plays = false; state.i = Math.max(0, Math.min(take.frames - 1, state.i + n)); };
  on('play', 'Space', () => { state.plays = !state.plays; if (state.plays && state.i >= take.frames - 1) state.i = 0; part = 0; last = performance.now(); }, () => state.plays);
  on('−1', '←', () => step(-1));
  on('+1', '→', () => step(1));
  on('slower', ',', () => { state.rate = Math.max(1 / 16, state.rate / 2); });
  on('faster', '.', () => { state.rate = Math.min(4, state.rate * 2); });
  gap();
  for (const [k, key, text] of toggles) on(text, key, () => { show[k] = !show[k]; }, () => show[k]);
  on('last poses', 'G', () => { show.ghosts = show.ghosts ? 0 : 5; }, () => show.ghosts > 0);
  gap();
  on('all sides', 'A', () => { state.all = !state.all; state.side = null; }, () => state.all);
  on('goes along', 'O', () => { state.follows = !state.follows; }, () => state.follows);
  on('as it was before', 'N', () => { if (!take.hasBefore) return; state.before = !state.before; again(state.before); }, () => state.before).hides = () => !take.hasBefore;
  on('over each other', 'V', () => { state.over = !state.over; }, () => state.over).hides = () => studio.leads.length < 2;
  function changed() { dirty = true; for (const b of keys.children) { b.look?.(); if (b.hides) b.hidden = b.hides(); } }
  let centreAt, every, most = 0;      // rows below the curves that leave room for the picture
  const resize = () => { const k = Math.min(devicePixelRatio || 1, 2); most = Math.max(0, Math.floor((innerHeight - 620) / ROW)); const low = `${230 + Math.min(most, studio.rows(0, take.frames - 1).length) * ROW}px`; if (lanes.style.height !== low) lanes.style.height = low; for (const c of [canvas, over]) { c.width = Math.max(64, Math.round(c.clientWidth * k)); c.height = Math.max(64, Math.round(c.clientHeight * k)); } lanes.width = Math.round(lanes.clientWidth * k); lanes.height = Math.round(lanes.clientHeight * k); dirty = true; };
  new ResizeObserver(resize).observe($('#stage'));
  resize();
  const known = new Map(), fits = (aspect) => { const k = aspect.toFixed(2); if (!known.has(k)) known.set(k, studio.fits(every, aspect)); return known.get(k); };
  const fieldsOf = (w, h) => {
    const sets = studio.leads.length < 2 ? [0] : state.over ? [null] : [0, 1], two = sets.length > 1, own = state.all ? Math.round(w * 0.36) : w, cw = Math.floor((w - own - 12) / 5), ch = Math.floor((h - 2) / 2);
    const free = sets.map((set, k) => {
      const f = studio.lead(set ?? 0), feet = state.follows ? f.feet(state.i) : centreAt, far = f.tall * (two ? 3.2 : 2.9) / state.zoom, aim = add(feet, [0, f.tall * 0.5, 0]), flat = Math.cos(state.tilt) * far, at = { i: state.i, set, field: two ? [0, k * (ch + 2), own, ch] : [0, 0, own, h] };
      return state.side ? { ...at, side: state.side, zoom: state.zoom } : { ...at, side: 'free', eye: add(aim, [wayOf(state.turn)[0] * flat, Math.sin(state.tilt) * far, wayOf(state.turn)[2] * flat]), at: aim, lens: 24 };
    });
    if (!state.all) return free;
    // of two versions five sides each, one version in each row
    return [...free, ...(two ? [0, 1].flatMap((set) => FIVE.map((side) => ({ side, set }))) : names.map((side) => ({ side, set: sets[0] }))).map(({ side, set }, k) => ({ i: state.i, side, set, field: [own + 2 + (k % 5) * (cw + 2), Math.floor(k / 5) * (ch + 2), cw, ch], thick: 0.8, zoom: fits(cw / ch) }))];
  };
  const paint = () => {
    const w = canvas.width, h = canvas.height, k = Math.min(devicePixelRatio || 1, 2), seen = studio.render(context.getCurrentTexture(), w, h, fieldsOf(w, h), show);
    g.clearRect(0, 0, w, h);
    for (const s of seen) studio.label(g, s, show, { name: s.set === 1 ? `${s.side}  ${studio.lead(1).label}` : s.side });
    l.setTransform(k, 0, 0, k, 0, 0);
    lane = studio.lanes(l, [0, 0, lanes.width / k, lanes.height / k], { from: 0, to: take.frames - 1, now: state.i, keys: ['hips', 'knees', 'elbows', 'lean', 'speed', 'down'], most });
    $('#words').textContent = `${studio.words(state.i)}   ${studio.leads.length > 1 ? `${studio.lead(1).label}: ${studio.words(state.i, 1).split('   ').slice(1).join('   ')}   ` : ''}${state.rate === 1 ? '' : `at ${state.rate < 1 ? `1/${1 / state.rate}` : state.rate} of its speed`}`;
    $('#why').textContent = take.making?.steps[state.i]?.says ?? '';
  };
  const frame = (now) => {
    if (state.plays) { part += (now - last) / 1000 * 60 * state.rate; const n = Math.floor(part); if (n) { part -= n; state.i += n; if (state.i >= take.frames) state.i = 0; dirty = true; } }
    last = now;
    if (dirty) { dirty = false; paint(); }
    requestAnimationFrame(frame);
  };
  /** The studio has another take. The same again stays at its step, in the same view. */
  const turnsTo = ({ same = false, at = 0 } = {}) => {
    const step = same ? state.i + take.first : at;
    take = studio.take;
    resize();
    state.i = Math.max(0, Math.min(take.frames - 1, step - take.first));
    if (!same) { state.plays = false; state.before = false; }
    centreAt = take.figures[0].feet(state.i);
    every = Array.from({ length: take.frames }, (_, i) => i).filter((i) => i % Math.max(1, Math.round(take.frames / 60)) === 0);
    known.clear();
    $('#title').textContent = take.title;
    changed();
  };
  const scrub = (e) => { if (lane) { state.plays = false; state.i = Math.max(0, Math.min(take.frames - 1, lane.at(e.offsetX))); changed(); } };
  lanes.onpointerdown = (e) => { lanes.setPointerCapture(e.pointerId); scrub(e); lanes.onpointermove = scrub; };
  lanes.onpointerup = () => { lanes.onpointermove = null; };
  canvas.onpointerdown = (e) => {
    const k = canvas.width / canvas.clientWidth, own = state.all ? Math.round(canvas.width * 0.36) : canvas.width;
    if (e.offsetX * k > own) { const f = fieldsOf(canvas.width, canvas.height).filter((f) => f.field[0] >= own).find(({ field: [x, y, w, h] }) => e.offsetX * k >= x && e.offsetX * k < x + w && e.offsetY * k >= y && e.offsetY * k < y + h); if (f) { state.side = state.side === f.side ? null : f.side; changed(); } return; }
    state.side = null;
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (m) => { state.turn -= m.movementX * 0.008; state.tilt = Math.max(-0.4, Math.min(1.5, state.tilt + m.movementY * 0.006)); changed(); };
  };
  canvas.onpointerup = () => { canvas.onpointermove = null; };
  canvas.onwheel = (e) => { e.preventDefault(); state.zoom = Math.max(0.3, Math.min(8, state.zoom * Math.exp(-e.deltaY * 0.001))); changed(); };
  addEventListener('keydown', (e) => { if (e.target.closest?.('input, select') || e.ctrlKey || e.metaKey || e.altKey) return; const key = { ' ': 'space', ArrowLeft: '←', ArrowRight: '→', Home: 'home', End: 'end' }[e.key] ?? e.key.toLowerCase(); if (key === 'home') step(-1e9); else if (key === 'end') step(1e9); else if (acts.has(key)) acts.get(key)(); else return; e.preventDefault(); changed(); });
  turnsTo({ at: params.has('at') ? Number(params.get('at')) : studio.take.first });
  requestAnimationFrame(frame);
  Object.assign(window, { pose: { state, show, changed } });
  return { turnsTo, state };
}

/** The page that stays open: its list, what is chosen in it, and the same again when something changed. */
async function workshop() {
  const list = await fetch('list.json').then((r) => r.json()), side = $('#list'), rows = new Map(), says = $('#says'), wrong = $('#wrong');
  document.body.classList.add('open');
  let id = null, v = 0, studio = null, page = null, turn = 0, quiet = false;
  const make = (tag, into, words = '', name = '') => { const e = into.appendChild(document.createElement(tag)); e.textContent = words; if (name) e.className = name; return e; };
  const tells = (words, kind = '') => { says.textContent = words; says.className = kind; };
  const fault = (w) => { wrong.textContent = w ? `${w.where ? `${w.where}: ` : ''}${w.what}${w.fix ? `  ${w.fix}` : ''}` : ''; };
  const words = (k) => new URLSearchParams(k).get('clip')?.replace(/^.*:/, '') || new URLSearchParams(k).get('play') || new URLSearchParams(k).get('mark') || k;
  /** Brings what is chosen. `same`: it is the one that is shown already, as it is now. */
  async function bringIt({ same = false, before = false } = {}) {
    const mine = ++turn;
    tells(same ? 'taken anew ..' : `${words(id)} ..`, 'works');
    try {
      const take = await taken(`${id}${before ? '&before' : ''}`);
      if (mine !== turn) return;
      if (studio) await studio.change(take); else { studio = new Studio(await card(), 'rgba8unorm', take, bring); await studio.load(); }
      if (mine !== turn) return;
      v = take.v;
      if (!page) { page = live(studio, { again: (b) => bringIt({ same: true, before: b }) }); $('#no')?.remove(); } else page.turnsTo({ same, at: take.first });
      fault(null);
      tells(`taken ${take.at} in ${(take.ms / 1000).toFixed(1)} s`);
      there(take);
      $('#notes').textContent = take.notes?.join(' ') ?? '';
    } catch (e) { if (mine === turn) { fault(e.what ? e : { what: e.message }); tells('not taken', 'bad'); } }
  }
  function choose(next) {
    if (next === id) return;
    rows.get(id)?.removeAttribute('aria-current');
    id = next;
    const row = rows.get(id) ?? rows.get(plain(id));
    row?.setAttribute('aria-current', 'true');
    if (row) { const d = row.closest('details'); if (d) d.open = true; row.scrollIntoView({ block: 'nearest' }); }
    history.replaceState(null, '', `#${id}`);
    bringIt();
  }
  /** The same without the figure and the stretch: that is what the list knows. */
  const plain = (k) => { const q = new URLSearchParams(k); for (const n of ['who', 'from']) q.delete(n); return q.toString(); };
  const but = (more) => { const q = new URLSearchParams(id); for (const [k, x] of Object.entries(more)) { if (x === null) q.delete(k); else q.set(k, x); } return q.toString(); };
  /** Who else is in this play, the other stretches of it, and the other figures that a movement can be put on. */
  function there(take) {
    const bar = $('#there'), q = new URLSearchParams(id), chip = (text, on, act) => { const b = make('button', bar, text); b.setAttribute('aria-pressed', String(on)); b.onclick = () => { act(); b.blur(); }; };
    bar.textContent = '';
    if (q.has('clip')) { const file = q.get('clip').replace(/:[^:]*$/, ''), f = list.files.find((x) => x.file === file); for (const g of [...new Set([f?.on, ...list.figures].filter(Boolean))]) chip(`on ${g.replace(/\.glb$/, '')}`, (q.get('on') ?? f?.on ?? file) === g, () => choose(but({ on: g }))); return; }
    for (const t of take.there) chip(`${t.number} ${t.file.replace(/\.glb$/, '')}`, t.lead, () => choose(but({ who: String(t.number) })));
    if (take.first > 0) chip('◂ earlier', false, () => choose(but({ from: String(Math.max(0, take.first - 1200)) })));
    if (take.frames > 1200) chip('later ▸', false, () => choose(but({ from: String(take.first + 1200) })));
  }
  const group = (name, many, open = false) => { const d = make('details', side), s = make('summary', d, name); make('i', s, String(many)); d.open = open; return d; };
  const row = (into, text, key, note = '') => { const b = make('button', into, text); b.title = note || text; if (note) make('i', b, note); b.onclick = () => { choose(key); b.blur(); }; rows.set(key, b); };
  const key = (o) => new URLSearchParams(o).toString();
  if (list.extra.some((x) => x.clips.length)) { const all = list.extra.filter((x) => x.clips.length), d = group('named here', all.length, true); for (const x of all) for (const c of x.clips) row(d, c || x.file, key({ clip: `${x.file}:${c}` })); }
  if (list.plays.length) { const d = group('plays', list.plays.length, true); for (const p of list.plays) row(d, p, key({ play: p })); }
  if (list.marks.length) { const d = group('marks', list.marks.length); for (const m of list.marks) row(d, m.name, key({ mark: m.name }), m.note); }
  for (const f of list.files.toSorted((a, b) => !!a.like - !!b.like)) { const d = group(f.file.replace(/\.glb$/, ''), f.clips.length); if (f.like) d.className = 'like'; for (const c of f.clips) row(d, c, key({ clip: `${f.file}:${c}`, ...(f.on && f.on !== f.file && { on: f.on }) })); }
  $('#find').oninput = (e) => {
    const all = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const d of side.querySelectorAll('details')) { let n = 0; const file = d.querySelector('summary').textContent.toLowerCase(); for (const b of d.querySelectorAll('button')) { const on = all.every((w) => `${file} ${b.textContent.toLowerCase()}`.includes(w)); b.hidden = !on; n += on; } d.hidden = !n; if (all.length) d.open = n > 0; }
  };
  $('#find').onkeydown = (e) => { if (e.key === 'Enter') [...side.querySelectorAll('details:not([hidden]) button:not([hidden])')][0]?.click(); if (e.key === 'Escape') { e.target.value = ''; e.target.oninput(e); e.target.blur(); } };
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h) choose(h); });
  const some = location.hash.slice(1) || list.first || [...rows.keys()][0];
  if (some) choose(some); else tells('this game has no plays and no movements yet');
  /** Asks whether what is shown is still what the folder has. */
  const asks = async () => {
    try {
      if (id && !document.hidden && !quiet) {
        quiet = true;
        const now = await fetch(`now.json?${id}`).then((r) => r.json());
        if (now.wrong && !now.busy) { fault(now.wrong); tells('not taken: this is the last that was whole', 'bad'); } else if (now.busy && v) tells(now.busy === 'builds' ? 'something changed: builds ..' : 'something changed: plays ..', 'works');
        else if (v && now.v && now.v !== v) { v = now.v; await bringIt({ same: true, before: page?.state.before }); } else if (v && !now.busy && says.className) { fault(null); tells('as in the folder'); }
      }
    } catch { tells('orc pose has ended', 'bad'); } finally { quiet = false; }
    setTimeout(asks, 500);
  };
  setTimeout(asks, 500);
}

if (params.has('sheet')) { const studio = began(); window.sheet = async (spec) => sheet(await studio, spec); } else workshop().catch((e) => { const no = document.createElement('div'); no.id = 'no'; no.textContent = e.message; $('#stage').append(no); });
