// Isotropic return after the first bounce. In a thin sky the next order
// returns nearly the same fraction again. Sum that geometric series once.
@group(0) @binding(0) var through: texture_2d<f32>;
@group(0) @binding(1) var soft_air: sampler;
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let r = EARTH + 100.0 * s.uv.y * s.uv.y;
  let light = s.uv.x * s.uv.x;
  var source = vec3f(0.0);
  var back = vec3f(0.0);
  for (var k = 0; k < 16; k++) {
    let mu = (f32(k) + 0.5) * 0.125 - 1.0;
    let turn = sqrt((1.0 - light * light) * (1.0 - mu * mu)) * cos(2.39996 * f32(k)) + mu * light;
    let hit = r * r * (mu * mu - 1.0) + EARTH * EARTH;
    let ground = mu < 0.0 && hit >= 0.0;
    let end = select(to_space(r, mu), -r * mu - sqrt(max(hit, 0.0)), ground);
    let step = end / 12.0;
    var left = vec3f(1.0);
    for (var i = 0; i < 12; i++) {
      let t = (f32(i) + 0.5) * step;
      let h = above(r, mu, t);
      let up = (light * r + turn * t) / (EARTH + h);
      let sunward = textureSampleLevel(through, soft_air, sqrt(max(vec2f(up, h * 0.01), vec2f(0.0))), 0.0).rgb;
      let d = air_density(h);
      let extinction = loss(d);
      let next = left * exp(-extinction * step);
      let lit = (left - next) * (MOLECULE * d.x + DUST * d.y) / max(extinction, vec3f(1e-9));
      source += lit * sunward * smoothstep(-0.04, 0.0, up);
      back += lit;
      left = next;
    }
    if (ground) { source += left * 0.16 * light; }
  }
  return vec4f(source / max(vec3f(16.0) - back, vec3f(1.0)), 1.0);
}
