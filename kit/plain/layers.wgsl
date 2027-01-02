// Four tiles, each with a sixteenth of its width wrapped round each edge. The second picture holds
// slopes to the right and up, height and roughness. Always take slopes of the unwrapped coordinates.
struct Coating {
  color: vec4f,
  detail: vec4f,
  lean: vec3f,
  height: f32,
}

// The inner edge reflects sky. The damp rim extends a little higher.
fn pooled(height: f32, up: f32, rain: f32) -> vec2f {
  let level = 0.13 + 0.38 * rain;
  let low = 1.0 - smoothstep(vec2f(level - 0.036, level + 0.02), vec2f(level + 0.036, level + 0.13), vec2f(height));
  return low * (smoothstep(0.93, 0.994, up) * smoothstep(0.0, 0.15, rain));
}

// Each ring dies before reaching the edge of its square. Stagger the
// beginnings and change the impact point only between rings.
fn rain_ring(at: vec2f, time: f32, rain: f32) -> vec2f {
  let q = at * 2.0;
  let key = fract(dot(floor(q), vec2f(0.57321, 0.23964)));
  let beat = time * (0.74 + 0.83 * key) + 13.0 * key;
  let h = fract((floor(beat) * 0.327 + key) * vec3f(13.7, 31.1, 47.3));
  let d = fract(q) - (0.33 + 0.34 * h.xy);
  let r = length(d);
  let age = fract(beat);
  let side = clamp((r - age * 0.30) * 36.0, -1.0, 1.0);
  let wave = side * (1.0 - side * side) * (1.0 - age) * smoothstep(0.0, 0.08, age);
  return d * (select(0.0, 0.27, h.z < rain) * wave / max(0.01, r));
}

// The mesh gives the depth to the lip. The height picture breaks up
// the waterline around pebbles without repeating the shape of the pool.
fn pool_cover(p: Point, height: f32, rain: f32) -> vec2f {
  let stored = frame.laid[1].w;
  let up = normalize(p.normal).y;
  if (stored == 0.0) { return pooled(height, up, rain); }
  if (p.surface.z <= 0.0 || stored <= 1.0) { return vec2f(0.0); }
  let fill = stored - 1.0;
  let depth = p.surface.z - (1.0 - fill) * 0.03 - 0.016 * height;
  let rim = smoothstep(vec2f(-0.001, -0.007), vec2f(0.003, -0.001), vec2f(depth));
  return rim * smoothstep(0.0, 0.003, p.surface.z) * smoothstep(0.93, 0.988, up);
}

fn soak(s: ptr<function, Surface>, p: Point, coat: Coating, rain: f32) {
  let wet = coat.color.a * pool_cover(p, coat.height, rain);
  (*s).albedo *= 1.0 - 0.25 * wet.y;
  if (wet.x <= 0.0) { return; }
  var slope = vec2f(0.0);
  let distance_ = length(p.place);
  let drops = select(rain, frame.laid[2].w, frame.laid[1].w > 0.0);
  if (drops > 0.0 && distance_ < 12.0) {
    slope = rain_ring(p.place.xz + sun.eye.xz, frame.more.w, drops) * (1.0 - smoothstep(5.0, 12.0, distance_));
  }
  let flat_ = vec3f(slope.x, 1.0, slope.y);
  (*s).normal = normalize(mix((*s).normal, flat_, 0.98 * wet.x));
  (*s).roughness = mix((*s).roughness, 0.058, wet.x);
  // Marked hollows keep the ordinary reflection map, including nearby walls.
  if (frame.laid[1].w > 0.0) { return; }
  // In a shallow pool the reflected ray sees the sky above the bank.
  // The usual Fresnel term still controls the strength at grazing angles.
  let ray = reflect(normalize(p.place), (*s).normal);
  let sky = mix(frame.horizon.rgb, frame.sky.rgb, smoothstep(0.01, 0.72, ray.y));
  mirrored = vec4f(sky, wet.x * smoothstep(-0.04, 0.12, ray.y));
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
  let flat_ = Coating(vec4f(0.0), vec4f(0.5, 0.5, 1.0, 1.0), vec3f(0.0), 1.0);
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
  // Each tile at the size that its scan has in the world, for a width of 2.8 m.
  let rates = vec4f(1.4, 1.22, 1.31, 1.3);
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
  return Coating(vec4f(color * shade, near), vec4f(slope, open, mix(1.0, relief.a, fine)), lean, relief.b);
}
