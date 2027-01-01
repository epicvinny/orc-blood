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
    // Carry the folds up through the flame. The base keeps its fuel
    // when an eddy breaks away at the tip.
    let roll = vec2f(1.6 * q.x + m.look.z, h * 3.6 - t * 0.66);
    let eddy = drift_even(roll) - 0.5;
    let fine = drift_even(roll * 2.8 + vec2f(eddy, -0.39 * t)) - 0.5;
    let sway = 0.20 * sin(7.1 * h - t) + 0.15 * sin(10.0 * h - 1.4 * t);
    let breeze = dot(frame.wind.xy, normalize(frame.right.xyz).xz);
    let x = q.x - h * (sway + 0.23 * min(frame.wind.z, 1.6) * breeze + 0.58 * eddy);
    let radius = 0.72 * (1.0 - h) + 0.055 + (0.22 + 0.42 * h) * (eddy + 0.60 * fine);
    let fuel = (radius - abs(x)) * 2.2;
    let top = 1.0 - smoothstep(0.63, 1.0, h + 0.11 * eddy + 0.065 * sin(1.3 * t));
    let tongue = smoothstep(-0.17, 0.18, fuel) * top * smoothstep(0.0, 0.09, h);
    let core = smoothstep(0.03, 1.24, fuel) * (1.0 - h);
    let heat = mix(vec3f(1.0, 0.30, 0.025), vec3f(1.18, 1.26, 0.59), core);
    light *= heat * (0.75 + 1.65 * core + 0.42 * fine) * tongue;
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
