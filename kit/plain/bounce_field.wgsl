// A small irradiance field in the spirit of Majercik et al., Dynamic Diffuse Global Illumination (2019).
// The six axial rays see coarse boxes. Alpha holds the nearest obstacle, negative inside a solid.
// No camera-dependent radiance and no waiting for an old sun to fade.
fn along(start: vec3f, axis: vec3f) -> vec4f {
  var distance = 12.0;
  var hit = vec4f(0.0);
  for (var i = 0u; i < u32(local.work.w); i++) {
    let box = local.boxes[i];
    let d = box.centre.xyz - start;
    let size = box.half_size.xyz;
    let side = abs(axis);
    if (any(abs(d) * (1.0 - side) > size) || box.centre.w <= 0.0) { continue; }
    let near = dot(d, axis) - dot(side, size);
    if (near < 0.0) {
      if (all(abs(d) <= size) && box.centre.w >= 0.99) { return vec4f(0.0, 0.0, 0.0, -1.0); }
      continue;
    }
    if (near < distance) {
      hit = vec4f(box.tint.rgb, box.centre.w);
      distance = near;
    }
  }
  let reach = mix(12.0, distance, hit.a);
  if (hit.a == 0.0 || local.amount.x + local.amount.z == 0.0) { return vec4f(0.0, 0.0, 0.0, reach); }
  let place = start + axis * distance;
  let n = -axis;
  var light = ambient_from(n);
  let cosine = dot(n, sun.to_sun.xyz);
  if (cosine > 0.0 && any(sun.sun_light.rgb > vec3f(0.0))) {
    let open = sun_shadow_by(place, n, floor(place.xz + frame.eye.xz), 2);
    light += sun.sun_light.rgb * (open * cosine / 3.141593);
  }
  for (var j = 0u; j < u32(frame.nebula.w); j++) {
    let lamp = frame.lamps[2u * j];
    let way = lamp.xyz - place;
    let r2 = dot(way, way);
    if (r2 >= lamp.w * lamp.w) { continue; }
    let left = 1.0 - r2 / (lamp.w * lamp.w);
    let faces = max(dot(way, n), 0.0) * inverseSqrt(r2 + 0.1);
    light += frame.lamps[2u * j + 1u].rgb * (faces * left * left / (3.141593 * (r2 + 0.5)));
  }
  let give = min(light, vec3f(1.8)) * hit.rgb * hit.a * (1.0 - smoothstep(4.0, 12.0, distance));
  return vec4f(give, reach);
}

struct Probe {
  @location(0) light: vec4f,
  @location(1) reach: vec4f,
}

@fragment fn fs(@builtin(position) at: vec4f) -> Probe {
  let cell = vec3f(floor(at.x), floor(at.y / 16.0), f32(u32(at.y) % 16u));
  let start = grid_start() + cell * local.work.z;
  var light = vec3f(0.0);
  var closest = 12.0;
  var roof = 0.0;
  var reach = vec3u(0u);
  for (var i = 0u; i < 6u; i++) {
    var axis = vec3f(0.0);
    axis[i >> 1u] = select(-1.0, 1.0, (i & 1u) != 0u);
    let ray = along(start, axis);
    if (ray.w < 0.0) { return Probe(vec4f(0.0, 0.0, 0.0, -1.0), vec4f(0.0)); }
    // A receiver is at most one cell away on each axis. Keep both signs in one byte.
    let steps = u32(round(15.0 * saturate(ray.w / local.work.z)));
    reach[i >> 1u] |= steps << (4u * (i & 1u));
    closest = min(closest, ray.w);
    // Only the upward ray closes the sky. Standing on a floor must not put us in shade.
    if (i == 3u) { roof = 1.0 - ray.w / 12.0; }
    light += ray.rgb;
  }
  return Probe(vec4f(light / 6.0, closest), vec4f(vec3f(reach) / 255.0, roof));
}
