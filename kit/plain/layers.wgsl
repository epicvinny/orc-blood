// Four tiles, each with a sixteenth of its width wrapped round each edge. The second picture holds
// slopes to the right and up, height and roughness. Always take slopes of the unwrapped coordinates.
struct Coating {
  color: vec4f,
  detail: vec4f,
  lean: vec3f,
}

fn on_ground(p: Point, right: vec3f, down: vec3f) -> Coating {
  // wrap mesh
  let width = max(p.layer.y, 0.001);
  let at = p.within.xz / width;
  let dx = right.xz / width;
  let dy = down.xz / width;
  // The long axis may run for several pixels along a path. The sampler is anisotropic.
  let across = max(length(dx), length(dy));
  let footprint = max(abs(dx.x * dy.y - dx.y * dy.x) / max(across, 0.00001), across * 0.5);
  // By the time a filter could touch the next tile, the corner colours have taken over.
  let distance_ = length(p.place) / width;
  let near = (1.0 - smoothstep(0.026, 0.057, footprint)) * (1.0 - smoothstep(15.0, 36.0, distance_));
  let flat_ = Coating(vec4f(0.0), vec4f(0.5, 0.5, 1.0, 1.0), vec3f(0.0));
  if (near <= 0.0 || textureDimensions(color_picture).x < 2u || textureDimensions(surface_picture).x < 2u) { return flat_; }

  let first = vec3f(p.uv, p.layer.x);
  let shares = vec4f(first, max(0.0, 1.0 - dot(first, vec3f(1.0))));
  // Even a peak beside a hollow can gain only the full height range.
  // Leave a little room for rounding at the edge of the blend.
  let relief_range = 0.52;
  let blend = 0.44;
  let largest = max(max(shares.x, shares.y), max(shares.z, shares.w));
  let buried = max(0.0, largest - (relief_range + blend + 0.00001));
  // Bend the repeat a little, in patches several metres across. The small slope change cannot bring
  // a fine grain back from a coarse mip. Different periods keep adjacent materials out of step.
  let bend = vec2f(cloudy(vec3f(at * 0.81, 8.1)), cloudy(vec3f(at * 0.93, 1.3)));
  let here = at + 0.18 * bend;
  let rates = vec4f(1.0, 0.79, 1.31, 0.91);
  var base: array<vec3f, 4>;
  var detail: array<vec4f, 4>;
  var raised = vec4f(-1.0);
  for (var i = 0u; i < 4u; i++) {
    if (shares[i] <= buried) { continue; }
    let offset = vec2f(f32(i & 1u), f32(i >> 1u));
    let rate = rates[i];
    let uv = (offset + 0.0625 + fract(here * rate) * 0.875) * 0.5;
    let step_ = rate * 0.4375;
    base[i] = textureSampleGrad(color_picture, pictures, uv, dx * step_, dy * step_).rgb;
    detail[i] = textureSampleGrad(surface_picture, pictures, uv, dx * step_, dy * step_);
    // finish tiles
    raised[i] = shares[i] + relief_range * (detail[i].b - 0.5);
  }
  // A high stone shows through before the dirt beside it. At zero share a tile always contributes zero.
  let top = max(max(raised.x, raised.y), max(raised.z, raised.w));
  var w = shares * max(vec4f(0.0), raised - top + blend);
  w /= max(0.00001, dot(w, vec4f(1.0)));
  let first_tile = vec3f(p.layer.zw, p.tint.w);
  let color = base[0] * first_tile * w.x + base[1] * w.y + base[2] * w.z + base[3] * w.w;
  let relief = detail[0] * w.x + detail[1] * w.y + detail[2] * w.z + detail[3] * w.w;
  let fine = near * (1.0 - smoothstep(0.006, 0.038, footprint));
  let slope = mix(vec2f(0.5), relief.rg, fine);
  let open = mix(1.0, 0.74 + 0.26 * smoothstep(0.0, 0.58, relief.b), near);
  // Keep broad mottling on banks, even after individual grains disappear.
  let shade = 0.68 + 0.42 * bend.x + 0.22 * bend.y;
  let lean = 0.75 * (p.side_x * (2.0 * slope.x - 1.0) - p.side_z * (2.0 * slope.y - 1.0));
  return Coating(vec4f(color * shade, near), vec4f(slope, open, mix(1.0, relief.a, fine)), lean);
}
