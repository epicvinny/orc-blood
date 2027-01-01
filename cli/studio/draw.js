// Draws figures in a bare studio, for orc pose: any number of views of any number of moments in one picture and one pass, each in a field of its own. It knows nothing
// of a game and plays no command stream: joints come as numbers (take.js), corners from the .glb (model.js).
import { CORNER } from './model.js';
import { NOWHERE, both } from './space.js';

const WGSL = /* wgsl */`
struct View { to: mat4x4f, eye: vec4f, sun: vec4f, field: vec4f, ground: vec4f }
struct Who { first: u32, shadow: u32, plain: f32, high: f32, tint: vec4f }
struct Stuff { colour: vec4f, more: vec4f, glow: vec4f }
@group(0) @binding(0) var<uniform> view: View;
@group(1) @binding(0) var<storage, read> joints: array<vec4f>;
@group(1) @binding(1) var<storage, read> who: array<Who>;
@group(2) @binding(0) var<uniform> stuff: Stuff;
@group(2) @binding(1) var smooth_: sampler;
@group(2) @binding(2) var picture: texture_2d<f32>;
struct Seen { @builtin(position) at: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) @interpolate(flat) who: u32 }

@vertex fn body(@builtin(instance_index) i: u32, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) js: vec4u, @location(4) ws: vec4f) -> Seen {
  let w = who[i];
  var x = vec4f(0.0); var y = vec4f(0.0); var z = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) { let j = (w.first + js[k]) * 3u; x += joints[j] * ws[k]; y += joints[j + 1u] * ws[k]; z += joints[j + 2u] * ws[k]; }
  let p = vec4f(at, 1.0);
  var out: Seen;
  out.world = vec3f(dot(x, p), dot(y, p), dot(z, p));
  out.normal = vec3f(dot(x.xyz, normal), dot(y.xyz, normal), dot(z.xyz, normal));
  // its shadow is itself, laid on the ground along the light
  if (w.shadow == 1u) { let high = max(out.world.y - w.high, 0.0); out.world = vec3f(out.world.x - view.sun.x / view.sun.y * high, w.high + 0.003, out.world.z - view.sun.z / view.sun.y * high); }
  out.at = view.to * vec4f(out.world, 1.0);
  out.uv = uv;
  out.who = i;
  return out;
}
fn lit(base: vec3f, metal: f32, rough: f32, normal: vec3f, world: vec3f) -> vec3f {
  let to_eye = normalize(view.eye.xyz - world); let sun = normalize(view.sun.xyz);
  var n = normalize(normal);
  if (dot(n, to_eye) < 0.0) { n = -n; }
  let wrap = clamp((dot(n, sun) + 0.25) / 1.25, 0.0, 1.0); let sky = mix(vec3f(0.30, 0.28, 0.26), vec3f(0.62, 0.68, 0.76), 0.5 + 0.5 * n.y);
  let fill = 0.28 * clamp(dot(n, normalize(vec3f(-view.sun.x, 0.5, -view.sun.z))), 0.0, 1.0); let rim = pow(1.0 - clamp(dot(n, to_eye), 0.0, 1.0), 4.0) * 0.16;
  let h = normalize(sun + to_eye); let a = max(rough * rough, 0.06); let d = dot(n, h) * dot(n, h) * (a * a - 1.0) + 1.0; let shine = mix(0.04, 0.55, metal) * a * a / (d * d + 0.02) * max(dot(n, sun), 0.0);
  return base * (sky * 0.85 + wrap * 1.35 + fill) + vec3f(shine * 0.5 + rim);
}
@fragment fn surface(s: Seen) -> @location(0) vec4f {
  let w = who[s.who]; let t = textureSample(picture, smooth_, s.uv);
  if (w.shadow == 1u) { return vec4f(0.170, 0.178, 0.190, 1.0); }
  if (stuff.more.z > 0.0 && t.a * stuff.colour.a < stuff.more.z) { discard; }
  let base = mix(stuff.colour.rgb * t.rgb, vec3f(0.42, 0.42, 0.41), w.plain);
  let c = lit(mix(base, w.tint.rgb, w.tint.w), mix(stuff.more.x, 0.0, w.plain), mix(stuff.more.y, 0.75, w.plain), s.normal, s.world);
  return vec4f(c, 1.0);
}
/** One that is only hinted at: the nearest skin of it, clear in the middle and firm at its edge. */
@fragment fn ghost(s: Seen) -> @location(0) vec4f {
  let w = who[s.who]; let edge = 1.0 - abs(dot(normalize(s.normal), normalize(view.eye.xyz - s.world)));
  return vec4f(w.tint.rgb * (0.65 + 0.5 * edge), w.tint.w * (0.45 + 0.55 * edge));
}

struct Floor { @builtin(position) at: vec4f, @location(0) world: vec3f }
@vertex fn floor_(@builtin(vertex_index) i: u32) -> Floor {
  let c = vec2f(f32((0x2cu >> i) & 1u), f32((0x32u >> i) & 1u)) * 2.0 - 1.0;
  var out: Floor;
  out.world = vec3f(view.ground.x + c.x * 14.0, view.ground.y, view.ground.z + c.y * 14.0);
  out.at = view.to * vec4f(out.world, 1.0);
  return out;
}
fn lines(p: vec2f, every: f32, wide: f32) -> f32 { let q = p / every; let d = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2f(1e-5)); return 1.0 - clamp(min(d.x, d.y) - wide * 0.5 + 0.5, 0.0, 1.0); }
@fragment fn floor_look(f: Floor) -> @location(0) vec4f {
  let far = length(f.world.xz - view.ground.xz); let fades = 1.0 - smoothstep(3.0, 9.0, far);
  let c = vec3f(0.262, 0.272, 0.288) + (lines(f.world.xz, 0.5, 1.0) * 0.035 + lines(f.world.xz, 1.0, 1.4) * 0.075) * fades;
  return vec4f(mix(view.field.www * vec3f(0.96, 1.0, 1.06), c, 1.0 - smoothstep(6.0, 13.0, far)), 1.0);
}

struct Line { @builtin(position) at: vec4f, @location(0) colour: vec4f, @location(1) side: f32 }
@vertex fn line(@builtin(vertex_index) i: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) colour: vec4f) -> Line {
  let p = view.to * vec4f(a.xyz, 1.0); let q = view.to * vec4f(b.xyz, 1.0); let end = f32((0x2cu >> i) & 1u); let side = f32((0x32u >> i) & 1u) * 2.0 - 1.0;
  let way = (q.xy / max(q.w, 0.001) - p.xy / max(p.w, 0.001)) * view.field.xy; let along = select(vec2f(1.0, 0.0), normalize(way), length(way) > 0.0001);
  var at = mix(p, q, end);
  let wide = mix(a.w, b.w, end) * view.field.z + 1.0;
  at = vec4f(at.xy + (vec2f(-along.y, along.x) * side + along * (end * 2.0 - 1.0) * 0.5) * wide / view.field.xy * at.w, at.z, at.w);
  var out: Line;
  out.at = at;
  out.colour = colour;
  out.side = side * wide;
  return out;
}
@fragment fn line_look(l: Line) -> @location(0) vec4f { return vec4f(l.colour.rgb, l.colour.a); }
/** The same behind something: still seen, and weaker. */
@fragment fn line_behind(l: Line) -> @location(0) vec4f { return vec4f(l.colour.rgb, l.colour.a * 0.38); }
@vertex fn whole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@group(0) @binding(0) var larger: texture_2d<f32>;
@group(0) @binding(1) var half_: sampler;
@fragment fn smaller(@builtin(position) at: vec4f) -> @location(0) vec4f { return textureSampleLevel(larger, half_, at.xy * 2.0 / vec2f(textureDimensions(larger)), 0.0); }
`;
const VIEW = 256, SAMPLES = 4, LINE = 36;
/** So large a picture of a model is taken at most. */
const SIDE = 1024;
export const SUN = [0.45, 0.72, 0.54];
/** The grey behind everything, as the shader has it. */
export const WALL = 0.34;

