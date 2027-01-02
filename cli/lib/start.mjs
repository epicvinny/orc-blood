// Measure the page a player gets, including the wait for the driver. There must
// be no visit to the tool page (or second game) to warm up the first one.
import { launch } from './browser.mjs';
import { mustAgree } from './agree.mjs';
import { serve } from './open.mjs';
import { stopped } from './say.mjs';

/** Beginning of the first whole second without a gap above 25 ms. */
export function smooth(first, frames) {
  let since = first, last = first;
  for (const now of frames) {
    if (now - last > 25.0001) since = now;
    if (now - since >= 1000) return since;
    last = now;
  }
  return null;
}

// Installed only in the measuring browser. Times from navigation, including
// overlapping waits. Synchronous WebGPU calls can return before compilation.
function listen() {
  const now = () => performance.now(), rows = [], frames = [];
  let shown;
  const first = () => shown ??= performance.getEntriesByName('orc-first-picture')[0]?.startTime;
  performance.setResourceTimingBufferSize(10000);
  const row = (name, at, bytes = 0, file = '') => {
    const item = { name, at, ms: now() - at, bytes, file };
    rows.push(item);
    return item;
  };
  const wrap = (object, key, measure) => {
    const call = object[key];
    object[key] = function (...args) { return measure.call(this, () => call.apply(this, args), ...args); };
  };
  let card, game, host, file = '', beside;
  const pipelines = new WeakMap();
  if (!navigator.gpu) return;
  const pending = new WeakMap();
  wrap(Worker.prototype, 'postMessage', function (call, message) {
    const work = message?.job || message?.part !== undefined || message?.file && message?.bytes;
    // On the module message we can listen before the game. Its last
    // result can start a long chain of file deliveries in microtasks.
    if ((message?.module || work) && !pending.has(this)) {
      const jobs = [];
      pending.set(this, jobs);
      this.addEventListener('message', ({ data }) => {
        if (data.init) return;
        const job = jobs.shift();
        if (!job) return;
        const item = row(job.name, job.at, job.bytes, job.file);
        item.result = (data.result ?? (data.file ? data.head : data.commands))?.byteLength;
        if (data.part !== undefined) item.part = data.part;
      });
    }
    if (work) {
      pending.get(this).push({ at: now(), name: message.job ? 'worker' : message.file ? 'opening file' : 'opening part',
        file: message.file, bytes: (message.job ?? message.bytes)?.byteLength ?? 0 });
    }
    return call();
  });
  wrap(GPUAdapter.prototype, 'requestDevice', async function (call) {
    const at = now(), device = await call();
    row('requestDevice', at);
    card = { fallback: this.info?.isFallbackAdapter ?? this.isFallbackAdapter, vendor: this.info?.vendor, features: [...this.features] };
    return device;
  });
  wrap(WebAssembly, 'compile', async (call, code) => {
    const at = now(), module = await call();
    row('compile', at, code.byteLength);
    const [{ Game, Instance }, { Host }] = await Promise.all([import(location.origin + '/game.js'), import(location.origin + '/host.js')]);
    wrap(Instance.prototype, 'call', function (call, name, ...args) {
      if (first() !== undefined && name !== 'orc_file') return call();
      const at = now(), answer = call();
      if (name !== 'orc_want' || !answer) {
        const bytes = name === 'orc_file' || name === 'orc_job_done' ? args.at(-1) : name === 'orc_commands' || name === 'orc_batch' || name === 'orc_command_slice' || name === 'orc_job' ? answer : 0;
        row(name, at, bytes, file).wasm = this.memoryBytes();
      }
      return answer;
    });
    wrap(Game.prototype, 'give', function (call, i) {
      file = this.asked.get(i);
      try { return call(); } finally { file = ''; }
    });
    wrap(Game.prototype, 'draw', function (call) {
      game = this;
      if (first() !== undefined) frames.push(now());
      return call();
    });
    wrap(Host.prototype, 'run', function (call, stream) {
      host = this;
      if (first() !== undefined) return call();
      const at = now(), drawn = call();
      row('run', at, stream.length, file);
      return drawn;
    });
    wrap(Host.prototype, 'put', (call, id, object) => {
      const item = pipelines.get(object.pipeline);
      if (item) item.id = id;
      return call();
    });
    for (const method of ['startPipeline', 'pipelineBeside']) wrap(Host.prototype, method, (call, id) => {
      beside = id;
      try { return call(); } finally { beside = undefined; }
    });
    return module;
  });
  const shaders = new WeakMap();
  let shadersSeen = 0;
  wrap(GPUDevice.prototype, 'createShaderModule', (call, { code }) => {
    const at = now(), module = call();
    shaders.set(module, shadersSeen++);
    row('shader', at, code.length).shader = shaders.get(module);
    return module;
  });
  for (const name of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) {
    wrap(GPUDevice.prototype, name, (call, spec) => {
      const at = now(), made = call(), item = row(name, at);
      item.shader = shaders.get((spec.vertex ?? spec.compute).module);
      if (beside !== undefined) item.id = beside;
      if (made.then) made.then((pipeline) => { item.ready = now() - at; pipelines.set(pipeline, item); }, () => { item.failed = true; });
      else pipelines.set(made, item);
      return made;
    });
  }
  wrap(GPUQueue.prototype, 'writeTexture', (call, dest, data, layout, size) => {
    const at = now(), result = call();
    const bytes = (layout.bytesPerRow * (size.height ?? size[1])) / (/^(bc|etc2)/.test(dest.texture.format) ? 4 : 1);
    row('writeTexture', at, bytes || data.byteLength, file);
    return result;
  });
  wrap(GPUQueue.prototype, 'onSubmittedWorkDone', (call) => {
    const at = now(), work = call();
    if (first() === undefined) work.then(() => row('queue', at), () => {});
    return work;
  });
  window.opening = () => ({
    first: first(), paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    card, rows, frames, wasm: game?.memory(), gpu: host?.memory(),
    // A worker script can report a response before its start on the page's clock.
    files: performance.getEntriesByType('resource').map((r) => ({ file: new URL(r.name).pathname.slice(1), at: r.startTime, ms: r.duration < 0 ? null : r.duration, bytes: r.decodedBodySize, transfer: r.transferSize })),
  });
}

