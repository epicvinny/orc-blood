// One material changes size as a whole. In play, reads never hold up a frame.
// The small PNGs stay bound until the first complete set arrives, and on any error.
const MB = 1000000;
const BUDGET = [250, 450, 750, 1250];
const MAX = [512, 1024, 2048, 4096];
const ANISO = [2, 4, 8, 16];
// A leaf seen at a slant closes its gaps with a single tap. A second one opens them again for a hundredth of the picture's time.
const CUTOUT = [1, 1, 1, 2];
const FORMATS = {
  bc: ['bc7-rgba-unorm-srgb', 'bc5-rg-unorm', 'bc7-rgba-unorm'],
  etc: ['etc2-rgba8unorm-srgb', 'eac-rg11unorm', 'etc2-rgba8unorm'],
};
const sideOf = (p) => Math.max(p.width, p.height);
const hex = (word) => [0, 8, 16, 24].map((n) => ((word >>> n) & 255).toString(16).padStart(2, '0')).join('');

export function surfaceSizes(width, height) {
  const levels = [];
  let bytes = 0;
  for (;;) {
    const w = Math.ceil(width / 4) * 4, h = Math.ceil(height / 4) * 4;
    levels.push({ width, height, w, h, bytes: w * h });
    if (width === 1 && height === 1) break;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
  for (let i = levels.length - 1; i >= 0; i--) levels[i].total = (bytes += levels[i].bytes);
  return levels;
}

function picture(host, words, place) {
  const [id, tag, size] = words;
  const original = host.get(id, 'texture');
  if (!tag || original.texture.width < 2) return { original };
  const width = size & 65535, height = size >>> 16, use = (tag >>> 16) & 255, family = (tag >>> 8) & 255;
  const flags = tag >>> 24;
  if ((tag & 255) !== 1 || family < 1 || family > 3 || width < 1 || height < 1 || width > 4096 || height > 4096 || use !== (place === 3 ? 0 : place) || flags > (place === 0 ? 1 : 0)) throw Error('bad packed picture description');
  const features = host.device.features;
  const type = (family & 1) && features.has('texture-compression-bc') ? 'bc' : (family & 2) && features.has('texture-compression-etc2') ? 'etc' : null;
  if (!type) throw Error('the card has no format for this picture');
  const levels = surfaceSizes(width, height), key = [...words.subarray(3, 7)].map(hex).join('');
  const tail = levels.findIndex((s) => sideOf(s) <= 256);
  if (sideOf(levels[0]) <= 128) return { original };
  if (levels.slice(0, tail + 1).some((s) => s.width % 4 || s.height % 4)) throw Error('use sides with whole blocks through the first 256 pixels');
  return { original, levels, tail, masked: flags === 1, format: FORMATS[type][use], file: `surfaces/${key}.${type}` };
}

// Aim just ahead of the eye. Don't change back and forth on either side of a boundary.
export function wanted(pixels, current, cap) {
  // An ordinary material may borrow the atlas without having any larger sizes of its own.
  if (pixels <= 0 || cap <= 128) return 128;
  let n = 256;
  while (n < cap) {
    // One more level on a 2048 square costs 16 MiB per map. Wait until
    // the view fills it, then keep the larger one through small changes.
    const threshold = n >= 2048 ? (current > n ? 0.8 : 1) : (current > n ? 0.46 : 0.75);
    if (pixels <= n * threshold) break;
    n *= 2;
  }
  return n;
}

// The exact size is known from the dimensions. A full file is always raw, even
// if its first two bytes happen to look like gzip. Bound the output as we read.
async function unpack(bytes, expected, signal) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'), { signal }).getReader();
  const result = new Uint8Array(expected);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result.subarray(0, at);
    if (at + value.length > expected) {
      await reader.cancel();
      throw Error('the compressed picture has too many blocks');
    }
    result.set(value, at);
    at += value.length;
  }
}

