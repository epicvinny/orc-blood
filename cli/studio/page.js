// The page of orc pose. With ?sheet it only answers orc, which wants a picture of some moments from some sides. Else somebody looks at the take here: all sides at once beside a
// free one, forwards and backwards in any speed, with bones, feet, ways and the last poses over it.
import { PLAIN, SIDES, Studio } from './scene.js';
import { opened } from './take.js';
import { add, wayOf } from './space.js';

const params = new URLSearchParams(location.search), $ = (q) => document.querySelector(q);
async function card() {
  if (!navigator.gpu) throw Error('This browser has no WebGPU.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', ...(params.has('software') && { forceFallbackAdapter: true }) });
  if (!adapter) throw Error('This browser gives no graphics card.');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', (e) => { (window.wrong ??= []).push(e.error.message); console.error(e.error.message); });
  return device;
}
async function began() {
  const [device, about, floats] = await Promise.all([card(), fetch('take.json').then((r) => r.json()), fetch('take.bin').then((r) => r.arrayBuffer())]);
  const studio = new Studio(device, 'rgba8unorm', opened(about, new Float32Array(floats)), async (file) => { const r = await fetch(`model/${encodeURIComponent(file)}`); if (!r.ok) throw Error(`${file} didn't come`); return new Uint8Array(await r.arrayBuffer()); });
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
  const paper = new OffscreenCanvas(width, head + top + tall + (lanes ? lanes + 4 : 0)), g = paper.getContext('2d');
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
  if (lanes) studio.lanes(g, [0, head + top + tall + 4, width, lanes], { from, to, shown: frames });
  const bytes = new Uint8Array(await (await paper.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { png: btoa(s), width: paper.width, height: paper.height, wrong: window.wrong ?? [] };
}

/** For somebody who looks at it. */
async function live(studio) {
  const { take, device } = studio, canvas = $('#picture'), over = $('#over'), lanes = $('#lanes'), context = canvas.getContext('webgpu'), g = over.getContext('2d'), l = lanes.getContext('2d'), names = Object.keys(SIDES);
  context.configure({ device, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT, alphaMode: 'opaque' });
  const show = { ...PLAIN, ghosts: 0 }, state = { i: Math.max(0, Math.min(take.frames - 1, Number(params.get('at') ?? 0) - (params.has('at') ? take.first : 0))), plays: false, rate: 1, turn: Math.PI * 0.75, tilt: 0.16, zoom: 1, all: true, side: null, follows: true, over: params.has('over') };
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
  if (studio.leads.length > 1) on('over each other', 'V', () => { state.over = !state.over; }, () => state.over);
  function changed() { dirty = true; for (const b of keys.children) b.look?.(); }
  const centreAt = take.figures[0].feet(state.i), every = Array.from({ length: take.frames }, (_, i) => i).filter((i) => i % Math.max(1, Math.round(take.frames / 60)) === 0);
  const resize = () => { const k = Math.min(devicePixelRatio || 1, 2); for (const c of [canvas, over]) { c.width = Math.max(64, Math.round(c.clientWidth * k)); c.height = Math.max(64, Math.round(c.clientHeight * k)); } lanes.width = Math.round(lanes.clientWidth * k); lanes.height = Math.round(lanes.clientHeight * k); dirty = true; };
  new ResizeObserver(resize).observe($('#stage'));
  resize();
  const known = new Map(), fits = (aspect) => { const k = aspect.toFixed(2); if (!known.has(k)) known.set(k, studio.fits(every, aspect)); return known.get(k); };
  const fieldsOf = (w, h) => {
    const sets = studio.leads.length < 2 ? [0] : state.over ? [null] : [0, 1], two = sets.length > 1, own = state.all ? Math.round(w * 0.36) : w, cw = Math.floor((w - own - 12) / 5), ch = Math.floor((h - 2) / 2);
    const free = sets.map((set, k) => {
      const f = studio.lead(set ?? 0), feet = state.follows ? f.feet(state.i) : centreAt, far = f.tall * (two ? 2.5 : 2.9) / state.zoom, aim = add(feet, [0, f.tall * 0.5, 0]), flat = Math.cos(state.tilt) * far, at = { i: state.i, set, field: two ? [0, k * (ch + 2), own, ch] : [0, 0, own, h] };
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
    lane = studio.lanes(l, [0, 0, lanes.width / k, lanes.height / k], { from: 0, to: take.frames - 1, now: state.i, keys: ['hips', 'knees', 'elbows', 'lean', 'speed', 'down'] });
    $('#words').textContent = `${studio.words(state.i)}   ${studio.leads.length > 1 ? `${studio.lead(1).label}: ${studio.words(state.i, 1).split('   ').slice(1).join('   ')}   ` : ''}${state.rate === 1 ? '' : `at ${state.rate < 1 ? `1/${1 / state.rate}` : state.rate} of its speed`}`;
  };
  const frame = (now) => {
    if (state.plays) { part += (now - last) / 1000 * 60 * state.rate; const n = Math.floor(part); if (n) { part -= n; state.i += n; if (state.i >= take.frames) state.i = 0; dirty = true; } }
    last = now;
    if (dirty) { dirty = false; paint(); }
    requestAnimationFrame(frame);
  };
  $('#title').textContent = take.title;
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
  addEventListener('keydown', (e) => { const key = { ' ': 'space', ArrowLeft: '←', ArrowRight: '→', Home: 'home', End: 'end' }[e.key] ?? e.key.toLowerCase(); if (key === 'home') step(-1e9); else if (key === 'end') step(1e9); else if (acts.has(key)) acts.get(key)(); else return; e.preventDefault(); changed(); });
  changed();
  requestAnimationFrame(frame);
  Object.assign(window, { pose: { state, show, changed } });
}

const studio = began();
if (params.has('sheet')) window.sheet = async (spec) => sheet(await studio, spec);
else studio.then(live).catch((e) => { const no = document.createElement('div'); no.id = 'no'; no.textContent = e.message; $('#stage').append(no); });
