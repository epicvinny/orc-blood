// Only loaded on a development page with ?truth. Nothing here changes the game or its stream.
// A photograph starts from the settled kit pass. Reuse its actual vertex shader, including
// skinning and wind, and take the first hit before lighting, with all the original material inputs.
const FRAME = 2, THINGS = 7, DEPTH = 50, LIGHT = 51, AROUND = 96;
const HISTORY = 98001, IMAGE_SETUP = 98100;
const BOUNCE_PASS = 98420, NEAR_PASS = 98431;
const { GPUTextureUsage: T, GPUBufferUsage: B } = globalThis;
const fail = (why) => { throw Error('Cannot trace this picture. ' + why); };
const LIMIT = 'Only submitted opaque meshes and cutouts and their matching shadow instances participate. Secondary hits use a smaller colour map, flat normals and vertex material. Paths replace local bounce and mirrors and see only the main lamp list. The sky and later passes stay with the kit.';

export function photographer(host, samples) {
  if (!Number.isInteger(samples) || samples < 1 || samples > 4096) fail('Use ?truth=64 for 64 samples.');
  host.enablePrices();
  host.beside = false;
  const indices = new Map(), groups = new Map(), generated = new Set();
  let frozen, caption, overlays, paused = false, busy = false;
  return {
    get paused() { return paused || busy; },
    reads(usage) { return Boolean(usage & B.INDIRECT || (usage & B.STORAGE && usage & (B.VERTEX | B.INDEX))); },
    // Index buffers can arrive much earlier than the first photo. The other buffers stay on the card.
    record(stream) {
      const w = new Uint32Array(stream.buffer, stream.byteOffset, stream.length / 4);
      const shadow = [];
      let casting = false, instances, offset, index, things;
      for (let i = 0; i < w.length;) {
        const op = w[i], a = i + 2, id = w[a];
        i = a + w[i + 1];
        if (op === 1 && this.reads(w[a + 2])) generated.add(id);
        else if (op === 1 && (w[a + 2] & B.INDEX)) indices.set(id, new Uint32Array(w[a + 1] / 4));
        if (op === 2) { indices.delete(id); groups.delete(id); generated.delete(id); }
        if (op === 3 && indices.has(id)) indices.get(id).set(w.subarray(a + 3, i), w[a + 1] / 4);
        if (op === 10) groups.set(id, w[a + 3]);
        if (op === 3 && id === THINGS && w[a + 1] === 0) things = w.slice(a + 3, i);
        if (op === 12) {
          casting = id === 0 && w[a + 2] === 1;
          instances = index = undefined;
          if (id === 1 && w[a + 2] === LIGHT && w[a + 5]) frozen = { pass: w.slice(a - 2), shadow, things };
        }
        if (casting && op === 15 && id === 1) { instances = w[a + 1]; offset = w[a + 2]; }
        if (casting && op === 16) index = id;
        if (casting && op === 18 && instances === THINGS) shadow.push([index, w[a + 4], w[a + 1]]);
        if (casting && op === 34 && generated.has(instances)) shadow.push([index, offset / 80, 0, instances, id, w[a + 1]]);
      }
    },
    async picture(show = false) {
      if (!frozen) fail('No kit light pass. Take a picture with the plain painter.');
      const saved = frozen;
      const card = await readLists(host, generated);
      const scene = collect(host, saved, indices, groups, card);
      const resources = [];
      try {
        return await trace(host, scene, resources, samples, show ? (n) => {
          if (paused) document.title = n === 0 ? 'Preparing the picture' : `Picture ${n} / ${samples} · F8 to play`;
          return paused;
        } : null);
      } finally {
        frozen = saved;
        for (const item of resources) item.destroy();
      }
    },
    toggle(words, wrong) {
      const resume = () => {
        paused = false;
        document.title = caption;
        for (const [item, visibility] of overlays) item.style.visibility = visibility;
      };
      if (paused) { resume(); return; }
      if (busy || !frozen) return;
      caption = document.title;
      paused = busy = true;
      document.title = 'Preparing the picture';
      overlays = [words, ...document.querySelectorAll('#controls, #sound, #thumbs, #again')].map((item) => [item, item.style.visibility]);
      for (const [item] of overlays) item.style.visibility = 'hidden';
      this.picture(true).catch((e) => { resume(); wrong(e); }).finally(() => { busy = false; });
    },
  };
}

