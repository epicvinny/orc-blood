// Two pictures that are made once and go on without a seam, both out of cells (Worley, "A Cellular Texture Basis Function", 1996).
// What foam looks like from near. Red: rafts of bubbles with holes between them, as threads round cells; green: the fine bubbles; blue and alpha: soft
// patches, large and small.
// What running water looks like. Red and green: how it leans along and across its way; blue: how high it is; alpha: threads, drawn out along it.
// After a change: node kit/plain/make-shader.mjs

struct Spot {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
fn chances_in(c: vec2i, round_: vec2i, which: u32) -> vec2f {
  let w = vec2u(((c % round_) + round_) % round_);
  var h = w.x * 0x9e3779b1u + w.y * 0x85ebca77u + which * 0xc2b2ae3du;
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h ^= h >> 15u;
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0;
}
fn chances(c: vec2i, round_: i32, which: u32) -> vec2f { return chances_in(c, vec2i(round_), which); }
// How near the border between two cells is: 0 on it. So many cells go into the picture along and across it.
fn border(uv: vec2f, round_: i32, which: u32) -> f32 { return border_long(uv, vec2i(round_), which); }
fn border_long(uv: vec2f, round_: vec2i, which: u32) -> f32 {
  let p = uv * vec2f(round_);
  let c = vec2i(floor(p));
  var near = 9.0; var next = 9.0;
  for (var y = -1; y < 2; y++) {
    for (var x = -1; x < 2; x++) {
      let n = c + vec2i(x, y);
      let d = length(vec2f(n) + 0.1 + 0.8 * chances_in(n, round_, which) - p);
      if (d < near) { next = near; near = d; } else if (d < next) { next = d; }
    }
  }
  return next - near;
}
fn soft(uv: vec2f, round_: i32, which: u32) -> f32 {
  let p = uv * f32(round_);
  let c = vec2i(floor(p));
  let f = fract(p);
  let k = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = mix(chances(c, round_, which).x, chances(c + vec2i(1, 0), round_, which).x, k.x);
  let b = mix(chances(c + vec2i(0, 1), round_, which).x, chances(c + vec2i(1, 1), round_, which).x, k.x);
  return mix(a, b, k.y);
}
fn patches(uv: vec2f, round_: i32, which: u32) -> f32 {
  return soft(uv, round_, which) * 0.5 + soft(uv, round_ * 2, which + 1u) * 0.28 + soft(uv, round_ * 4, which + 2u) * 0.15 + soft(uv, round_ * 8, which + 3u) * 0.07;
}
fn lace_at(uv: vec2f) -> vec4f {
  // the cells are bent, for none in nature is round
  let bent = uv + (vec2f(patches(uv, 6, 40u), patches(uv, 6, 50u)) - 0.5) * 0.10;
  let large = 1.0 - smoothstep(0.0, 0.42, border(bent, 9, 1u));
  let small = 1.0 - smoothstep(0.0, 0.5, border(bent, 23, 2u));
  let fine = 1.0 - smoothstep(0.0, 0.7, border(uv, 61, 3u));
  let raft = patches(uv, 5, 10u);
  let web = clamp(large * 0.55 + small * 0.35 + fine * 0.18 + (raft - 0.5) * 0.9, 0.0, 1.0);
  return vec4f(web, clamp(fine * 0.6 + soft(uv, 128, 60u) * 0.5, 0.0, 1.0), patches(uv, 4, 20u), patches(uv, 12, 30u));
}
// Lumps that push up from below and sink again, with sharp seams between them: how running water looks where no wind is.
fn lumps(uv: vec2f) -> f32 {
  let bent = uv + (vec2f(patches(uv, 4, 70u), patches(uv, 4, 80u)) - 0.5) * 0.16;
  let large = smoothstep(0.0, 0.75, border(bent, 5, 71u));
  let small = smoothstep(0.0, 0.8, border(bent + large * 0.02, 13, 72u));
  return large * 0.5 + small * 0.25 + patches(bent, 9, 73u) * 0.5;
}
fn stream_at(uv: vec2f) -> vec4f {
  let e = 1.0 / 512.0;
  let h = lumps(uv);
  let lean = vec2f(lumps(uv + vec2f(e, 0.0)) - lumps(uv - vec2f(e, 0.0)), lumps(uv + vec2f(0.0, e)) - lumps(uv - vec2f(0.0, e))) * 3.2;
  let bent = vec2f(uv.x, uv.y + (patches(uv, 3, 90u) - 0.5) * 0.12);
  // Along a streamline. Integrate in its own coordinates once on
  // this small tile. The river moves and bends the tile with the flow.
  var thread = 0.0;
  for (var i = -3; i <= 3; i++) {
    thread += soft(bent + vec2f(0.012 * f32(i), 0.0), 57, 91u);
  }
  return vec4f(clamp(lean * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(h * 0.9, 0.0, 1.0), clamp(0.5 + (thread - 3.5) * 0.36 + (patches(uv, 6, 93u) - 0.5) * 0.62, 0.0, 1.0));
}

struct Made {
  @location(0) lace: vec4f,
  @location(1) stream: vec4f,
}
@fragment fn fs(s: Spot) -> Made { return Made(lace_at(s.uv), stream_at(s.uv)); }
