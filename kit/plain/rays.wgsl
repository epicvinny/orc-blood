// Use the exact binding sizes from ray_tree. Each skip goes to the next sibling or out of the tree.
// A stack per lane spills on deep trees. This walk visits a fixed side first, even for rays from behind.
struct RayBox { low: vec3f, skip: u32, high: vec3f, spare: u32 }
struct RayTriangle { a: vec3f, id: u32, b: vec3f, pad: u32, c: vec3f, spare: u32 }
struct RayHit { t: f32, id: u32, uv: vec2f, found: bool }
@group(0) @binding(0) var<storage, read> ray_boxes: array<RayBox>;
@group(0) @binding(1) var<storage, read> ray_faces: array<RayTriangle>;

fn ray_hit(origin: vec3f, direction: vec3f, near: f32, far: f32) -> RayHit {
  var hit = RayHit(far, 0u, vec2f(0.0), false);
  let still = direction == vec3f(0.0);
  let inverse = 1.0 / select(direction, vec3f(1.0), still);
  let first = arrayLength(&ray_boxes) / 2u;
  var i = 0u;
  loop {
    let box = ray_boxes[i];
    let a = (box.low - origin) * inverse;
    let b = (box.high - origin) * inverse;
    // A parallel ray on a face is inside the slab, including one of zero width.
    let lo = select(min(a, b), vec3f(near), still);
    let hi = select(max(a, b), vec3f(hit.t), still);
    let outside = any(still & ((origin < box.low) | (origin > box.high)));
    if (!outside && max(max(lo.x, lo.y), max(lo.z, near)) <= min(min(hi.x, hi.y), min(hi.z, hit.t))) {
      if (i < first) { i = 2u * i + 1u; continue; }
      let start = 4u * (i - first);
      let end = min(start + 4u, arrayLength(&ray_faces));
      for (var j = start; j < end; j++) {
        // Möller and Trumbore (1997), both sides. Keep the caller's id after sorting.
        let tri = ray_faces[j];
        let e = tri.b - tri.a;
        let f = tri.c - tri.a;
        let p = cross(direction, f);
        let det = dot(e, p);
        if (det == 0.0) { continue; }
        let s = origin - tri.a;
        let q = cross(s, e);
        let uv = vec2f(dot(s, p), dot(direction, q)) / det;
        let t = dot(f, q) / det;
        if (min(uv.x, uv.y) >= 0.0 && uv.x + uv.y <= 1.0 && t >= near && t < hit.t) {
          hit = RayHit(t, tri.id, uv, true);
        }
      }
    }
    i = box.skip;
    if (i == 0u) { break; }
  }
  return hit;
}
