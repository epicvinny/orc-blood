// Light left after a slant path to space. Use more cells near the ground and the horizon.
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let r = EARTH + 100.0 * s.uv.y * s.uv.y;
  let mu = s.uv.x * s.uv.x;
  let end = to_space(r, mu);
  var sum = vec3f(0.0);
  for (var i = 0; i < 32; i++) {
    let u = (f32(i) + 0.5) / 32.0;
    sum += air_density(above(r, mu, end * u * u)) * (2.0 * u * end / 32.0);
  }
  return vec4f(exp(-loss(sum)), 1.0);
}
