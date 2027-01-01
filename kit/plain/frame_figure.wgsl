// Morph targets at the front of the joint buffer are static and need no second copy.
@group(0) @binding(3) var<storage, read> last_pose: array<vec4f>;
fn old_skin(figure: u32, joints: vec4u, weights: vec4f, corner: vec3f) -> vec4f {
  if (last_pose[0].y == 0.0) { return vec4f(0.0); }
  var rows: FigureRows;
  for (var k = 0u; k < 4u; k++) {
    let at = 1u + (figure + joints[k]) * 3u - u32(last_pose[0].x);
    rows.a += last_pose[at] * weights[k];
    rows.b += last_pose[at + 1u] * weights[k];
    rows.c += last_pose[at + 2u] * weights[k];
  }
  return before.matrix * vec4f(figure_place(rows, corner), 1.0);
}
