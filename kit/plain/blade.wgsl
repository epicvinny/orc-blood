// Bend the two sides by the same amount. Give way only at foot level.
fn part_blades(mid: vec3f, foot: vec4f) -> vec3f {
  let from_ = mid - foot.xyz;
  let d = dot(from_.xz, from_.xz);
  let r = foot.w * foot.w;
  if (foot.w <= 0.0 || d >= r) { return vec3f(0.0); }
  let touch = (1.0 - smoothstep(0.0, r, d)) * (1.0 - smoothstep(0.26, 0.58, abs(from_.y)));
  let away = from_.xz * (0.155 * inverseSqrt(d + 0.0025));
  return vec3f(away.x, -min(0.19, max(0.0, from_.y)), away.y) * touch;
}

// Signed half width from the spine. Leave both edges at their true places
// up close. At a distance share the light over a wider, quieter stroke.
// The point has no width even then. A regular leaf costs just the branch.
fn blade_at(at: vec3f, x: vec4f, y: vec4f, z: vec4f, edge: vec4f, ahead: vec3f, up: vec3f, row: f32, a: vec4f, b: vec4f) -> vec4f {
  if (edge.w == 0.0) { return vec4f(at, 1.0); }
  let side = vec3f(dot(x.xz, edge.yz), dot(y.xz, edge.yz), dot(z.xz, edge.yz));
  let half_width = length(side);
  let pixel = 2.0 * row * length(up) * max(0.0, dot(at - side, ahead));
  let bend = f32(u32(max(0.0, WIND_MARK - edge.x)) & 127u) / 127.0;
  let stroke = min(0.014, pixel * (0.83 - 0.41 * bend));
  let width = sqrt(half_width * half_width + stroke * stroke);
  let share = half_width / max(width, 1e-6);
  var place = at + side * (width / max(half_width, 1e-6) - 1.0);
  if (a.w > 0.0 && bend > 0.0) {
    let one = part_blades(at - side, a);
    let two = part_blades(at - side, b);
    // Limit the displacement even where the two feet meet.
    let offset = one + two;
    place += offset * (bend * min(1.0, 0.24 * inverseSqrt(max(1e-6, dot(offset, offset)))));
  }
  return vec4f(place, share);
}