// Read the results of culling only when the frame is frozen. Repeating the computation
// could select different triangles or assign a different instance to the same slot.
async function readLists(host, generated) {
  const card = new Map();
  if (!generated.size) return card;
  const d = host.device, encoder = d.createCommandEncoder(), copies = [];
  try {
    for (const id of generated) {
      const { buffer } = host.get(id, 'buffer');
      const read = d.createBuffer({ size: buffer.size, usage: B.COPY_DST | B.MAP_READ });
      copies.push([id, read]);
      encoder.copyBufferToBuffer(buffer, 0, read, 0, buffer.size);
    }
    d.queue.submit([encoder.finish()]);
    for (const [id, read] of copies) {
      await read.mapAsync(GPUMapMode.READ);
      card.set(id, new Uint32Array(read.getMappedRange()).slice());
      read.unmap();
    }
  } finally { for (const [, read] of copies) read.destroy(); }
  return card;
}

export function indirect(card, id, offset) {
  const words = card.get(id), i = offset / 4;
  if (!words || !Number.isInteger(i) || i < 0 || i + 5 > words.length) fail('Missing indirect draw arguments.');
  return words.subarray(i, i + 5);
}

// Read only the opaque pass. The tail (water, glass, sprites, glow, tone and edges) runs again
// on the traced light, so an exposure change affects the ordinary and the reference picture alike.
function collect(host, { pass: w, shadow, things }, indices, groups, card) {
  const draws = [], textures = [], bound = [], slots = [];
  let pipeline, index, key, indexBuffer, offset, vertices = 0, triangles = 0, indirectTriangles = 0;
  for (let i = 0; i < w.length;) {
    const op = w[i], a = i + 2, id = w[a];
    i = a + w[i + 1];
    if (op === 13) pipeline = id;
    if (op === 14) bound[id] = w[a + 1];
    if (op === 15) slots[id] = [w[a + 1], w[a + 2]];
    if (op === 16) { key = id; index = card.get(id) ?? indices.get(id); indexBuffer = host.get(id, 'buffer').buffer; offset = w[a + 1] / 4; }
    if (op === 18 || op === 34) {
      const [length, n, begin, bias, first] = op === 18 ? w.subarray(a, a + 5) : indirect(card, id, w[a + 1]);
      if (!length || !n) continue;
      const { spec, shader } = host.get(pipeline, 'pipeline'), { code } = host.get(shader, 'shader');
      if (!code.includes('fn light_at(p: Point)')) fail('An indexed draw has its own material shader. Use the kit shaders.');
      const start = offset + begin, base = bias | 0;
      if (!index || start + length > index.length || length % 3) fail('The triangle index list is missing or incomplete.');
      const list = index.subarray(start, start + length);
      let count = 0;
      for (const k of list) count = Math.max(count, k + base + 1);
      const texture = groups.get(bound[2]);
      if (texture == null) fail('No colour group for an opaque mesh.');
      if (!textures.includes(texture)) textures.push(texture);
      const sheet = textures.indexOf(texture);
      const layer = code.includes('fn on_ground(');
      const mask = code.includes('paint.a < 0.5') || code.includes('paint.a * p.mask.z');
      const leaf = code.includes('out.face = 2u;');
      draws.push({ pipeline, spec, code, key, indexBuffer, indexOffset: start * 4, groups: bound.slice(0, 4), slots: slots.slice(0, spec[11]),
        list, n, base, first, count, from: vertices, tag: (layer ? 0 : sheet + 1) | (mask ? 65536 : 0) | (leaf ? 131072 : 0) });
      vertices += count * n;
      triangles += length / 3 * n;
      if (op === 34) indirectTriangles += length / 3 * n;
    }
    if (op === 19) {
      if (!triangles) fail('There are no solid triangles in this view.');
      const bytes = (a, b) => new Uint8Array(w.buffer, a * 4, (b - a) * 4);
      // The painter compacts each cascade separately. A tree behind the camera can still
      // stand between a surface and the sun. Reuse the light material of its visible siblings.
      const visible = triangles;
      for (const draw of casters(draws, things, shadow, card)) {
        draws.push({ ...draw, from: vertices });
        triangles += draw.list.length / 3 * draw.n;
        vertices += draw.count * draw.n;
      }
      return { draws, triangles, indirectTriangles, extra: triangles - visible, vertices, textures, sun: groups.get(draws[0].groups[1]), main: bytes(0, i), ...photoPasses(bytes(i, w.length)) };
    }
  }
  fail('The kit light pass is incomplete.');
}

