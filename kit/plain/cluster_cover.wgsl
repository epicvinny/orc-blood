// A depth from this very picture. Read the opaque part before drawing copies.
// In reverse Z even a single sky pixel invalidates the whole tile.
@group(0) @binding(0) var solid: texture_depth_2d;
@group(0) @binding(1) var<storage,read_write> cover: array<f32>;
var<workgroup> cells: array<f32, 64>;

@compute @workgroup_size(8, 8)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) k: u32, @builtin(workgroup_id) tile: vec3u) {
  let at = vec2i(id.xy * 2u);
  let a = min(textureLoad(solid, at, 0), textureLoad(solid, at + vec2i(1, 0), 0));
  let b = min(textureLoad(solid, at + vec2i(0, 1), 0), textureLoad(solid, at + vec2i(1), 0));
  cells[k] = min(a, b);
  workgroupBarrier();
  if (k < 16u) {
    cells[k] = min(min(cells[k], cells[k + 16u]), min(cells[k + 32u], cells[k + 48u]));
  }
  workgroupBarrier();
  if (k < 4u) {
    cells[k] = min(min(cells[k], cells[k + 4u]), min(cells[k + 8u], cells[k + 12u]));
  }
  workgroupBarrier();
  if (k == 0u) {
    let stride = (textureDimensions(solid).x + 15u) / 16u;
    cover[tile.y * stride + tile.x] = min(min(cells[0], cells[1]), min(cells[2], cells[3]));
  }
}
