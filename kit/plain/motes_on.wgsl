@group(0) @binding(0) var total: texture_2d<f32>;
@group(0) @binding(1) var weights: texture_2d<f32>;
@group(0) @binding(2) var soft_motes: sampler;
struct VeilPixel { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VeilPixel {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VeilPixel(vec4f(2.0 * p - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
@fragment fn fs(p: VeilPixel) -> @location(0) vec4f {
  let v = textureSampleLevel(total, soft_motes, p.uv, 0.0);
  if (v.a < 0.0005) { discard; }
  let w = textureSampleLevel(weights, soft_motes, p.uv, 0.0).r;
  return vec4f(v.rgb / max(w, 1e-6), v.a);
}
