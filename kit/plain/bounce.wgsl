// Reconstruct a world sample from the eight probes that surround it. A probe inside a solid has no say.
// A nearby floor should not cut off a probe along the wall. Test each axis towards the receiver.
fn from_field(place: vec3f, n: vec3f) -> vec4f {
  let q = (place - grid_start()) / local.work.z + n * 0.22;
  // Fade against the moving centre, one cell inside the snapped border. A step across a cell boundary
  // then moves no sample and changes no weight for points that remain in range.
  let edge = vec3f(6.5, 2.5, 6.5) - abs(place / local.work.z + n * 0.22 - field_offset());
  let share = smoothstep(0.0, 1.5, min(edge.x, min(edge.y, edge.z)));
  if (share <= 0.0 || local.work.w == 0.0) { return vec4f(0.0); }
  var sum = vec4f(0.0);
  var weight = 0.0;
  for (var i = 0; i < 8; i++) {
    let offset = vec3i(i & 1, (i >> 1) & 1, i >> 2);
    let cell = vec3i(floor(q)) + offset;
    let tap = vec2i(cell.x, cell.z + cell.y * 16);
    let probe = textureLoad(field, tap, 0);
    if (probe.a < 0.0) { continue; }
    let d = vec3f(cell) - q;
    let w = 1.0 - abs(d);
    let reach = textureLoad(reach_field, tap, 0);
    var visible = 1.0;
    if (probe.a < local.work.z) {
      let both = vec3u(round(reach.rgb * 255.0));
      let steps = select(both >> vec3u(4u), both & vec3u(15u), offset == vec3i(1));
      let beyond = abs(d) - vec3f(steps) / 15.0;
      // Allow for rounding, then lose the sample before it can light the other side.
      visible = 1.0 - smoothstep(0.035, 0.17, max(beyond.x, max(beyond.y, beyond.z)));
    }
    let facing = saturate(0.5 + dot(n, d));
    let amount = w.x * w.y * w.z * visible * (0.02 + facing);
    sum += vec4f(probe.rgb, reach.a) * amount;
    weight += amount;
  }
  return sum * (share / max(weight, 0.06));
}

