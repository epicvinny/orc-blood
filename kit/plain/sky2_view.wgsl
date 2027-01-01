// View elevation and cosine of the scattering angle. Leave the narrow
// forward peak and the disc to the last pass, where neither can blur.
@group(1) @binding(0) var through: texture_2d<f32>;
@group(1) @binding(1) var returned: texture_2d<f32>;
@group(1) @binding(2) var soft_air: sampler;
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let light = frame.sun.y;
  let mu = s.uv.y * s.uv.y;
  let c = 2.0 * s.uv.x - 1.0;
  let r = EARTH + clamp(frame.eye.y * 0.001, 0.0, 50.0);
  let end = to_space(r, mu);
  let phase = 0.1875 * (1.0 + c * c);
  var left = vec3f(1.0);
  var scattered = vec3f(0.0);
  var mist = 0.0;
  for (var i = 0; i < SKY_STEPS; i++) {
    let u = (f32(i) + 0.5) / f32(SKY_STEPS);
    let t = u * u * end;
    let h = above(r, mu, t);
    let d = air_density(h);
    let up = (light * r + c * t) / (EARTH + h);
    let uv = sqrt(max(vec2f(up, h * 0.01), vec2f(0.0)));
    let direct = textureSampleLevel(through, soft_air, uv, 0.0).rgb * smoothstep(-0.025, 0.0, up);
    let bounce = textureSampleLevel(returned, soft_air, uv, 0.0).rgb;
    let extinction = loss(d);
    let next = left * exp(-extinction * (2.0 * u * end / f32(SKY_STEPS)));
    let weight = (left - next) / max(extinction, vec3f(1e-9));
    scattered += weight * (MOLECULE * d.x * phase * direct + (MOLECULE * d.x + DUST * d.y) * bounce * 0.25);
    mist += weight.y * DUST * d.y * direct.y;
    left = next;
  }
  // Match the light used by the ground. At twilight it goes to zero
  // before the moon takes over. Diffuse skylight survives the handover.
  let base = mix(frame.horizon.rgb, frame.sky.rgb, 1.0 - exp(-3.5 * mu));
  let veil = smoothstep(0.0, 0.24, mu);
  let light_air = scattered * frame.sun_color.rgb * 3.4;
  let high = mix(base, light_air, 0.56 * smoothstep(0.0, 0.35, frame.sun_color.g));
  return vec4f(mix(frame.horizon.rgb, high, veil), mist * veil);
}
