// Each group makes 64 minima of 8 by 8, then a minimum of 64 by 64.
// The missing part of an edge tile is sky, as is a hole between leaves.
@group(0) @binding(0) var source: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> pyramid: array<f32>;
var<workgroup> near_: array<f32, 64>;

@compute @workgroup_size(8, 8)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32, @builtin(workgroup_id) group: vec3u) {
  let size = textureDimensions(source);
  let small = (size + 7u) / 8u;
  var far = 0.0;
  if (all(id.xy * 8u + 7u < size)) {
    far = 1.0;
    for (var y = 0u; y < 8u; y++) {
      for (var x = 0u; x < 8u; x++) {
        far = min(far, textureLoad(source, id.xy * 8u + vec2u(x, y), 0));
      }
    }
  }
  if (all(id.xy < small)) { pyramid[id.y * small.x + id.x] = far; }
  near_[i] = far;
  for (var n = 32u; n > 0u; n >>= 1u) {
    workgroupBarrier();
    if (i < n) { near_[i] = min(near_[i], near_[i + n]); }
  }
  if (i == 0u) {
    pyramid[small.x * small.y + group.y * ((size.x + 63u) / 64u) + group.x] = near_[0];
  }
}
