// Glow: twice the size again, softly, added to the next bigger one. After a change: node kit/plain/make-shader.mjs

@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;

struct Spot {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  // one triangle over the whole picture; uv from the top left
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}

@fragment fn fs(p: Spot) -> @location(0) vec4f {
  // At a fraction f between two centres the 1:2:1 filter covers four
  // texels in each direction with weights (1-f, 2-f, 1+f, f) / 4.
  // Have the sampler combine each pair. This holds at odd sizes too.
  let size = vec2f(textureDimensions(picture));
  let q = p.uv * size - 0.5;
  let f = fract(q);
  let centre = floor(q) + 0.5;
  let right = 1.0 + 2.0 * f;
  let lo = (centre - (1.0 - f) / (4.0 - right)) / size;
  let hi = (centre + 1.0 + f / right) / size;
  let a = textureSampleLevel(picture, smooth_, lo, 0.0).rgb;
  let b = textureSampleLevel(picture, smooth_, vec2f(hi.x, lo.y), 0.0).rgb;
  let c = textureSampleLevel(picture, smooth_, vec2f(lo.x, hi.y), 0.0).rgb;
  let d = textureSampleLevel(picture, smooth_, hi, 0.0).rgb;
  let w = right * 0.25;
  return vec4f(mix(mix(a, b, w.x), mix(c, d, w.x), w.y), 1.0);
}
