// A thread chooses one group, using the same test for itself as for its
// parent. Their nested bounds and increasing errors make this a single cut.
// The index buffer is rebuilt on the card. Vertices and materials stay put.
struct Rows { x: vec4f, y: vec4f, z: vec4f, tint: vec4f, surface: vec4f }
@group(0) @binding(1) var<storage, read> tree: array<u32>;
@group(0) @binding(2) var<uniform> rows: Rows;
@group(0) @binding(3) var<storage, read_write> indices: array<u32>;
@group(0) @binding(4) var<storage, read_write> draw: array<atomic<u32>>;

fn sphere(i: u32, scale: f32) -> vec4f {
  let p = bitcast<vec4f>(vec4u(tree[i], tree[i + 1u], tree[i + 2u], tree[i + 3u]));
  let c = vec4f(p.xyz, 1.0);
  return vec4f(dot(c, rows.x), dot(c, rows.y), dot(c, rows.z), p.w * scale);
}
fn fits(i: u32, b: vec4f, pixels: f32) -> bool {
  let error = bitcast<f32>(tree[i + 4u]);
  return error == 0.0 || error * pixels <= dot(frame.ahead.xyz, b.xyz) - b.w;
}

// A whole group copies each strip together. Using one lane per strip
// would read several hundred unrelated indices between adjacent lanes.
var<workgroup> kept: atomic<u32>;
var<workgroup> strips: array<vec3u, 64>;

fn choose(node: u32) {
  let count = tree[arrayLength(&tree) - 4u];
  if (node >= count) { return; }
  let i = node * 8u;
  let axes = transpose(mat3x3f(rows.x.xyz, rows.y.xyz, rows.z.xyz));
  let scale = max(length(axes[0]), max(length(axes[1]), length(axes[2])));
  let b = sphere(i, scale);
  let limit = clamp(3.0 - frame.right.w, 1.0, 3.0);
  let pixels = scale * frame.size.y * 0.5 / (limit * length(frame.up.xyz));
  if (!fits(i, b, pixels)) { return; }
  let parent = tree[i + 5u];
  if (parent < count && fits(parent * 8u, sphere(parent * 8u, scale), pixels)) { return; }
  let m = transpose(frame.matrix);
  let c = vec4f(b.xyz, 1.0);
  for (var j = 0u; j < 2u; j++) {
    let a = m[3] + m[j];
    let d = m[3] - m[j];
    if (dot(c, a) < -b.w * length(a.xyz) || dot(c, d) < -b.w * length(d.xyz)) { return; }
  }
  if (dot(c, m[3] - m[2]) < -b.w) { return; }
  if (hidden(b.xyz, b.w)) { return; }
  let src = tree[i + 6u];
  let n = tree[i + 7u];
  let first = atomicAdd(&draw[0], n);
  strips[atomicAdd(&kept, 1u)] = vec3u(src, first, n);
}

@compute @workgroup_size(64)
fn cs(@builtin(workgroup_id) group: vec3u, @builtin(num_workgroups) grid: vec3u,
      @builtin(local_invocation_index) lane: u32) {
  // tree_groups gives each workgroup one to 64 consecutive nodes.
  let nodes = tree[arrayLength(&tree) - 4u];
  let width = (nodes + grid.x - 1u) / grid.x;
  if (lane < width) { choose(group.x * width + lane); }
  workgroupBarrier();
  let count = atomicLoad(&kept);
  for (var i = 0u; i < count; i++) {
    let part = strips[i];
    for (var j = lane; j < part.z; j += 64u) {
      indices[part.y + j] = tree[part.x + j];
    }
  }
}
