// The same wrapping lattice as the shadow. Two adjacent height slices
// share a texel, so the finer folds need only one filtered read.
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let c = vec2u(s.at.xy);
  return vec4f(drift_chance(c.x, c.y), drift_chance(c.x + 37u, c.y + 17u), 0.0, 1.0);
}