export class SurfacePool {
  constructor(host, settings) {
    this.host = host;
    this.settings = settings;
    this.groups = new Map();
    this.samplers = new Map();
    this.bytes = 0;
    this.pending = null;
    this.upload = null;
    this.peak = 0;
  }
  get level() { return this.choice ?? Math.max(0, Math.min(3, this.settings.level())); }
  ask(w) {
    if (w.length < 32 || w.length > 34) throw Error('incomplete surface request');
    if (w.length === 34 && w[33] > 7) throw Error('invalid texture quality');
    this.choice = w.length === 34 ? w[33] & 3 : undefined;
    const [id, layout, uniform, pixels] = w, group = this.host.get(id, 'group');
    let g = this.groups.get(id);
    if (g?.group !== group) {
      if (g) this.drop(g);
      const maps = [];
      g = { id, group, layout: this.host.get(layout, 'layout').layout, base: group.group, uniform: uniform ? this.host.get(uniform, 'buffer').buffer : null, maps, side: 128, fade: 0, idle: 0 };
      this.groups.set(id, g);
      try {
        for (let k = 0; k < 4; k++) maps.push(picture(this.host, w.subarray(4 + k * 7, 11 + k * 7), k));
        g.cap = Math.max(128, ...maps.filter((m) => m.levels).map((m) => 256 << m.tail));
      } catch (e) { this.failed(g, e); }
    }
    g.shared = w.length === 33 || (w.length === 34 && w[33] >= 4);
    g.source = w[32] || 0;
    g.pixels = pixels;
  }
  failed(g, error) {
    g.failed = true;
    this.host.onProblem({ kind: 'file', text: `Surface group ${g.id}: ${error.message}. Keeping the last complete size.` });
  }
  drop(g) {
    g.dead = true;
    this.groups.delete(g.id);
    g.group.group = g.base;
    // No surviving bind group may refer to the old atlas after its release.
    for (const user of this.groups.values()) if (user.bound === g) {
      user.bound = null;
      user.group.group = user.base;
    }
    if (this.upload?.g === g) this.cancel();
    if (this.pending?.g === g) this.pending.controller.abort();
    for (const m of g.maps) if (m.live) {
      m.live.texture.destroy();
      this.bytes -= m.levels[m.live.top].total;
    }
  }
  clear() {
    for (const g of this.groups.values()) this.drop(g);
    this.samplers.clear();
    this.choice = this.lastLevel = undefined;
    this.redraw = false;
    this.peak = 0;
  }
  sampler(fade, masked = false) {
    // A cutout samples its edge again for depth and for every shadow. Keep those passes in step.
    const taps = (masked ? CUTOUT : ANISO)[this.level];
    const key = 16 * taps + fade;
    if (!this.samplers.has(key)) this.samplers.set(key, this.host.device.createSampler({
      addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat',
      magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
      maxAnisotropy: taps, lodMinClamp: fade / 8,
    }));
    return this.samplers.get(key);
  }
  bind(g) {
    const source = this.groups.get(g.source);
    g.bound = source;
    if ((!source && g.side === 128) || (g.source && !source)) { g.group.group = g.base; return; }
    const entries = g.maps.map((m, binding) => ({ binding, resource: m.live?.view ?? m.original.view }));
    entries.push({ binding: 4, resource: this.sampler(g.fade, g.maps[0].masked) });
    if (g.uniform) entries.push({ binding: 5, resource: { buffer: g.uniform } });
    if (g.shared) {
      const maps = source?.maps ?? g.maps;
      if (!maps[0] || !maps[2]) { g.group.group = g.base; return; }
      entries.push({ binding: 6, resource: maps[0].live?.view ?? maps[0].original.view },
        { binding: 7, resource: maps[2].live?.view ?? maps[2].original.view },
        { binding: 8, resource: this.sampler(source?.fade ?? 0) });
    }
    g.group.group = this.host.device.createBindGroup({ layout: g.layout, entries });
  }
  rebind(g) {
    this.bind(g);
    for (const user of this.groups.values()) if (user.source === g.id) this.bind(user);
  }
  // A change adds just one larger level. The other levels stay on the card, including on a demotion.
  plan(g, side) {
    let bytes = 0;
    const changes = [];
    for (const m of g.maps) {
      if (!m.levels) continue;
      const top = Math.max(0, m.tail - Math.log2(side / 256));
      if (top === m.live?.top) continue;
      if (side === 128) { changes.push({ m }); continue; }
      const level = m.levels[top];
      bytes += level.total;
      const name = !m.live || top < m.live.top ? `${m.file}.${top}.bin` : null;
      changes.push({ m, top, level, name });
    }
    return { g, side, changes, bytes };
  }
  start(plan) {
    const { g, changes } = plan, controller = new AbortController();
    const request = async (c) => {
      if (!c.name) return;
      const expected = c.top === c.m.tail ? c.level.total : c.level.bytes;
      const r = await this.settings.read(c.name, controller.signal);
      let data = new Uint8Array(r);
      if (data.length < expected && data[0] === 31 && data[1] === 139) data = await unpack(data, expected, controller.signal);
      if (data.length !== expected) throw Error(`${c.name} needs ${expected} bytes`);
      c.data = data;
    };
    const done = Promise.all(changes.map(request)).then(() => {
      if (!g.dead && !controller.signal.aborted) this.upload = { ...plan, at: 0 };
    }).catch((e) => {
      if (controller.signal.aborted) return;
      controller.abort();
      if (!g.dead) this.failed(g, e);
    }).finally(() => { this.pending = null; });
    this.pending = { g, done, controller, side: plan.side, bytes: plan.bytes };
  }
  cancel() {
    for (const c of this.upload.changes) if (c.next) { c.next.texture.destroy(); this.bytes -= c.level.total; }
    this.upload = null;
  }
  // Stream strips of whole blocks. A 4096 map never enters the command stream or the Wasm heap.
  transfer(budget) {
    const { device } = this.host, job = this.upload, { g, changes, side } = job;
    while (job.at < changes.length) {
      const c = changes[job.at], { m, top, level, data } = c;
      if (!level) { job.at++; continue; }
      if (!c.next) {
        const texture = device.createTexture({ size: [level.width, level.height], mipLevelCount: m.levels.length - top, format: m.format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
        c.next = { texture, view: texture.createView(), top };
        this.bytes += level.total;
        this.peak = Math.max(this.peak, this.bytes);
        c.index = top;
        c.row = c.offset = 0;
        if (m.live) {
          const cmd = device.createCommandEncoder();
          for (let i = Math.max(top, m.live.top); i < m.levels.length; i++) {
            const { w, h } = m.levels[i];
            cmd.copyTextureToTexture({ texture: m.live.texture, mipLevel: i - m.live.top }, { texture, mipLevel: i - top }, [w, h]);
          }
          device.queue.submit([cmd.finish()]);
        }
      }
      while (data && c.offset < data.length) {
        const { w, h } = m.levels[c.index], pitch = w * 4;
        const rows = Math.min(h / 4 - c.row, Math.floor(budget / pitch));
        if (!rows) return;
        device.queue.writeTexture({ texture: c.next.texture, mipLevel: c.index - top, origin: [0, c.row * 4] },
          data, { offset: c.offset, bytesPerRow: pitch }, [w, rows * 4]);
        c.offset += pitch * rows;
        c.row += rows;
        budget -= pitch * rows;
        if (c.row === h / 4) { c.index++; c.row = 0; }
      }
      job.at++;
      if (budget <= 0) return;
    }
    for (const { m, next } of changes) {
      if (m.live) { this.bytes -= m.levels[m.live.top].total; m.live.texture.destroy(); }
      m.live = next;
    }
    g.fade = side > g.side && !this.settings.tool ? 8 : 0;
    g.side = side;
    g.idle = 0;
    this.rebind(g);
    if (this.settings.tool) this.redraw = true;
    this.upload = null;
  }
  tick() {
    const level = this.level, room = BUDGET[level] * MB - this.host.textureBytes;
    // A setting can change while a read is in flight, or other textures can take its space.
    if (this.pending && this.pending.side > this.pending.g.side &&
        (this.pending.side > MAX[level] || this.pending.bytes + this.bytes > room)) this.pending.controller.abort();
    if (this.upload && this.upload.side > this.upload.g.side &&
        (this.upload.side > MAX[level] || this.bytes > room || this.upload.total > room)) this.cancel();
    // A change of quality also affects materials already at their final size.
    if (level !== this.lastLevel) {
      if (this.lastLevel !== undefined) {
        for (const g of this.groups.values()) if (!g.failed) this.bind(g);
      }
      this.lastLevel = level;
    }
    // One download and one allocation for every material borrowing the same atlas.
    for (const g of this.groups.values()) if (g.source) {
      const source = this.groups.get(g.source);
      if (!source) continue;
      source.pixels = Math.max(source.pixels, g.pixels);
      if (source !== g.bound && !g.failed) this.bind(g);
    }
    let best = null, priority = -1;
    for (const g of this.groups.values()) {
      if (this.host.objects.get(g.id) !== g.group) { this.drop(g); continue; }
      if (g.failed) continue;
      const cap = Math.min(MAX[level], g.cap);
      const pressure = g.side > 128 && (this.bytes > room || g.side > cap);
      if (g.fade && !pressure) { g.fade--; this.rebind(g); continue; }
      const target = wanted(g.pixels, g.side, cap);
      if (target < g.side) g.idle++;
      else g.idle = 0;
      if (this.pending || this.upload) continue;
      const less = pressure || (target < g.side && (g.idle > 60 || this.settings.tool));
      if (!less && target <= g.side) continue;
      const score = less ? 1e9 - g.pixels : g.pixels / g.side;
      if (score <= priority) continue;
      let plan = this.plan(g, less ? g.side / 2 : g.side * 2);
      if (plan.bytes + this.bytes > room) {
        if (!less) continue;
        plan = this.plan(g, 128);
      }
      priority = score;
      best = plan;
    }
    if (this.upload) this.transfer(this.settings.tool ? Infinity : 512 * 1024);
    else if (best) this.start({ ...best, total: this.bytes + best.bytes });
  }
  async settle() {
    // The last draw may have finished an upload after recording its passes.
    // Draw with the new size even if that upload left no other job in flight.
    let changed = !!this.redraw;
    if (changed && !this.pending && !this.upload) this.tick();
    while (this.pending || this.upload) {
      if (this.pending) await this.pending.done;
      this.tick();
      if (!this.pending && !this.upload) this.tick();
      changed = true;
    }
    this.redraw = false;
    return changed;
  }
}