export class Draw {
  constructor(device, format) {
    this.device = device;
    this.format = format;
    this.models = new Map();
    const module = this.module = device.createShaderModule({ code: WGSL });
    const B = GPUShaderStage, layout = (...entries) => device.createBindGroupLayout({ entries: entries.map((e, binding) => ({ binding, ...e })) });
    this.viewLayout = layout({ visibility: B.VERTEX | B.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 128 } });
    this.jointLayout = layout({ visibility: B.VERTEX, buffer: { type: 'read-only-storage' } }, { visibility: B.VERTEX | B.FRAGMENT, buffer: { type: 'read-only-storage' } });
    this.stuffLayout = layout({ visibility: B.FRAGMENT, buffer: {} }, { visibility: B.FRAGMENT, sampler: {} }, { visibility: B.FRAGMENT, texture: {} });
    const all = device.createPipelineLayout({ bindGroupLayouts: [this.viewLayout, this.jointLayout, this.stuffLayout] }), only = device.createPipelineLayout({ bindGroupLayouts: [this.viewLayout] });
    const blend = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const corner = { arrayStride: CORNER * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }, { shaderLocation: 3, offset: 32, format: 'uint16x4' }, { shaderLocation: 4, offset: 40, format: 'float32x4' }] };
    const ends = { arrayStride: LINE, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }, { shaderLocation: 2, offset: 32, format: 'unorm8x4' }] };
    const made = (given, vs, fs, buffers, { depthCompare = 'greater', depthWriteEnabled = true, clear = false, writes = 15 } = {}) => device.createRenderPipeline({ layout: given, vertex: { module, entryPoint: vs, buffers }, fragment: { module, entryPoint: fs, targets: [{ format, writeMask: writes, ...(clear && { blend }) }] }, primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth24plus', depthCompare, depthWriteEnabled }, multisample: { count: SAMPLES } });
    this.pipes = {
      body: made(all, 'body', 'surface', [corner]), floor: made(only, 'floor_', 'floor_look', []),
      // the skin of a ghost first as depth alone, so that none of it lies over itself
      veil: made(all, 'body', 'ghost', [corner], { writes: 0 }), ghost: made(all, 'body', 'ghost', [corner], { depthCompare: 'equal', depthWriteEnabled: false, clear: true }),
      line: made(only, 'line', 'line_look', [ends], { depthCompare: 'greater-equal', depthWriteEnabled: false, clear: true }), behind: made(only, 'line', 'line_behind', [ends], { depthCompare: 'less', depthWriteEnabled: false, clear: true }),
    };
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
    this.views = this.room('views', GPUBufferUsage.UNIFORM, 64 * VIEW);
  }
  /** A buffer under a name that grows when it has to. */
  room(name, usage, size) {
    const had = this[name];
    if (had && had.size >= size) return had;
    had?.destroy();
    this.groups = null;
    return (this[name] = this.device.createBuffer({ size: Math.max(size, 256), usage: usage | GPUBufferUsage.COPY_DST }));
  }
  /** Takes a model off the card again. */
  drop(key) { for (const thing of this.models.get(key)?.own ?? []) thing.destroy(); this.models.delete(key); }
  /** Brings a model onto the card once. */
  async add(key, m) {
    if (this.models.has(key)) return this.models.get(key);
    const { device } = this, own = [], buffer = (data, usage) => { const b = device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data); own.push(b); return b; };
    const white = this.white ??= this.still([255, 255, 255, 255]), pictures = new Map();
    for (const { image } of m.materials) if (image >= 0 && m.images[image] && !pictures.has(image)) pictures.set(image, this.picture(m.images[image]).then((t) => { own.push(t); return t; }, () => white));
    const stuff = async (s) => device.createBindGroup({ layout: this.stuffLayout, entries: [
      { binding: 0, resource: { buffer: buffer(new Float32Array([...s.colour, s.metal, s.rough, s.cut, 0, ...s.glow, 0]), GPUBufferUsage.UNIFORM) } }, { binding: 1, resource: this.smooth }, { binding: 2, resource: (await pictures.get(s.image) ?? white).createView() }] });
    const bare = { colour: [0.6, 0.6, 0.6, 1], metal: 0, rough: 0.8, cut: 0, glow: [0, 0, 0], image: -1 }, looks = await Promise.all([...m.materials, bare].map(stuff));
    const on = { own, palette: m.palette, parts: m.parts.map((p) => ({ corners: buffer(p.corners, GPUBufferUsage.VERTEX), order: buffer(p.order, GPUBufferUsage.INDEX), many: p.order.length, look: looks.at(p.material) })) };
    this.models.set(key, on);
    return on;
  }
  still(colour) { const t = this.device.createTexture({ size: [1, 1], format: 'rgba8unorm-srgb', usage: 6 }); this.device.queue.writeTexture({ texture: t }, new Uint8Array(colour), {}, [1, 1]); return t; }
  async picture({ bytes, type }) {
    const { device } = this, first = await createImageBitmap(new Blob([bytes], { type })), k = Math.min(1, SIDE / Math.max(first.width, first.height));
    const image = k < 1 ? await createImageBitmap(first, { resizeWidth: Math.round(first.width * k), resizeHeight: Math.round(first.height * k), resizeQuality: 'high' }) : first;
    const size = [image.width, image.height], levels = 1 + Math.floor(Math.log2(Math.max(...size))), texture = device.createTexture({ size, format: 'rgba8unorm-srgb', mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: image }, { texture }, size);
    this.shrink ??= device.createRenderPipeline({ layout: 'auto', vertex: { module: this.module, entryPoint: 'whole' }, fragment: { module: this.module, entryPoint: 'smaller', targets: [{ format: 'rgba8unorm-srgb' }] } });
    const work = device.createCommandEncoder();
    for (let l = 1; l < levels; l++) {
      const pass = work.beginRenderPass({ colorAttachments: [{ view: texture.createView({ baseMipLevel: l, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(this.shrink);
      pass.setBindGroup(0, device.createBindGroup({ layout: this.shrink.getBindGroupLayout(0), entries: [{ binding: 0, resource: texture.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) }, { binding: 1, resource: this.smooth }] }));
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([work.finish()]);
    return texture;
  }

  /**
   * One picture into `target`, a texture of `width` by `height`.
   * `bodies`: [{ model, joints, at, high, plain?, tint?, ghost?, shadow? }]: a key of `add`, and its joints in the world, twelve numbers each from `at` on.
   * `cells`: [{ field: [x, y, w, h], to, eye, ground: [x, y, z], bodies: [numbers of bodies], lines: [from, until] }].
   * `lines`: a LineList with the lines of all cells.
   */
  render(target, width, height, { bodies, cells, lines }) {
    const { device } = this;
    let many = 0;
    for (const b of bodies) { b.first = many; many += this.models.get(b.model).palette.length; }
    const joints = new Float32Array(Math.max(1, many) * 12), who = new ArrayBuffer(Math.max(1, bodies.length * 2) * 32), words = new Uint32Array(who), parts = new Float32Array(who);
    bodies.forEach((b, i) => {
      this.models.get(b.model).palette.forEach((p, k) => both(b.joints, b.at + p.node * 12, p.back, 0, joints, (b.first + k) * 12));
      // each twice: itself, and its shadow
      for (const s of [0, 1]) { const q = (i * 2 + s) * 8; words[q] = b.first; words[q + 1] = s; parts[q + 2] = b.plain ? 1 : 0; parts[q + 3] = b.high ?? 0; parts.set(b.tint ?? [0, 0, 0, 0], q + 4); }
    });
    device.queue.writeBuffer(this.room('joints', GPUBufferUsage.STORAGE, joints.byteLength), 0, joints);
    device.queue.writeBuffer(this.room('who', GPUBufferUsage.STORAGE, who.byteLength), 0, who);
    device.queue.writeBuffer(this.room('ends', GPUBufferUsage.VERTEX, Math.max(LINE, lines.many * LINE)), 0, lines.bytes, 0, lines.many * LINE);
    const views = new Float32Array(cells.length * VIEW / 4);
    cells.forEach((c, i) => views.set([...c.to, ...c.eye, 1, ...SUN, 0, c.field[2], c.field[3], c.thick ?? 1, WALL, ...c.ground, 0], i * VIEW / 4));
    device.queue.writeBuffer(this.room('views', GPUBufferUsage.UNIFORM, views.byteLength), 0, views);
    this.groups ??= [device.createBindGroup({ layout: this.viewLayout, entries: [{ binding: 0, resource: { buffer: this.views, size: 128 } }] }), device.createBindGroup({ layout: this.jointLayout, entries: [{ binding: 0, resource: { buffer: this.joints } }, { binding: 1, resource: { buffer: this.who } }] })];
    if (this.wide !== width || this.tall !== height) {
      this.colour?.destroy();
      this.depth?.destroy();
      const t = (format) => device.createTexture({ size: [width, height], format, sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      Object.assign(this, { wide: width, tall: height, colour: t(this.format), depth: t('depth24plus') });
    }
    const work = device.createCommandEncoder(), pass = work.beginRenderPass({
      colorAttachments: [{ view: this.colour.createView(), resolveTarget: target.createView(), clearValue: [WALL * 0.96, WALL, WALL * 1.06, 1], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: this.depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    pass.setBindGroup(1, this.groups[1]);
    const mesh = (pipe, i) => { pass.setPipeline(pipe); for (const p of this.models.get(bodies[i >> 1].model).parts) { pass.setBindGroup(2, p.look); pass.setVertexBuffer(0, p.corners); pass.setIndexBuffer(p.order, 'uint32'); pass.drawIndexed(p.many, 1, 0, 0, i); } };
    cells.forEach((c, k) => {
      const [x, y, w, h] = c.field;
      pass.setViewport(x, y, w, h, 0, 1);
      pass.setScissorRect(x, y, w, h);
      pass.setBindGroup(0, this.groups[0], [k * VIEW]);
      for (const i of c.bodies) if (!bodies[i].ghost) { mesh(this.pipes.body, i * 2); if (bodies[i].shadow !== false) mesh(this.pipes.body, i * 2 + 1); }
      pass.setPipeline(this.pipes.floor);
      pass.draw(6);
      const [from, until] = c.lines;
      if (until > from) { pass.setVertexBuffer(0, this.ends); for (const p of ['behind', 'line']) { pass.setPipeline(this.pipes[p]); pass.draw(6, until - from, 0, from); } }
      for (const i of c.bodies) if (bodies[i].ghost) { mesh(this.pipes.veil, i * 2); mesh(this.pipes.ghost, i * 2); }
    });
    pass.end();
    device.queue.submit([work.finish()]);
  }
}

/** Lines in the world, each so many points wide, with a colour as #rrggbb or [r, g, b, a] of 255. */
export class LineList {
  constructor() { this.bytes = new ArrayBuffer(1 << 14); this.many = 0; this.floats = new Float32Array(this.bytes); this.words = new Uint8Array(this.bytes); }
  add(a, b, colour, wide = 2, wider = wide) {
    if ((this.many + 1) * LINE > this.bytes.byteLength) { const more = new ArrayBuffer(this.bytes.byteLength * 2); new Uint8Array(more).set(this.words); Object.assign(this, { bytes: more, floats: new Float32Array(more), words: new Uint8Array(more) }); }
    const q = this.many * LINE;
    this.floats.set([a[0], a[1], a[2], wide, b[0], b[1], b[2], wider], q / 4);
    this.words.set(typeof colour === 'string' ? [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16)).concat(255) : colour, q + 32);
    this.many += 1;
  }
}
