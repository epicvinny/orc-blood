// Short waves of a wind sea. See "Simulating Ocean Water", sections 4 and 5.
// A mode completes a whole number of turns across the tile. Zero is in the corner.
struct Sea {
  // tile width, shortest wavelength, end of the lower fade, upper fade
  bands: array<vec4f, 4>,
  // peak, spectral scale, direction, directional concentration
  wind: vec4f,
  // seed, chop, beginning of the transition to the shared waves, time
  wave: vec4f,
}
@group(0) @binding(0) var<uniform> sea: Sea;
const N = SIDEu;
const TAU = 6.28318530718;
fn index_of(p: vec3u) -> u32 { return (p.z * N + p.y) * N + p.x; }
fn mode(p: vec3u) -> vec2f {
  let m = (p.xy + N / 2u) % N;
  return vec2f(m) - f32(N / 2u);
}
fn circle(a: f32) -> vec2f { return vec2f(cos(a), sin(a)); }
