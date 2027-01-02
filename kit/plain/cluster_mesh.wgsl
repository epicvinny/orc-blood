// Each row of the dispatch chooses a cut for one material and one view.
// The same sphere and error decide both sides of a parent-child boundary.
struct Node {
  ball: vec4f, error: f32, parent: u32, start: u32, pages: u32, cone: vec4f,
}
struct Rows { x: vec4f, y: vec4f, z: vec4f, tint: vec4f, surface: vec4f }
struct Job {
  first: u32, nodes: u32, row: u32, source: u32,
  copies: u32, texel: f32, output: u32, later: u32,
  wait: u32, both: u32, width: u32, pad: u32,
}
struct Command { vertices: u32, copies: atomic<u32>, start: u32, base: u32, row: u32 }
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> rows: array<Rows>;
@group(0) @binding(3) var<storage, read> planted: array<u32>;
@group(0) @binding(4) var<storage, read_write> pages: array<vec2u>;
@group(0) @binding(7) var<storage, read> jobs: array<Job>;
@group(0) @binding(8) var<storage, read_write> draws: array<Command>;
@group(0) @binding(9) var<storage, read_write> waiting: array<u32>;

fn sphere(b: vec4f, t: Rows, scale: f32) -> vec4f {
  let c = vec4f(b.xyz, 1.0);
  return vec4f(dot(c, t.x), dot(c, t.y), dot(c, t.z), b.w * scale);
}
fn fits(error: f32, b: vec4f, pixels: f32, texel: f32) -> bool {
  return error == 0.0 || error * pixels <= select(dot(frame.ahead.xyz, b.xyz) - b.w, texel, texel > 0.0);
}
fn outside(b: vec4f) -> bool {
  let m = transpose(frame.matrix);
  let c = vec4f(b.xyz, 1.0);
  for (var j = 0u; j < 2u; j++) {
    let a = m[3] + m[j];
    let d = m[3] - m[j];
    if (dot(c, a) < -b.w * length(a.xyz) || dot(c, d) < -b.w * length(d.xyz)) { return true; }
  }
  return dot(c, m[3] - m[2]) < -b.w;
}
fn choose(job: Job, id: u32, index: u32) {
  let row = job.row + index / job.nodes;
  let i = job.first + index % job.nodes;
  let t = rows[row];
  let axes = transpose(mat3x3f(t.x.xyz, t.y.xyz, t.z.xyz));
  let squared = vec3f(dot(axes[0], axes[0]), dot(axes[1], axes[1]), dot(axes[2], axes[2]));
  let scale = sqrt(max(squared.x, max(squared.y, squared.z)));
  let b = sphere(nodes[i].ball, t, scale);
  let eye = job.texel == 0.0;
  if (!again) {
    let limit = clamp(3.0 - frame.right.w, 1.0, 3.0);
    let pixels = scale * select(1.0, frame.size.y * 0.5 / (limit * length(frame.up.xyz)), eye);
    if (!fits(nodes[i].error, b, pixels, job.texel)) { return; }
    let parent = nodes[i].parent;
    if (parent < job.nodes) {
      let p = job.first + parent;
      if (fits(nodes[p].error, sphere(nodes[p].ball, t, scale), pixels, job.texel)) { return; }
    }
    if (eye) {
      if (outside(b)) { return; }
      // Undo the copy's rotation and stretch. Normals in the cone and
      // the radius used to widen it both live in the original mesh.
      let cone = nodes[i].cone;
      if (job.both == 0u && cone.w < 1.0) {
        let d = (b.xyz * axes) / squared;
        if (dot(cone.xyz, d) > length(d) * cone.w + nodes[i].ball.w) { return; }
      }
    }
  }
  if (eye && job.later != 0u && hidden(b.xyz, b.w)) {
    if (!again) {
      let k = atomicAdd(&draws[3u * id + 2u].copies, 1u);
      waiting[job.wait + k] = index;
    }
    return;
  }
  let size = nodes[i].pages;
  let kind = size >> 16u;
  let start = nodes[i].start;
  let count = select((size + 383u) / 384u, size & 65535u, kind != 0u);
  let first = select(job.output, job.later, again) +
              atomicAdd(&draws[3u * id + u32(again)].copies, count);
  for (var j = 0u; j < count; j++) {
    // Original files have plain 32 bit indices. For those the top seven
    // bits hold the triangle count minus one. New files have a page table.
    let n = min(128u, size / 3u - 128u * j);
    let raw = (start + 384u * j) | ((n - 1u) << 25u);
    pages[first + j] = vec2u(select(raw, start + 2u * j, kind != 0u), row | (kind << 30u));
  }
}

const again = false;
@compute @workgroup_size(64)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) grid: vec3u) {
  let job = jobs[id.y];
  if (job.texel < 0.0 || (again && job.later == 0u)) { return; }
  var copies = job.copies;
  if (job.source != 0xffffffffu) { copies = planted[job.source]; }
  var end = copies * job.nodes;
  if (again) { end = atomicLoad(&draws[3u * id.y + 2u].copies); }
  for (var i = id.x; i < end; i += grid.x * 64u) {
    var index = i;
    if (again) { index = waiting[job.wait + i]; }
    choose(job, id.y, index);
  }
}
