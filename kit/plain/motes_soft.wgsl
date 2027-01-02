// McGuire and Bavoil, Weighted Blended Order-Independent Transparency.
// The host adds RGB but blends alpha as coverage. Keep the weight in red
// on the second target. No sorting and no need for a second blend rule.
struct Veil { @location(0) color: vec4f, @location(1) weight: f32 }
@fragment fn fs(m: Mote) -> Veil {
  let q = m.corner;
  let r2 = dot(q, q);
  if (r2 >= 1.0) { discard; }
  let uv = m.clip.xy / ceil(frame.size.xy * 0.5);
  let k = u32(m.look.x);
  var cover = free_air(m, uv);
  if (cover <= 0.0) { discard; }
  var light = m.light.rgb;
  let t = frame.more.w + m.look.z;
  if (k == RAIN || k == RAIN_HIT) {
    let behind = textureSampleLevel(background, air_sampler, uv, 0.0).rgb;
    let sky = sun.ambient_up.rgb + 0.07 * sun.sun_light.rgb * cloud_shade(m.centre);
    light = max(behind, light * sky);
    if (k == RAIN_HIT) {
      let edge = 0.82 * q.x * q.x - 0.14 + 0.24 * sin(q.x * 16.0 + m.look.z);
      cover *= (1.0 - smoothstep(edge - 0.22, edge + 0.1, q.y)) * smoothstep(0.0, 0.42, 1.0 - r2);
    } else {
      let skyward = textureLoad(solid, vec2i(uv * frame.size.xy), 0) == 0.0;
      cover *= select(1.0, 0.09, skyward) * (1.0 - smoothstep(0.0, 1.0, r2));
    }
  } else if (k == HEAT) {
    // Read the scene before adding sparks. Do not pull a foreground
    // shape across the heat when it meets a wall.
    let curl = vec2f(flicker(q, t * 4.6), flicker(q.yx, -t * 3.2));
    let offset = curl * (1.0 - r2) * (1.6 * frame.size.zw);
    let sample_at = clamp(uv + offset, vec2f(0.0), 1.0 - frame.size.zw);
    cover = min(cover, free_air(m, sample_at)) * (1.0 - r2);
    light = textureSampleLevel(background, air_sampler, sample_at, 0.0).rgb;
  } else {
    let direct = air_sun(m.centre) * cloud_shade(m.centre);
    var lit = sun.ambient_up.rgb + sun.sun_light.rgb * (0.45 / PI * direct);
    for (var i = 0u; i < u32(frame.nebula.w); i++) {
      let lamp = frame.lamps[2u * i];
      let delta = m.centre - lamp.xyz;
      let d = dot(delta, delta);
      if (d < lamp.w * lamp.w) {
        let strength = 1.0 - d / (lamp.w * lamp.w);
        lit += frame.lamps[2u * i + 1u].rgb * (0.13 * strength * strength / (d + 0.25));
      }
    }
    if (k == LEAF) {
      let edge = 1.0 - abs(q.y) - q.x * q.x * 1.85;
      cover *= smoothstep(0.0, 0.14, edge);
      light *= 0.8 + 0.42 * (1.0 - smoothstep(0.0, 0.07, abs(q.x))) + 0.14 * q.y;
    } else if (k == SMOKE_MOTE || k == DUST_MOTE) {
      let at = q * 2.0 + vec2f(m.look.z, -0.21 * t);
      let a = drift_even(at) * 0.6 + drift_even(at * 2.63 + 8.0) * 0.4;
      cover *= smoothstep(0.0, 0.6, (1.0 - r2) * a);
    } else {
      cover *= (1.0 - r2) * select(1.0, 1.0 - r2, k == SNOW);
    }
    light = in_haze(light * lit, m.centre);
  }
  let alpha = saturate(cover);
  let w = alpha * (0.1 + 0.9 * alpha);
  return Veil(vec4f(light * w, alpha), w);
}
