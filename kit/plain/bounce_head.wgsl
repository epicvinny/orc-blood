// Places in metres relative to this eye, including the boxes.
struct Block {
  centre: vec4f, // cover
  half_size: vec4f, // dampness of the top
  tint: vec4f,
}
struct LocalLight {
  amount: vec4f, // bounce, corners, mirrors, index of damp box plus one or zero
  work: vec4f, // directions, steps, probe spacing, boxes
  boxes: array<Block, 48>,
}
@group(2) @binding(0) var<uniform> local: LocalLight;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}

// Keep the fine cells within reach of surfaces ahead of the eye, also in a narrow view.
fn field_offset() -> vec3f {
  return vec3f(frame.ahead.x, 0.0, frame.ahead.z) * 3.0;
}

// Snap whole cells to the world. Only the outside border comes and goes while walking.
fn grid_start() -> vec3f {
  let step_m = local.work.z;
  return (floor(frame.eye.xyz / step_m + field_offset()) - vec3f(7.5, 3.5, 7.5)) * step_m - frame.eye.xyz;
}