// Therrien et al., Screen Space Indirect Lighting with Visibility Bitmask (2023).
// Each spoke has sixteen elevation bands. A thin object masks only the bands it spans, once,
// so that grass cannot black out an entire horizon. The same visible bands carry the colour back.
fn gather(pixel: vec2i, place: vec3f, n: vec3f, far: f32, leaf: f32) -> vec4f {
  let ways = u32(local.work.x);
  let steps = u32(local.work.y);
  let radius = min(94.0, 2.0 * frame.size.y / (2.0 * length(frame.up.xyz) * far));
  var light = vec3f(0.0);
  var covered = 0.0;
  var sides = vec3f(0.0);
  let view = normalize(place);
  let thickness = mix(0.32, 0.11, leaf);
  for (var i = 0u; i < ways; i++) {
    let a = (f32(i) + 0.19) * (6.2831853 / f32(ways));
    let axis = vec2f(cos(a), sin(a));
    var mask = 0u;
    var contact = 0.0;
    // Keep the close ring complete. Four diametrically paired spokes
    // suffice on the outer ring where the weight is already falling.
    let last = steps - select(0u, i & 1u, ways == 8u && steps == 4u);
    for (var j = 1u; j <= last; j++) {
      let s = f32(j) / f32(steps);
      let p = pixel + vec2i(round(axis * (1.0 + s * s * s * radius)));
      if (any(p < vec2i(0)) || any(p >= vec2i(frame.size.xy))) { break; }
      let z = metres(p);
      if (abs(z - far) > 2.0) { continue; }
      let delta = ray_at(p) * z - place;
      let r2 = dot(delta, delta);
      if (r2 > 4.0 || r2 < 1e-6) { continue; }
      let towards = delta * inverseSqrt(r2);
      let front = dot(towards, n);
      if (front <= 0.055) { continue; }
      let back = delta + view * thickness;
      let end = dot(n, back) * inverseSqrt(max(1e-6, dot(back, back)));
      // At grazing angles a foot touches its floor even where the back edge projects
      // above the front. Keep a short contact band on the solid side of such a silhouette.
      let band = mix(0.46, 0.21, leaf) * (1.0 - smoothstep(0.002, 0.08, r2));
      let low = u32(16.0 * saturate(min(front - band, end) - 0.055));
      let high = u32(ceil(16.0 * saturate(front - 0.055)));
      let bands = ((1u << high) - 1u) & ~((1u << low) - 1u);
      let fresh = countOneBits(bands & ~mask);
      if (fresh == 0u) { continue; }
      mask |= bands;
      let weight = f32(fresh) * (1.0 - smoothstep(0.03, 4.0, r2));
      let other = textureLoad(form, p, 0);
      // A spray returns light from both sides. Only part of its silhouette
      // hides the sky from the ground, even between two close sprays.
      let opaque = 1.0 - 0.12 * other.y;
      covered += weight * opaque;
      // At the foot of a thin caster even a centimetre matters. A fixed
      // angle rejects normal error on open slopes as the sample recedes.
      let raised = smoothstep(0.002, 0.026, dot(delta, n)) * smoothstep(0.06, 0.24, front);
      contact = max(contact, raised * opaque * (1.0 - smoothstep(0.03, 0.30, r2)));
      if (local.amount.x > 0.0) {
        let facing = saturate(-dot(towards, unpack_normal(other.zw)));
        let colour = textureSampleLevel(lit, soft_, (vec2f(p) + 0.5) * frame.size.zw, 0.0).rgb;
        light += min(colour, vec3f(1.2)) * (weight * facing);
      }
    }
    sides += vec3f(axis, 1.0) * contact;
  }
  // Opposing silhouettes close the gap between feet or stones. On an open side
  // the direction sum is large, so the same samples leave the ground in the light.
  let closed = max(0.0, sides.z - length(sides.xy)) / f32(ways);
  // An isolated edge still hides part of the sky, but never as much as a crevice.
  let edge = sides.z / f32(ways) - closed;
  let strength = mix(0.21 + 0.25 * smoothstep(0.52, 0.92, n.y), 0.23, leaf);
  let shade = strength * smoothstep(0.015, 0.36, closed);
  let share = 1.0 / (16.0 * f32(ways));
  return vec4f(light * share, saturate(covered * share + shade + 0.18 * edge));
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let pixel = centre(vec2i(at.xy));
  let far = metres(pixel);
  if (far >= 85.0) { return vec4f(0.0); }
  let surface = textureLoad(form, pixel, 0);
  let n = unpack_normal(surface.zw);
  let place = ray_at(pixel) * far;
  let base = max(textureLoad(lit, pixel, 0).rgb, vec3f(0.0));
  var close = vec4f(0.0);
  if (local.amount.x + local.amount.y > 0.0) { close = gather(pixel, place, n, far, surface.y); }
  var finish = surface;
  var normal = n;
  var damp = 0.0;
  if (local.amount.w > 0.0 && local.amount.z > 0.0 && surface.x > 0.0 && surface.y < 0.5 && n.y > 0.75) {
    let box = local.boxes[u32(local.amount.w) - 1u];
    let here = place - box.centre.xyz;
    let edge = box.half_size.xz - abs(here.xz);
    damp = box.half_size.w * smoothstep(0.0, 0.16, min(edge.x, edge.y))
        * (1.0 - smoothstep(0.01, 0.04, abs(here.y - box.half_size.y))) * smoothstep(0.75, 0.96, n.y);
    // Water fills small pits first. Retain a little unevenness in the reflection.
    finish.x = mix(surface.x, min(surface.x, 0.17), damp);
    normal = normalize(mix(n, vec3f(0.0, 1.0, 0.0), 0.94 * damp));
  }
  var world = vec4f(0.0);
  if (local.amount.x + local.amount.y > 0.0 || (local.amount.z > 0.0 && finish.x > 0.0 && finish.x < 0.72 && finish.y < 0.5)) { world = from_field(place, n); }
  // In deep shade a dark pixel tells us more about missing light than about the paint.
  let value = dot(base, vec3f(0.25, 0.65, 0.1));
  let dark = saturate(1.0 - 12.5 * value);
  let tint = clamp(base / (0.20 - 0.10 * dark * dark + 1.7 * value), vec3f(0.015), vec3f(0.7));
  let amount = local.amount.x;
  var indirect = (close.rgb * 0.66 + world.rgb * (1.0 - close.a)) * tint * amount;
  // extra lamps
  // The roof masks sky, not the fire below it. Leave more of a bright surface in the light.
  let roof = world.a * (0.24 + 0.38 * dark) * (0.65 + 0.35 * saturate(n.y));
  // The roof and nearby surfaces can hide the same part of the sky.
  let contact = saturate(close.a * mix(1.66, 1.36, surface.y));
  let blocked = min(0.76, (contact + roof * (1.0 - contact)) * local.amount.y);
  let fade = 1.0 - smoothstep(32.0, 85.0, far);
  // A reflected hit already has its own light. Only the fallback to the
  // field can put sky back into a crack that the close samples just hid.
  let mirror = mirror_light(place, normal, finish, far, world.rgb * (1.0 - blocked));
  let paint = 1.0 - 0.34 * damp;
  return vec4f(indirect * paint + mirror.rgb, 1.0 - (1.0 - blocked) * (1.0 - mirror.a) * paint) * fade;
}
