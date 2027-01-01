// Half the size of four pictures at once, for water that is far away. After a change: node kit/plain/make-shader.mjs

@group(0) @binding(0) var one: texture_2d<f32>;
@group(0) @binding(1) var two: texture_2d<f32>;
@group(0) @binding(2) var three: texture_2d<f32>;
@group(0) @binding(3) var four: texture_2d<f32>;
@group(0) @binding(4) var soft_: sampler;

struct Spot {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
struct Less {
  @location(0) a: vec4f,
  @location(1) b: vec4f,
  @location(2) c: vec4f,
  @location(3) d: vec4f,
}
@fragment fn fs(s: Spot) -> Less {
  return Less(textureSampleLevel(one, soft_, s.uv, 0.0), textureSampleLevel(two, soft_, s.uv, 0.0), textureSampleLevel(three, soft_, s.uv, 0.0), textureSampleLevel(four, soft_, s.uv, 0.0));
}
