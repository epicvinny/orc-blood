// A point in the air has no surface normal to offset. Use the same
// overlap as the ground, with just one filtered comparison in each map.
fn air_shadow(k: Cascade, at: vec4f) -> vec2f {
  let q = vec3f(dot(at, k.right), dot(at, k.up), dot(at, k.depth));
  let side = 1.0 - smoothstep(0.84, 0.98, max(abs(q.x), abs(q.y)));
  let share = side * smoothstep(0.0003, 0.006, min(q.z, 1.0 - q.z));
  if (share <= 0.0) { return vec2f(0.0); }
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  let lit = textureSampleCompareLevel(shadows, shadow_sampler, uv, u32(k.size.z), q.z);
  return vec2f(lit * share, share);
}

fn air_sun(p: vec3f) -> f32 {
  if (sun.maps.x <= 0.0) { return 1.0; }
  let at = vec4f(p, 1.0);
  var left = 1.0;
  var light = 0.0;
  for (var i = 0u; i < u32(sun.maps.x); i++) {
    let sample = air_shadow(sun.cascades[i], at);
    light += left * sample.x;
    left *= 1.0 - sample.y;
    if (left <= 0.0) { break; }
  }
  light += left;
  // Outdoor shadows keep a separate square for distant ground.
  let hill = sun.cascades[4];
  if (light > 0.0 && hill.size.y > 0.0) {
    let sample = air_shadow(hill, at);
    light = min(light, 1.0 - sample.y + sample.x);
  }
  return light;
}
