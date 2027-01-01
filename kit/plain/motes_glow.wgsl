// A travelling bend lifts the flame. The last fold stretches, turns
// away from the plume and spends its fuel in the rising air.
fn burning(q: vec2f, phase: f32) -> vec3f {
  let h = q.y * 0.5 + 0.5;
  let t = frame.more.w;
  let wave = h * 8.4 - t * 6.9 + phase;
  let bend = 0.98 * sin(wave) + 0.45 * sin(wave * 1.63 + phase) + 0.29 * sin(3.1 * t - phase);
  let breeze = dot(frame.wind.xy, normalize(frame.right.xyz).xz);
  let lean = 0.40 * min(frame.wind.z, 1.6) * breeze;
  let roll = vec2f(0.69 * q.x + phase, h * 4.2 - t * 3.2);
  let eddy = drift_even(roll) - 0.5;
  let fine = drift_even(roll * 2.9 + vec2f(eddy, -1.7 * t)) - 0.5;
  let shape = eddy + 0.47 * fine;
  let x = q.x - h * (bend + lean + 0.65 * eddy);
  let waist = 0.084 * sin(14.0 * h - 11.0 * t + phase);
  let radius = 0.86 - 1.08 * h + waist + (0.38 + 0.52 * h) * shape;
  let fuel = radius - abs(x);
  let stem = smoothstep(-0.13, 0.14, fuel) * (1.0 - smoothstep(0.48, 0.80, h + 0.11 * shape));

  // Start each fold inside its parent. Both ends of this cycle are
  // dark, so restarting it never adds a flash.
  let age = fract(1.37 * t + phase * 0.159155);
  let rise = 0.37 + 0.62 * age;
  let dy = h - rise;
  let turn = sin(wave + 3.7 * age);
  let curl = x - age * (0.47 * turn + 3.6 * dy * cos(wave));
  let tip = 0.36 - 0.23 * age + 0.20 * shape - abs(curl) - 13.0 * dy * dy;
  let detached = smoothstep(-0.10, 0.105, tip) * smoothstep(0.0, 0.23, age) * (1.0 - smoothstep(0.56, 1.0, age));
  let tongue = max(stem, detached) * smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.91, 1.0, h));
  let core = smoothstep(0.02, 0.70, fuel) * (1.0 - h);
  let heat = mix(vec3f(1.0, 0.35, 0.12), vec3f(1.18, 1.21, 1.14), core);
  return heat * (0.78 + 1.27 * core + 0.44 * fine) * tongue;
}
@fragment fn fs(m: Mote) -> @location(0) vec4f {
  let q = m.corner;
  let clear = free_air(m, m.clip.xy * frame.size.zw);
  if (clear <= 0.0) { discard; }
  var light = m.light.rgb;
  let k = u32(m.look.x);
  if (k == FLAME) {
    light *= burning(q, m.look.z);
  } else {
    let core = max(1.0 - dot(q, q), 0.0);
    light *= core * core;
    if (k == POLLEN) {
      let lit = air_sun(m.centre) * cloud_shade(m.centre);
      light *= (sun.ambient_up.rgb * 0.25 + sun.sun_light.rgb * (lit / PI));
    }
  }
  return vec4f(light * clear * (1.0 - haze_at(m.centre)), 0.0);
}
