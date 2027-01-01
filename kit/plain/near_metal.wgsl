// The material pass has the mapped normal, metal fraction and roughness together.
// Trace a short reflected cone through the same boxes used by diffuse light.
@group(3) @binding(NEAR_BINDING) var<uniform> nearby: LocalLight;
var<private> reflect_from: vec3f;

fn nearby_light(s: Surface, ray: vec3f, sky: vec3f) -> vec3f {
  let view2 = dot(reflect_from, reflect_from);
  if (s.metallic <= 0.25 || s.roughness >= 0.58 || view2 >= 144.0
      || nearby.amount.z <= 0.0 || nearby.work.w == 0.0) { return sky; }
  let origin = reflect_from + s.normal * 0.012;
  let inv = select(vec3f(-1.0), vec3f(1.0), ray >= vec3f(0.0)) / max(abs(ray), vec3f(0.0001));
  var nearest = 12.0;
  var hit = vec4f(0.0);
  let spread = 1.26 * s.roughness * s.roughness;
  for (var i = 0u; i < u32(nearby.work.w); i++) {
    let box = nearby.boxes[i];
    let d = box.centre.xyz - origin;
    let size = box.half_size.xyz;
    // A surface must not see the box containing itself.
    if (box.centre.w <= 0.0 || all(abs(d) <= size + 0.015)) { continue; }
    let middle = d * inv;
    // A rough reflection still sees the face when its centre ray
    // passes just outside. Clip a cone against the two edges of the
    // face. Neighbouring pieces at the same depth can share the cone.
    let width = max(0.008, min(10.0, dot(d, ray)) * spread);
    let span = (size + width) * abs(inv);
    let entry = middle - span;
    let exit_ = middle + span;
    let first = max(entry.x, max(entry.y, entry.z));
    if (first > nearest || min(exit_.x, min(exit_.y, exit_.z)) <= max(first, 0.0)) { continue; }
    let face = entry == vec3f(first);
    let plane = select(vec3f(0.0), middle - size * abs(inv), face);
    let t = max(plane.x, max(plane.y, plane.z));
    if (t <= 0.02 || t > nearest + width || t >= 12.0) { continue; }
    let offset = abs(d - ray * t);
    let fraction = saturate((size + width - offset) / (2.0 * width));
    let sides = select(min(fraction, size / width), vec3f(1.0), face);
    let covered = sides.x * sides.y * sides.z;
    let strength = covered * box.centre.w * smoothstep(0.02, 0.09, t);
    if (strength <= 0.0) { continue; }
    if (abs(t - nearest) <= width) {
      let weight = hit.a + strength;
      hit = vec4f(mix(hit.rgb, box.tint.rgb, strength / weight), min(1.0, weight));
    } else {
      hit = vec4f(box.tint.rgb, strength);
    }
    nearest = min(nearest, t);
  }
  if (hit.a <= 0.0) { return sky; }
  let fade = (1.0 - smoothstep(6.0, 12.0, nearest)) * (1.0 - smoothstep(36.0, 144.0, view2));
  let gloss = smoothstep(0.25, 0.9, s.metallic) * (1.0 - smoothstep(0.27, 0.58, s.roughness));
  return mix(sky, hit.rgb * ambient_from(-ray), saturate(0.80 * nearby.amount.z * hit.a * fade * gloss));
}
