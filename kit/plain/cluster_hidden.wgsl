@group(0) @binding(7) var<storage, read> cover: array<f32>;

// Bound a projected ball by the near face of its enclosing box.
// Keep large footprints, near-plane crossings and holes in the cover.
fn covered(at: vec3f, r: f32) -> bool {
  let clip = frame.matrix * vec4f(at, 1.0);
  let near = clip.w - r;
  if (near <= clip.z) { return false; }
  let ndc = clip.xy / clip.w;
  let scale = 1.0 / vec2f(length(frame.right.xyz), length(frame.up.xyz));
  let halfsize = frame.size.xy * 0.5;
  let middle = (vec2f(ndc.x, -ndc.y) + 1.0) * halfsize;
  let pad = halfsize * (scale + abs(ndc)) * r / near + 2.0;
  let low = max(middle - pad, vec2f(0.0));
  let high = min(middle + pad, frame.size.xy - 1.0);
  if (any(high < low)) { return false; }
  let lo = vec2u(low) / 16u;
  let hi = vec2u(high) / 16u;
  if (any(hi - lo > vec2u(11u))) { return false; }
  let nearest = clip.z / near * 1.001 + 1e-7;
  let stride = (u32(frame.size.x) + 15u) / 16u;
  for (var y = lo.y; y <= hi.y; y++) {
    for (var x = lo.x; x <= hi.x; x++) {
      if (nearest >= cover[y * stride + x]) { return false; }
    }
  }
  return true;
}
