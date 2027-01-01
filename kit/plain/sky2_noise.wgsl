// Worley's cellular noise. Store the distance to the nearest centre
// once. The centres wrap too, so no seam passes through a moving cloud.
fn dome(p: vec2f, count: u32) -> f32 {
  let q = p * f32(count);
  var near = 1.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let offset = vec2f(f32(i), f32(j));
      let c = vec2u(floor(q) + offset + f32(count)) % vec2u(count);
      let seed = vec2f(drift_chance(c.x, c.y), drift_chance(c.x + 53u, c.y + 71u));
      let d = offset + 0.10 + 0.80 * seed - fract(q);
      near = min(near, dot(d, d));
    }
  }
  return max(1.0 - 2.5 * near, 0.0);
}

// R and G remain adjacent height slices of the shadow lattice.
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let c = vec2u(s.at.xy);
  return vec4f(drift_chance(c.x, c.y), drift_chance(c.x + 37u, c.y + 17u), dome(s.uv, 16u), dome(s.uv, 32u));
}
