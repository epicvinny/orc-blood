// S. Hillaire, A Scalable and Production Ready Sky and Atmosphere Rendering Technique (2020).
// Kilometres. A spherical atmosphere seen from the ground, with a thin layer of dust.
const EARTH = 6360.0;
const MOLECULE = vec3f(0.005802, 0.013558, 0.0331);
const DUST = 0.003996;
fn air_density(h: f32) -> vec3f {
  return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(1.0 - abs(h - 25.0) / 15.0, 0.0));
}
fn loss(d: vec3f) -> vec3f {
  return MOLECULE * d.x + 0.00444 * d.y + vec3f(0.00065, 0.00188, 0.000085) * d.z;
}
fn to_space(r: f32, mu: f32) -> f32 {
  let x = r * mu;
  return sqrt(x * x + (EARTH + 100.0 - r) * (EARTH + 100.0 + r)) - x;
}
fn above(r: f32, mu: f32, t: f32) -> f32 {
  return max(sqrt(r * r + t * (t + 2.0 * r * mu)) - EARTH, 0.0);
}
struct AirCell { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> AirCell {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return AirCell(vec4f(2.0 * p - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
