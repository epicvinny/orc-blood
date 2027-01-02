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

fn raised_neighbour(delta: vec3f, normal: vec3f) -> f32 {
  let r2 = dot(delta, delta);
  let raised = dot(normal, delta) * inverseSqrt(max(r2, 1e-6));
  return smoothstep(0.14, 0.55, raised) * (1.0 - smoothstep(0.0025, 0.0144, r2));
}

// A short horizon in the receiver's tangent plane. Read the nearest surface,
// never a blur of both sides of an outline. Distances below are in metres.
fn ground_cover(rel: vec3f, normal: vec3f, pixel: vec2f) -> f32 {
  // part: ground contact => return 0.0;
  let distance = dot(rel, frame.ahead.xyz);
  if (distance >= 15.0 || frame.wet.z > 1.5 || frame.see.w < 0.0) { return 0.0; }
  // Fixed offsets avoid a jump each time the projected radius crosses a pixel.
  let size = vec2i(textureDimensions(contact_depth));
  let at = vec2i(pixel);
  let step = vec2i(2, 0);
  if (any(at < step.xx) || any(at >= size - step.xx)) { return 0.0; }
  // Issue the four independent reads together, with one bounds test.
  let depths = vec4f(textureLoad(contact_depth, at + step, 0),
                     textureLoad(contact_depth, at - step, 0),
                     textureLoad(contact_depth, at + step.yx, 0),
                     textureLoad(contact_depth, at - step.yx, 0));
  let z = frame.matrix[3].z / max(depths, vec4f(1e-7));
  let along = z / distance - 1.0;
  let across = frame.right.xyz * (2.0 * f32(step.x) * frame.size.z);
  let down = -frame.up.xyz * (2.0 * f32(step.x) * frame.size.w);
  let cover = raised_neighbour(rel * along.x + across * z.x, normal)
            + raised_neighbour(rel * along.y - across * z.y, normal)
            + raised_neighbour(rel * along.z + down * z.z, normal)
            + raised_neighbour(rel * along.w - down * z.w, normal);
  // A wall can meet a lintel too. A single raised neighbour hides less
  // of the sky there than on a flat piece of ground.
  let strength = mix(0.32, 0.62, smoothstep(0.0, 0.70, normal.y));
  return saturate(cover * strength) * (1.0 - smoothstep(8.0, 15.0, distance));
  // end: ground contact
}
