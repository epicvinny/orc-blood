// A cluster is a cell in the world, shared between views (Olsson, Billeter and Assarsson, 2012).
// Keep two actual sources, and the incident light and direction of the weaker ones together.
// Positions are relative to the snapped field, so a moving eye need not move any of the samples.
@group(0) @binding(0) var<storage, read> lamps: array<vec4f>;
struct CellLight {
  @location(0) colour: vec4f,
  @location(1) direction: vec4f,
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> CellLight {
  let cell = vec3f(floor(at.x), floor(at.y / 24.0), f32(u32(at.y) % 24u));
  let place = (cell - vec3f(11.5, 5.5, 11.5)) * 5.0;
  var ids = vec2u(0u);
  var weights = vec2f(0.0);
  var colour = vec3f(0.0);
  var direction = vec3f(0.0);
  for (var i = 1u; i <= u32(lamps[0].w); i++) {
    let lamp = lamps[2u * i - 1u];
    let v = lamp.xyz - place;
    let r2 = dot(v, v);
    // Include short lights between sample points.
    if (r2 >= (lamp.w + 4.34) * (lamp.w + 4.34)) { continue; }
    let source = lamps[2u * i];
    let fall = saturate(1.0 - r2 / (lamp.w * lamp.w));
    let energy = source.rgb * (fall * fall / (3.141593 * (r2 + source.w * source.w + 1.0)));
    let value = dot(energy, vec3f(0.333333));
    let score = value + dot(source.rgb, vec3f(0.02)) / (r2 + 1.0);
    if (score > weights.x) {
      ids = vec2u(i, ids.x);
      weights = vec2f(score, weights.x);
    } else if (score > weights.y) {
      ids.y = i;
      weights.y = score;
    }
    colour += energy;
    direction += v * (value * inverseSqrt(r2 + 0.01));
  }
  // Take the winners out of the broad light before evaluating them at the actual surface.
  for (var k = 0; k < 2; k++) {
    let i = ids[k];
    if (i == 0u) { continue; }
    let lamp = lamps[2u * i - 1u];
    let v = lamp.xyz - place;
    let r2 = dot(v, v);
    let source = lamps[2u * i];
    let fall = saturate(1.0 - r2 / (lamp.w * lamp.w));
    let energy = source.rgb * (fall * fall / (3.141593 * (r2 + source.w * source.w + 1.0)));
    colour -= energy;
    direction -= v * (dot(energy, vec3f(0.333333)) * inverseSqrt(r2 + 0.01));
  }
  // Preserve the dominant direction even for hundreds of bright, coincident sources in a half float.
  let scale = 1.0 / max(1.0, max(colour.r, max(colour.g, colour.b)) / 32000.0);
  return CellLight(vec4f(max(colour, vec3f(0.0)) * scale, f32(ids.x)), vec4f(direction * scale, f32(ids.y)));
}
