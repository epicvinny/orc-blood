// A stack of sheets, one per depth slice. More close to the eye than far
// away. All passes use these same boundaries, including the one at zero.
struct Fog {
  grid: vec4f, // columns, rows, slices, metres
  air: vec4f, // dust, sunlight, lamplight, banks
  opening: vec4f, // centre from the eye and radius, zero for none
  banks: array<vec4f, 16>,
}
@group(2) @binding(0) var<uniform> fog: Fog;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn fog_ray(uv: vec2f) -> vec3f {
  let p = uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  return frame.ahead.xyz + p.x * frame.right.xyz + p.y * frame.up.xyz;
}