// The paths already supply bounce and reflections. Only the game needs its approximation,
// including when we restore its history. Keep later draws into the same colour target.
function withoutBounce(bytes) {
  const w = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  let start = 0, used = 0, skip = false;
  for (let i = 0; i < w.length;) {
    if (w[i] === 12) start = used;
    if (w[i] === 13) {
      const pipeline = w[i + 2];
      if ((pipeline >= BOUNCE_PASS && pipeline <= BOUNCE_PASS + 2) || pipeline === NEAR_PASS) skip = true;
    }
    const length = w[i + 1] + 2;
    if (w[i] === 19 && skip) {
      used = start;
      skip = false;
    } else {
      if (i !== used) w.copyWithin(used, i, i + length);
      used += length;
    }
    i += length;
  }
  return bytes.subarray(0, used * 4);
}

// Keep the lens and the current subpixel shift, but do not mix a moving picture into a still.
// The kit saves raw history separately. The photo must never replace it, even for one frame.
export function photoPasses(frame) {
  const source = new Uint32Array(frame.buffer, frame.byteOffset, frame.length / 4);
  // The first picture at a size can make the water group after the opaque pass.
  // All resources are already in place. Repeat only draws and the settings we change.
  const commands = new Uint32Array(source.length);
  let used = 0;
  for (let i = 0; i < source.length;) {
    const op = source[i], next = i + 2 + source[i + 1];
    if ((op >= 12 && op <= 19) || op === 34 || (op === 3 && source[i + 2] === IMAGE_SETUP)) {
      commands.set(source.subarray(i, next), used);
      used += next - i;
    }
    i = next;
  }
  const w = commands.subarray(0, used);
  const stream = new Uint8Array(w.buffer, 0, used * 4);
  let setup, screen, end = w.length;
  for (let i = 0; i < w.length; i += w[i + 1] + 2) {
    const a = i + 2;
    if (w[i] === 3 && w[a] === IMAGE_SETUP) {
      if (w[a + 1] !== 0 || w[a + 2] !== 48) fail('The kit image settings have changed.');
      setup = a + 3;
    }
    if (w[i] !== 12 || w[a] !== 1) continue;
    if (w[a + 2] === 0) screen = i;
    if (w[a + 2] === HISTORY) end = i;
  }
  if (screen == null || end < screen && setup != null) fail('The kit finish has changed.');
  if (setup == null) {
    if (end === w.length) return { tail: withoutBounce(stream) };
    // Without temporal scaling the history pass precedes the display transform.
    let next = end;
    while (next < w.length && w[next] !== 19) next += 2 + w[next + 1];
    const tail = new Uint32Array(w.length - (next + 2 - end));
    tail.set(w.subarray(0, end));
    tail.set(w.subarray(next + 2), end);
    return { tail: withoutBounce(new Uint8Array(tail.buffer)) };
  }
  const still = w.slice(0, end);
  still[setup + 6] = 0;  // history weight
  still[setup + 10] = 0; // motion blur
  return { tail: withoutBounce(new Uint8Array(still.buffer)), restore: stream.subarray(0, screen * 4) };
}

export function casters(draws, things, shadow, card = new Map()) {
  if (!shadow.length) return [];
  const meshes = new Map();
  // Each instance is five vec4s. Compare the actual bytes because firstInstance can differ
  // between any two passes. A mesh without an observed material has no safe substitute.
  const instance = (buffer, i) => {
    const source = buffer === THINGS ? things : card.get(buffer);
    const words = source?.subarray(i * 20, i * 20 + 20);
    if (!Number.isInteger(i) || words?.length !== 20) fail('A shadow instance is missing.');
    return words;
  };
  for (const draw of draws) {
    const [buffer, offset] = draw.slots[1] ?? [];
    if (buffer === THINGS ? !things : !card.has(buffer)) continue;
    const key = buffer + '/' + draw.key;
    if (!meshes.has(key)) meshes.set(key, { draw, seen: new Set(), more: [] });
    const { seen } = meshes.get(key);
    for (let j = 0; j < draw.n; j++) seen.add(instance(buffer, offset / 80 + draw.first + j).join(','));
  }
  for (const [index, start, length, buffer = THINGS, args, offset] of shadow) {
    const key = buffer + '/' + index;
    if (!meshes.has(key)) continue;
    const command = args == null ? null : indirect(card, args, offset);
    const first = start + (command?.[4] ?? 0), count = command?.[1] ?? length;
    const { seen, more } = meshes.get(key);
    for (let i = first; i < first + count; i++) {
      const words = instance(buffer, i), tag = words.join(',');
      if (seen.has(tag)) continue;
      seen.add(tag);
      more.push(...words);
    }
  }
  const extra = [];
  for (const { draw, more } of meshes.values()) {
    if (more.length) extra.push({ ...draw, first: 0, n: more.length / 20, extra: new Uint32Array(more) });
  }
  return extra;
}

