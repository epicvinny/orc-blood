// Trace once per direction in the small reflection map. The usual smaller sizes
// then soften the silhouettes on rough metal, including what is behind the eye.
@group(2) @binding(3) var<uniform> nearby: LocalLight;

fn around_boxes(way: vec3f, sky: vec3f) -> vec3f {
  if (nearby.amount.z <= 0.0 || nearby.work.w == 0.0) { return sky; }
  let inverse = select(vec3f(-1.0), vec3f(1.0), way >= vec3f(0.0)) / max(abs(way), vec3f(0.00001));
  var nearest = 32.0;
  var tint = vec4f(0.0);
  var face = vec3f(0.0);
  for (var i = 0u; i < u32(nearby.work.w); i++) {
    let box = nearby.boxes[i];
    let middle = box.centre.xyz * inverse;
    let extent = box.half_size.xyz * abs(inverse);
    let start = middle - extent;
    let end = middle + extent;
    let enter = max(start.x, max(start.y, start.z));
    let leave = min(end.x, min(end.y, end.z));
    // Ignore the box the eye is in. A damp top alone has no sides.
    if (enter <= 0.0 || enter >= nearest || enter >= leave || box.centre.w == 0.0) { continue; }
    nearest = enter;
    let axis = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), start.y > start.z);
    face = -sign(way) * select(axis, vec3f(1.0, 0.0, 0.0), start.x == enter);
    // A grazing ray passes through very little of a crown.
    let cover = box.centre.w * smoothstep(0.0, 0.04 + 0.75 * (1.0 - box.centre.w), leave - enter);
    tint = vec4f(box.tint.rgb, cover);
  }
  let light = ambient_from(face) + sun.sun_light.rgb * (saturate(dot(face, sun.to_sun.xyz)) / PI);
  let share = smoothstep(0.0, 0.5, nearest) * (1.0 - smoothstep(18.0, 32.0, nearest));
  return mix(sky, light * tint.rgb, tint.a * share * saturate(nearby.amount.z));
}
