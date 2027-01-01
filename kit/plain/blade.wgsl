// Signed half width from the spine. Leave both edges at their true places
// up close. At a distance share the light over a wider, quieter stroke.
// The point has no width even then. A regular leaf costs just the branch.
fn blade_at(at: vec3f, x: vec4f, y: vec4f, z: vec4f, edge: vec4f, ahead: vec3f, up: vec3f, row: f32) -> vec4f {
  if (edge.w == 0.0) { return vec4f(at, 1.0); }
  let side = vec3f(dot(x.xz, edge.yz), dot(y.xz, edge.yz), dot(z.xz, edge.yz));
  let half_width = length(side);
  let pixel = 2.0 * row * length(up) * max(0.0, dot(at - side, ahead));
  let bend = f32(u32(max(0.0, WIND_MARK - edge.x)) & 127u) / 127.0;
  let stroke = min(0.014, pixel * (0.83 - 0.41 * bend));
  let width = sqrt(half_width * half_width + stroke * stroke);
  let share = half_width / max(width, 1e-6);
  return vec4f(at + side * (width / max(half_width, 1e-6) - 1.0), share);
}
