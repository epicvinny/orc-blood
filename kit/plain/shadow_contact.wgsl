// Only for an opaque view with a depth prepass. Test the last few centimetres
// against reverse depth to keep a thin caster below the size of one sun texel.
@group(3) @binding(9) var contact_depth: texture_depth_2d;
fn contact_light(rel: vec3f, normal: vec3f) -> f32 {
  // part: contact shadows => return 1.0;
  let distance = dot(rel, frame.ahead.xyz);
  let weight = 1.0 - smoothstep(7.5, 12.0, distance);
  if (weight <= 0.0 || frame.wet.z > 1.5 || frame.see.w < 0.0) { return 1.0; }
  let start = frame.matrix * vec4f(rel + normal * 0.002, 1.0);
  let ray = frame.matrix * vec4f(sun.to_sun.xyz, 0.0);
  let size = vec2f(textureDimensions(contact_depth));
  let bias = 0.0015 + distance * 0.00065;
  var found = 0.0;
  for (var j = 1; j <= 4; j++) {
    let t = f32(j) * 0.017;
    let p = start + t * ray;
    if (p.w <= 0.1) { break; }
    let uv = (p.xy / p.w * vec2f(0.5, -0.5) + 0.5) * size;
    if (any(uv < vec2f(0.0)) || any(uv >= size)) { break; }
    let depth = textureLoad(contact_depth, vec2i(uv), 0);
    let gap = p.w - p.z / max(depth, 1e-7);
    // Reject unrelated silhouettes crossing the ray and fade the far end.
    found = max(found, smoothstep(bias, bias * 2.0, gap)
      * (1.0 - smoothstep(0.020, 0.055, gap)) * (1.0 - smoothstep(0.03, 0.08, t)));
  }
  return 1.0 - 0.64 * weight * found;
  // end: contact shadows
}
