// Only light is added. Keep the foot still and let the thinner tongues
// travel up through the flame, instead of varying the whole lamp.
fn sun_on_mote(p: vec3f) -> f32 {
  for (var i = 0u; i < u32(sun.maps.x); i++) {
    let k = sun.cascades[i];
    let v = vec4f(p, 1.0);
    let q = vec3f(dot(k.right, v), dot(k.up, v), dot(k.depth, v));
    if (q.z < 0.999 && max(abs(q.x), abs(q.y)) < 0.97) {
      return textureSampleCompareLevel(shadows, shadow_sampler, q.xy * vec2f(0.5, -0.5) + 0.5, u32(k.size.z), q.z);
    }
  }
  return 1.0;
}
@fragment fn fs(m: Mote) -> @location(0) vec4f {
  let q = m.corner;
  let clear = free_air(m, m.clip.xy * frame.size.zw);
  if (clear <= 0.0) { discard; }
  var light = m.light.rgb;
  let k = u32(m.look.x);
  if (k == FLAME) {
    let t = frame.more.w * 5.1 + m.look.z;
    let h = q.y * 0.5 + 0.5;
    let twist = flicker(q, t);
    let sway = 0.24 * sin(7.1 * h - t) + 0.17 * sin(10.0 * h - t * 1.4);
    let x = q.x - h * (sway + 0.34 * frame.wind.z * dot(frame.wind.xy, normalize(frame.right.xyz).xz));
    let radius = 0.77 * (1.0 - h) + 0.18 * twist * h + 0.045;
    let fuel = (radius - abs(x)) * 2.4;
    let top = 1.0 - smoothstep(0.67, 1.0, h + 0.09 * sin(t * 1.3));
    let tongue = smoothstep(-0.11, 0.13, fuel) * top * smoothstep(0.0, 0.11, h);
    let core = smoothstep(0.04, 1.10, fuel) * (1.0 - h);
    light *= mix(vec3f(1.0, 0.21, 0.035), vec3f(1.15, 1.24, 0.68), core) * (0.56 + 1.2 * core) * tongue;
  } else {
    let core = max(1.0 - dot(q, q), 0.0);
    light *= core * core;
    if (k == POLLEN) {
      let lit = sun_on_mote(m.centre) * cloud_shade(m.centre);
      light *= (sun.ambient_up.rgb * 0.25 + sun.sun_light.rgb * (lit / PI));
    }
  }
  return vec4f(light * clear * (1.0 - haze_at(m.centre)), 0.0);
}
