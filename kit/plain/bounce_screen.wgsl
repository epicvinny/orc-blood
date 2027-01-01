// Shared by the gather and the full-size resolve. Pixel centres are at whole numbers plus one half.
@group(1) @binding(0) var deep: texture_depth_2d;
@group(1) @binding(1) var form: texture_2d<f32>;
@group(1) @binding(2) var lit: texture_2d<f32>;
@group(1) @binding(3) var field: texture_2d<f32>;
@group(1) @binding(4) var soft_: sampler;
@group(1) @binding(5) var reach_field: texture_2d<f32>;

fn metres(pixel: vec2i) -> f32 {
  return frame.matrix[3].z / max(textureLoad(deep, pixel, 0), 1e-8);
}
fn ray_at(pixel: vec2i) -> vec3f {
  // Depth was drawn with the shifted projection. Undo its subpixel offset before tracing back.
  let offset = (frame.matrix * vec4f(frame.ahead.xyz, 0.0)).xy * vec2f(1.0, -1.0);
  let q = (vec2f(pixel) + 0.5) * frame.size.zw * 2.0 - 1.0 - offset;
  return frame.ahead.xyz + frame.right.xyz * q.x - frame.up.xyz * q.y;
}
// Both grids start at pixel one, including when the last cell is incomplete.
fn light_step() -> i32 {
  return select(2, 3, all(frame.size.xy >= vec2f(LARGE_SIDE)));
}
fn centre(pixel: vec2i) -> vec2i {
  return min(pixel * light_step() + 1, vec2i(frame.size.xy) - 1);
}