// A point for every distinct corner in each instance. Keep positions at full precision.
// There is always a free input on ordinary meshes and figures, even with cutouts.
function points(code, spec, high) {
  const taken = new Set(spec.vertex.buffers.flatMap((b) => b.attributes.map((a) => a.shaderLocation)));
  let slot = 0;
  while (taken.has(slot)) slot++;
  if (slot >= 16) fail('The vertex shader uses all 16 inputs.');
  spec.vertex.buffers.push({ arrayStride: 8, stepMode: 'instance', attributes: [{ shaderLocation: slot, offset: 0, format: 'uint32x2' }] });
  const start = code.indexOf('@vertex fn vs('), end = code.indexOf('return out;', start);
  if (start < 0 || end < 0) fail('The kit vertex format has changed.');
  const input = code.slice(start, end).includes('@builtin(vertex_index)') ? '' : '@builtin(vertex_index) vertex: u32,';
  // Keep a cutout's own alpha test, also for a ray that started somewhere else.
  const cut = code.includes('paint.a * p.mask.z') ? 'out.mask.w / max(out.mask.z, 1e-8)' : '0.5';
  const vs = code.slice(start, end).replace('@vertex fn vs(', `@vertex fn vs(@location(${slot}) photo_base: vec2u, ${input}`);
  return code.slice(0, start) + vs + `
    let index = vertex + photo_base.x;
    let xy = vec2f(f32(index % 4096u), f32(index / 4096u)) + 0.5;
    out.at = vec4f(xy * vec2f(2.0 / 4096.0, -2.0 / ${high}.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
    out.kind.w = photo_base.y | (u32(round(clamp(${cut}, 0.0, 1.5) * 8192.0)) << 18u);
    ` + code.slice(end) + `
    struct CornerOut { @location(0) place: vec4f, @location(1) look: vec4u }
    @fragment fn corner_out(p: Point) -> CornerOut {
      let look = vec4u(pack2x16float(p.uv), pack4x8unorm(vec4f(p.color, p.surface.x)),
        pack4x8unorm(vec4f(p.glow / 8.0, p.surface.y)), p.kind.w);
      return CornerOut(vec4f(p.place, 1.0), look);
    }`;
}

function material(code) {
  const start = code.indexOf('@fragment fn fs('), end = code.indexOf('return light;', start);
  const leaf = code.includes('kind == LEAF') ? 'kind == LEAF' : code.includes('out.face = 2u;') ? 'true' : 'false';
  const shine = 'let shine_of_its_own = p.glow * shine.rgb;';
  if (start < 0 || end < 0 || !code.includes(shine)) fail('The kit surface format has changed.');
  return code.slice(0, start) + `
    struct FirstHit { @location(0) paint: vec4f, @location(1) slope: vec4f, @location(2) emit: vec4f, @location(3) plane: vec4f }
    var<private> visible: FirstHit;
    ` + code.slice(start, end).replace('-> @location(0) vec4f', '-> FirstHit') +
    code.slice(end).replace('return light;', 'return visible;').replace(shine, shine + `
    visible = FirstHit(vec4f(s.albedo, s.roughness), vec4f(s.normal, s.metallic), vec4f(shine_of_its_own, 1.0),
      vec4f(normalize(cross(across, down)), select(0.0, 1.0, ${leaf})));`);
}

async function checked(d, code) {
  const module = d.createShaderModule({ code });
  const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
  if (errors.length) fail(errors.map((m) => m.lineNum + ' ' + m.message).join('\n'));
  return module;
}

