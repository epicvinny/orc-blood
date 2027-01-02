// Each complex inverse transform gives two real fields. One group owns a
// row, then a second pass reads the transposed rows as columns.
struct Fields {
  // height, xx, shift x, shift z
  shape: vec4f,
  // slope x, slope z, zz, xz
  lean: vec4f,
}
var<workgroup> line: array<Fields, N>;
var<workgroup> roots: array<vec2f, N / 2u>;
fn product(a: vec4f, b: vec2f) -> vec4f { return a * b.x + a.yxwz * vec4f(-b.y, b.y, -b.y, b.y); }
fn pair(a: vec2f, b: vec2f) -> vec2f { return a + vec2f(-b.y, b.x); }

@compute @workgroup_size(N / 2u)
fn cs(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) i: u32) {
  roots[i] = circle(TAU * f32(i) / f32(N));
  let at = reverseBits(i) >> (32u - firstTrailingBit(N));
  line[at] = read_wave(vec3u(i, group.xy));
  line[at + 1u] = read_wave(vec3u(i + N / 2u, group.xy));
  workgroupBarrier();
  for (var step = 1u; step < N; step *= 2u) {
    let j = i & (step - 1u);
    let low = 2u * i - j;
    let root = roots[j * (N / 2u / step)];
    let a = line[low];
    let b = line[low + step];
    let h = product(b.shape, root);
    let s = product(b.lean, root);
    line[low] = Fields(a.shape + h, a.lean + s);
    line[low + step] = Fields(a.shape - h, a.lean - s);
    workgroupBarrier();
  }
  write_wave(vec3u(group.x, i, group.y), line[i]);
  write_wave(vec3u(group.x, i + N / 2u, group.y), line[i + N / 2u]);
}
