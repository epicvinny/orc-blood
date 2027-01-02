// The instance attributes name a page and a copy. Fetch only the points
// that made the cut. A short page ends in degenerate triangles.
struct CopyRows { x: vec4f, y: vec4f, z: vec4f, tint: vec4f, finish: vec4f }
struct SolidPoint { a: vec4f, b: vec4f, paint: vec4f, shine: vec4f }
@group(0) @binding(3) var<storage, read> solid: array<SolidPoint>;
@group(0) @binding(4) var<storage, read> tree: array<u32>;
@group(0) @binding(5) var<storage, read> copies: array<CopyRows>;

fn point_of(page: u32, kind: u32, k: u32) -> u32 {
  if (kind == 0u) {
    let n = 3u * ((page >> 25u) + 1u);
    return tree[(page & 0x1ffffffu) + min(n - 1u, k)];
  }
  let first = tree[page];
  let n = (tree[page + 1u] & 255u) * 3u;
  let i = min(n - 1u, k);
  let local = (tree[first + i / 4u] >> (8u * (i % 4u))) & 255u;
  let table = first + (n + 3u) / 4u;
  if (kind == 1u) { return (tree[table + local / 2u] >> (16u * (local % 2u))) & 65535u; }
  return tree[table + local];
}

@vertex fn vs(@location(0) page: u32, @location(1) item: u32, @builtin(vertex_index) k: u32) -> Point {
  let instance = item & 0x3fffffffu;
  let t = copies[instance];
  let v = solid[point_of(page, item >> 30u, k)];
  let corner = v.a.xyz;
  let normal = vec3f(v.a.w, v.b.xy);
  let uv = v.b.zw;
  let paint = v.paint;
  let shine = v.shine;
  let x = t.x;
  let y = t.y;
  let z = t.z;
  let color = t.tint;
  let surface = t.finish;