function using(d, pipeline, resources, index = 0) {
  const entries = resources.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }));
  return d.createBindGroup({ layout: pipeline.getBindGroupLayout(index), entries });
}

function begin(encoder, views, depth, loadOp = 'clear') {
  return encoder.beginRenderPass({
    colorAttachments: views.map((view) => ({ view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 0] })),
    ...(depth && { depthStencilAttachment: { view: depth, depthReadOnly: true } }),
  });
}

async function capture(host, scene, make, width, height) {
  const d = host.device, rows = Math.ceil(scene.vertices / 4096);
  if (rows > d.limits.maxTextureDimension2D) fail('Too many corners. Use a smaller scene.');
  const place = make.texture('rgba32float', 4096, rows, 1, T.COPY_SRC);
  const corners = make.texture('rgba32uint', 4096, rows);
  const hits = Array.from({ length: 4 }, () => make.texture('rgba16float', width, height).createView());
  const at = [], shapes = new Map(), surfaces = new Map();
  for (const draw of scene.draws) {
    draw.offset = at.length * 4;
    for (let j = 0; j < draw.first; j++) at.push(0, 0);
    for (let j = 0; j < draw.n; j++) at.push(draw.from + j * draw.count, draw.tag);
    if (shapes.has(draw.pipeline)) continue;
    for (const point of [true, false]) {
      const spec = host.pipelineSpec(draw.spec);
      const module = await checked(d, point ? points(draw.code, spec, rows) : material(draw.code));
      spec.vertex.module = module;
      const formats = point ? ['rgba32float', 'rgba32uint'] : hits.map(() => 'rgba16float');
      spec.fragment = { module, entryPoint: point ? 'corner_out' : 'fs', targets: formats.map((format) => ({ format })) };
      if (point) { delete spec.depthStencil; spec.primitive = { topology: 'point-list' }; }
      else spec.depthStencil = { format: 'depth32float', depthCompare: 'equal', depthWriteEnabled: false };
      (point ? shapes : surfaces).set(draw.pipeline, await d.createRenderPipelineAsync(spec));
    }
  }
  const bases = make.upload(new Uint32Array(at), B.VERTEX);
  const encoder = d.createCommandEncoder();
  for (const point of [true, false]) {
    const pass = point ? begin(encoder, [place.createView(), corners.createView()]) : begin(encoder, hits, host.layer(DEPTH, 0));
    for (const draw of scene.draws) {
      if (!point && draw.extra) continue;
      pass.setPipeline((point ? shapes : surfaces).get(draw.pipeline));
      draw.groups.forEach((id, k) => pass.setBindGroup(k, host.get(id, 'group').group));
      draw.slots.forEach(([id, offset], k) => pass.setVertexBuffer(k, host.get(id, 'buffer').buffer, offset));
      if (point) {
        if (draw.extra) pass.setVertexBuffer(1, make.upload(draw.extra, B.VERTEX));
        pass.setVertexBuffer(draw.slots.length, bases, draw.offset);
        pass.draw(draw.count, draw.n, 0, draw.first);
      } else {
        pass.setIndexBuffer(draw.indexBuffer, 'uint32', draw.indexOffset);
        pass.drawIndexed(draw.list.length, draw.n, 0, draw.base, draw.first);
      }
    }
    pass.end();
  }
  const read = make.buffer(rows * 4096 * 16, B.COPY_DST | B.MAP_READ);
  encoder.copyTextureToBuffer({ texture: place }, { buffer: read, bytesPerRow: 4096 * 16 }, [4096, rows]);
  d.queue.submit([encoder.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  const positions = new Float32Array(read.getMappedRange());
  const data = triangles(scene, positions);
  read.unmap();
  read.destroy();
  place.destroy();
  return { corners, hits, data };
}

// A photograph can also be taken of an older game. It has no ray_tree export, so sort its posed
// mesh here once, with the same ten bits per axis and four triangles per leaf as in rays.blood.
function triangles(scene, positions) {
  const ids = new Uint32Array(3 * scene.triangles);
  let i = 0;
  for (const draw of scene.draws) for (let j = 0; j < draw.n; j++) {
    const base = draw.from + draw.count * j + draw.base;
    for (const v of draw.list) ids[i++] = v + base;
  }
  const centres = new Float32Array(ids.length);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let j = 0; j < ids.length; j += 3) for (let k = 0; k < 3; k++) {
    const v = (positions[4 * ids[j] + k] + positions[4 * ids[j + 1] + k] + positions[4 * ids[j + 2] + k]) / 3;
    if (!Number.isFinite(v)) fail('A corner is out of range.');
    centres[j + k] = v;
    low[k] = Math.min(low[k], v);
    high[k] = Math.max(high[k], v);
  }
  const spread = (x, k) => {
    let n = Math.max(0, Math.min(1023, (x - low[k]) * 1024 / (high[k] - low[k] || 1))) | 0;
    n = (n | n << 16) & 0x030000ff;
    n = (n | n << 8) & 0x0300f00f;
    n = (n | n << 4) & 0x030c30c3;
    return (n | n << 2) & 0x09249249;
  };
  const keys = new Uint32Array(scene.triangles);
  let order = new Uint32Array(keys.length), scratch = new Uint32Array(keys.length);
  for (let j = 0; j < order.length; j++) {
    order[j] = j;
    keys[j] = spread(centres[j*3], 0) | spread(centres[j*3+1], 1) << 1 | spread(centres[j*3+2], 2) << 2;
  }
  for (const shift of [0, 10, 20]) {
    const bins = new Uint32Array(1024);
    for (let j = 0; j < keys.length; j++) bins[keys[j] >> shift & 1023]++;
    let start = 0;
    for (let j = 0; j < bins.length; j++) {
      const n = bins[j];
      bins[j] = start;
      start += n;
    }
    for (let j = 0; j < keys.length; j++) scratch[bins[keys[order[j]] >> shift & 1023]++] = order[j];
    [order, scratch] = [scratch, order];
  }
  const out = new Float32Array(ids.length * 4), words = new Uint32Array(out.buffer);
  for (let j = 0; j < order.length; j++) for (let k = 0; k < 3; k++) {
    const v = ids[order[j] * 3 + k], to = j * 12 + 4 * k;
    if (positions[4*v + 3] !== 1) fail('A corner of a mesh was not drawn.');
    for (let n = 0; n < 3; n++) out[to + n] = positions[4*v + n];
    words[to + 3] = v;
  }
  return out;
}

// Keep a costly path pass short, even for a large still. A strip of rows has its own
// average buffer, so the whole picture need not fit in a single storage binding.
export function strips(width, height) {
  const result = [];
  for (let y = 0; y < height; y += 128) {
    const tiles = [], rows = Math.min(128, height - y);
    for (let x = 0; x < width; x += 256) tiles.push([x, y, Math.min(256, width - x), rows]);
    result.push({ tiles, bytes: width * rows * 16 });
  }
  return result;
}

async function trace(host, scene, resources, count, live) {
  const d = host.device, light = host.get(LIGHT, 'texture').texture;
  const { width, height } = light;
  const keep = (r) => { resources.push(r); return r; };
  const make = {
    buffer: (size, usage) => keep(d.createBuffer({ size, usage })),
    texture: (format, w, h, layers = 1, usage = 0) => keep(d.createTexture({ format, size: [w,h,layers], usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | usage })),
    upload(data, usage) {
      const b = this.buffer(data.byteLength, usage | B.COPY_DST);
      d.queue.writeBuffer(b, 0, data);
      return b;
    },
  };
  if (scene.triangles * 48 > d.limits.maxStorageBufferBindingSize) fail('Too many triangles for one binding. Reduce the size or level.');
  if (scene.textures.length >= d.limits.maxTextureArrayLayers) fail('Too many colour sheets. Reduce the number of materials.');
  const { corners, hits, data } = await capture(host, scene, make, width, height);
  const faces = make.upload(data, B.STORAGE);
  const size = 2 * Math.ceil(scene.triangles / 4) - 1;
  const boxes = make.buffer(size * 32, B.STORAGE);
  const build = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: await checked(d, shaders.build), entryPoint: 'refit' } });
  const encoder = d.createCommandEncoder(), refit = encoder.beginComputePass();
  refit.setPipeline(build);
  for (let row = 2 ** Math.floor(Math.log2(size)); row >= 1; row /= 2) {
    const offset = make.upload(new Uint32Array([row - 1]), B.UNIFORM);
    refit.setBindGroup(0, using(d, build, [boxes, faces, offset]));
    refit.dispatchWorkgroups(Math.ceil(row / 64));
  }
  refit.end();
  d.queue.submit([encoder.finish()]);

  // Snapshot the bare sky before the sea and particles. Keep a small mip of each colour sheet
  // for paths that go behind the first surface. No binding arrays or optional features.
  const sky = make.texture(light.format, width, height);
  const atlas = make.texture('rgba8unorm', 512, 512, scene.textures.length + 1);
  const sampler = d.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  const copy = await checked(d, `
    @group(0) @binding(0) var image: texture_2d<f32>;
    @group(0) @binding(1) var see: sampler;
    struct Pixel { @builtin(position) at: vec4f, @location(0) uv: vec2f }
    @vertex fn vs(@builtin(vertex_index) i: u32) -> Pixel {
      let st = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
      return Pixel(vec4f(st * 2.0 - 1.0, 0.0, 1.0), vec2f(st.x, 1.0 - st.y));
    }
    @fragment fn fs(p: Pixel) -> @location(0) vec4f { return textureSample(image, see, p.uv); }`);
  const copier = (format) => d.createRenderPipeline({ layout: 'auto', vertex: { module: copy }, fragment: { module: copy, targets: [{ format }] } });
  const sheet = copier(atlas.format), save = copier(light.format);
  host.run(scene.main);
  const storing = d.createCommandEncoder();
  function put(pipeline, to, source) {
    const pass = begin(storing, [to]);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, using(d, pipeline, [source, sampler]));
    pass.draw(3);
    pass.end();
  }
  put(save, sky.createView(), light.createView());
  [90, ...scene.textures].forEach((id, layer) => put(sheet, atlas.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1 }), host.get(id, 'texture').view));
  d.queue.submit([storing.finish()]);
  // Hit ids in the mobile mesh address corners. The path needs the face as well, to interpolate
  // those corners and look through the holes of every candidate, including in shadows.
  const walk = shaders.walk.replaceAll('@group(0)', '@group(2)').replace('hit = RayHit(t, tri.id, uv, true);', 'if (covers(tri, uv)) { hit = RayHit(t, j, uv, true); }');
  // The sun and lamps only need visibility. A covered candidate settles that query.
  const shadow = walk.slice(walk.indexOf('fn ray_hit(')).replace('fn ray_hit(', 'fn obstructed(')
    .replace('hit = RayHit(t, j, uv, true);', 'return RayHit(t, j, uv, true);');
  const module = await checked(d, walk + '\n' + shadow + '\n' + shaders.shade);
  const pipeline = await d.createRenderPipelineAsync({ layout: 'auto', vertex: { module, entryPoint: 'screen' },
    fragment: { module, entryPoint: 'gather', targets: [{ format: light.format }] } });
  const frame = using(d, pipeline, [host.get(FRAME, 'buffer').buffer]);
  const sun = using(d, pipeline, [host.get(scene.sun, 'buffer').buffer], 1);
  const common = [boxes, faces, corners.createView(), atlas.createView(), sampler, host.get(AROUND, 'texture').view,
    ...hits, host.layer(DEPTH, 0), sky.createView()];
  const target = light.createView();
  const rows = strips(width, height).map(({ tiles, bytes }) => ({
    tiles, group: using(d, pipeline, [...common, make.buffer(bytes, B.STORAGE)], 2),
  }));
  let samples = 0;
  try {
    while (samples < count && (!live || live(samples))) {
      let pending = 0;
      for (const { tiles, group } of rows) for (const tile of tiles) {
        const draw = d.createCommandEncoder();
        const pass = begin(draw, [target], null, pending ? 'load' : 'clear');
        pass.setScissorRect(...tile);
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, frame);
        pass.setBindGroup(1, sun);
        pass.setBindGroup(2, group);
        pass.draw(3);
        pass.end();
        d.queue.submit([draw.finish()]);
        if (++pending % 8 === 0) await d.queue.onSubmittedWorkDone();
      }
      samples++;
      if (live || samples === count) host.run(scene.tail);
      await host.done();
      if (live && live(samples)) await new Promise((done) => requestAnimationFrame(done));
    }
  } finally {
    // Replay the game's own resolve and meter, leaving the finished photo on the screen.
    if (scene.restore && samples) {
      host.run(scene.main);
      host.run(scene.restore);
      await host.done();
    }
  }
  return { samples, triangles: scene.triangles, indirectTriangles: scene.indirectTriangles, shadowTriangles: scene.extra, corners: scene.vertices, width, height, limit: LIMIT };
}