async function visit(page, url) {
  const errors = [], error = (e) => errors.push(e.message);
  page.on('pageerror', error);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => {
      const start = performance.getEntriesByName('orc-first-picture')[0];
      return (start && performance.now() >= start.startTime + 4000) || !document.querySelector('#stop').hidden;
    }, null, { timeout: 90000 });
    const result = await page.evaluate(() => document.querySelector('#stop').hidden && window.opening?.());
    if (errors.length || !result?.first || !result.frames.length || result.card?.fallback || !result.card) {
      const why = errors[0] || await page.locator('#stop').innerText() || 'no pictures from the graphics card';
      throw stopped(why, 'Open the game with orc open on a computer with a graphics card.');
    }
    result.smooth = smooth(result.first, result.frames);
    return result;
  } finally { page.off('pageerror', error); }
}

export async function start(game, wasm, { width, height, scene, level, seed }) {
  mustAgree(game);
  const { server } = await serve(game, { wasm, name: 'Game' }, 0, {}, () => {});
  let browser;
  try {
    browser = await launch({ card: true });
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(listen);
    const params = new URLSearchParams({ stats: '', level, ...(scene && { scene }), ...(seed !== undefined && { seed: String(seed) }) });
    const url = 'http://127.0.0.1:' + server.address().port + '/?' + params;
    const cold = await visit(page, url), warm = await visit(page, url);
    const describe = (name, r) => name + ': first picture ' + Math.round(r.first) + ' ms, smooth ' + (r.smooth === null ? 'not seen' : 'from ' + Math.round(r.smooth) + ' ms') + ', ' + (r.wasm / 1e6).toFixed(1) + ' MB wasm';
    return { verdict: 'pass', width, height, scene, level, cold, warm, problems: [], lines: [describe('Cold', cold), describe('Warm', warm)] };
  } finally {
    try { await browser?.close(); } finally { server.close(); server.closeAllConnections(); }
  }
}
