// Each address follows a water parcel. The origin moves by whole cells
// and the current scrolls under it. One texel holds two consecutive ticks.
// For a jump, replay the finite lifetime of the bubbles at just this place.
struct Ridge {
  // cycles per metre, phase at the origin at tick zero, cycles per tick
  phase: vec4f,
  // negative displacement gradient along xx, zz, xz
  change: vec4f,
}
struct Breakers {
  // seconds in ticks, ticks since the previous draw, fresh and old lifetime
  beat: vec4f,
  // world cell at the centre and its offset from the last centre
  centre: array<vec4f, 2>,
  // cell width, start and end of breaking, number of contributing waves
  band: array<vec4f, 2>,
  waves: array<Ridge, 48>,
}
@group(0) @binding(0) var<uniform> breakers: Breakers;
@group(0) @binding(1) var fine: texture_2d<f32>;
@group(0) @binding(2) var wide: texture_2d<f32>;
@group(0) @binding(3) var near_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var far_out: texture_storage_2d<rgba16float, write>;

// A single steep slope is not a breaker. Look for area lost where
// several waves crowd together, using the same shift as the sheet.
fn birth(at: vec2f, tick: f32, layer: u32, band: vec4f) -> f32 {
  if (band.w < 0.5) { return 0.0; }
  var gradient = vec3f(0.0);
  for (var n = 0u; n < u32(band.w); n++) {
    let wave = breakers.waves[24u * layer + n];
    let a = wave.phase;
    let q = dot(at, a.xy) + (a.z - tick * a.w);
    gradient += wave.change.xyz * cos((q - round(q)) * 6.283185307);
  }
  let area = (1.0 - gradient.x) * (1.0 - gradient.y) - gradient.z * gradient.z;
  return smoothstep(band.y, band.z, 1.0 - area);
}

@compute @workgroup_size(8, 8)
fn cs(@builtin(global_invocation_id) p: vec3u) {
  let side = i32(textureDimensions(fine).x);
  let cell = breakers.centre[p.z];
  let band = breakers.band[p.z];
  let at = (cell.xy + vec2f(p.xy) - 0.5 * f32(side)) * band.x;
  let was = vec2i(p.xy) + vec2i(cell.zw);
  let beat = breakers.beat;
  var steps = i32(beat.w) + 1;
  var left = vec4f(0.0);
  if (beat.y >= 0.0 && beat.y < f32(steps) && all(was >= vec2i(0)) && all(was < vec2i(side))) {
    if (p.z == 0u) { left = textureLoad(fine, was, 0); }
    else { left = textureLoad(wide, was, 0); }
    steps = i32(beat.y);
  }
  if (steps > 0) {
    // Visit the lip every step. Sample the trail every 0.4 s, staggered
    // across the water so the streaks do not all appear at once.
    // Searching backwards skips the gaps once no lip can still be white.
    let offset = i32(floor(dot(at, vec2f(2.0, 1.0))));
    var past = max(left.xy - f32(steps - 1), vec2f(0.0));
    var now = max(past - 1.0, vec2f(0.0));
    var i = 0;
    while (i < steps) {
      let tick = i32(beat.x) - i;
      let phase = (((tick + offset) % 24) + 24) % 24;
      let born = birth(at, f32(tick), p.z, band);
      let trail = select(0.0, smoothstep(0.38, 0.94, born), phase == 0);
      let age = round(vec2f(born, trail) * beat.zw) - f32(i);
      now = max(now, age);
      if (i > 0) { past = max(past, age + 1.0); }
      i += select(select(phase, 24, phase == 0), 1, i < i32(beat.z));
    }
    left = vec4f(now, past);
  }
  if (p.z == 0u) { textureStore(near_out, p.xy, left); }
  else { textureStore(far_out, p.xy, left); }
}
