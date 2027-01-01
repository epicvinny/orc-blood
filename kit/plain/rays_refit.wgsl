// For a moving mesh, keep faces in the original spatial order. Dispatch once per row, deepest first.
// A dispatch boundary makes the children's writes visible even across workgroups. Rebuild the order
// when parts change neighbours. Nodes and faces have exactly the layout of rays.wgsl.
struct RayBox { low: vec3f, skip: u32, high: vec3f, spare: u32 }
struct RayTriangle { a: vec3f, id: u32, b: vec3f, pad: u32, c: vec3f, spare: u32 }
@group(0) @binding(0) var<storage, read_write> boxes: array<RayBox>;
@group(0) @binding(1) var<storage, read> faces: array<RayTriangle>;
@group(0) @binding(2) var<uniform> row_start: u32;

@compute @workgroup_size(64)
fn refit(@builtin(global_invocation_id) thread: vec3u) {
  let i = row_start + thread.x;
  if (thread.x > row_start || i >= arrayLength(&boxes)) { return; }
  let first = arrayLength(&boxes) / 2u;
  var lo: vec3f;
  var hi: vec3f;
  if (i >= first) {
    let start = 4u * (i - first);
    lo = faces[start].a;
    hi = lo;
    for (var j = start; j < min(start + 4u, arrayLength(&faces)); j++) {
      let f = faces[j];
      lo = min(lo, min(f.a, min(f.b, f.c)));
      hi = max(hi, max(f.a, max(f.b, f.c)));
    }
  } else {
    let l = boxes[2u * i + 1u];
    let r = boxes[2u * i + 2u];
    lo = min(l.low, r.low);
    hi = max(l.high, r.high);
  }
  var next = i;
  while (next != 0u && (next & 1u) == 0u) { next = (next - 1u) / 2u; }
  boxes[i] = RayBox(lo, select(next + 1u, 0u, next == 0u), hi, 0u);
}
