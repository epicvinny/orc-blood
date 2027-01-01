// One thread per planted shape. The two render passes read the very same list.
// A sun caster may stand behind the eye. Never make it depend on a depth test.
struct Copy {
  x: vec4f, y: vec4f, z: vec4f, tint: vec4f, surface: vec4f,
}
struct Plant {
  item: Copy,
  ball: vec4f,
  // First and last metre of fading, last metre of shadow, one for a static occlusion test.
  reach: vec4f,
  // First, middle, last mesh. Below, the offset for near-only casters, and above it the row of an assembly (cull_apart.wgsl).
  pick: vec4u,
  error: vec4f,
}
struct Draw {
  indices: u32, copies: atomic<u32>, first: u32, base: i32, start: u32,
}
@group(0) @binding(1) var<storage, read> plants: array<Plant>;
// First copy, first indirect command, copies per square, number of lists.
@group(0) @binding(2) var<storage, read> offsets: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> visible: array<Copy>;
@group(0) @binding(4) var<storage, read_write> draws: array<Draw>;

// False when the list is full: it gives its place back, and the one behind it stays as it is.
fn emit(slot: u32, layer: u32, item: Copy) -> bool {
  let bin = offsets[slot];
  let i = atomicAdd(&draws[bin.y + layer].copies, 1u);
  if (i >= (bin.w >> 3u)) { atomicSub(&draws[bin.y + layer].copies, 1u); return false; }
  visible[bin.x + layer * bin.z + i] = item;
  return true;
}

@compute @workgroup_size(64)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&plants)) { return; }
  let root = vec3f(plants[i].item.x.w, plants[i].item.y.w, plants[i].item.z.w) - frame.eye.xyz;
  let metres = length(root.xz);
  let reach = plants[i].reach;
  let error = plants[i].error;
  var distance_ = metres;
  if (error.w > 0.0) {
    if (view.full.w == 0.0) { return; }
    distance_ /= view.full.w;
    if (distance_ <= -error.z) { return; }
  }
  if (distance_ >= reach.y) { return; }
  let bound = plants[i].ball;
  let at = bound.xyz - frame.eye.xyz;
  let z = dot(at, frame.ahead.xyz);
  let r = bound.w + 0.002 + abs(z) * 0.0001;
  let pixel = max(z - r, 0.0) / view.full.x;
  let branches = select(r, -error.w + 0.002 + abs(z) * 0.0001, error.w < 0.0);
  let extent = select(branches, r, pixel >= error.y);
  var seen = r * 2.0 >= pixel * view.full.y;
  for (var j = 0u; j < 5u; j++) {
    if (dot(view.sides[j], vec4f(at, 1.0)) < -extent) { seen = false; break; }
  }
  if (seen && reach.w > 0.0 && hidden(at, r)) { seen = false; }
  let casts = metres < reach.z;
  if (!seen && !casts) { return; }
  let choice = plants[i].pick & vec4u(0xffffffffu, 0xffffffffu, 0xffffffffu, 0xffffu);
  let mesh = select(select(choice.x, choice.y, pixel >= error.x), choice.z, pixel >= error.y);
  var item = plants[i].item;
  item.x.w = root.x;
  item.y.w = root.y;
  item.z.w = root.z;
  if (distance_ > reach.x || distance_ < error.w) {
    var fade = 1.0 - smoothstep(reach.x, reach.y, distance_);
    if (distance_ < error.w) { fade = smoothstep(-error.z, error.w, distance_); }
    fade = max(0.0001, fade);
    item.x.y *= fade;
    item.y.y *= fade;
    item.z.y *= fade;
    item.surface.w = f32((u32(f32(u32(item.surface.w) >> 7u) * fade) << 7u) | (u32(item.surface.w) & 127u));
  }
  // whole or pieces
  if (casts) {
    var shadow = mesh;
    if (error.z > 0.0) {
      // Keep branches for the sun, even beyond the last cut. Turning
      // the camera must not bring back fine twigs behind the eye.
      let cut = bound.w + error.x * view.full.x;
      shadow = select(choice.x, choice.y, dot(at, at) >= cut * cut);
    }
    // shadow of a whole
    let slot = shadow + 1u + choice.w;
    let lists = offsets[slot].w & 7u;
    if (lists == 1u && choice.w == 0u) {
      emit(slot, 0u, item);
    } else {
      // All outdoor squares follow the eye. Snapping the centre can
      // move it by one texel along either axis. Include that last texel.
      let d = max(abs(dot(view.sun_right.xyz, at)), abs(dot(view.sun_up.xyz, at)));
      var size = view.sun_right.w;
      var texel = view.sun_up.w;
      for (var layer = 0u; layer < lists; layer++) {
        if (d <= size + texel + branches) { emit(slot, layer, item); } // each square
        size *= 4.0;
        texel *= 4.0;
      }
    }
  }
  if (!seen) { return; }
  if (error.z > 0.0 && mesh == choice.z) {
    let height = error.z * length(vec3f(item.x.y, item.y.y, item.z.y));
    let width = error.z * length(vec3f(item.x.x, item.y.x, item.z.x));
    let centre = root + vec3f(0.0, height * 0.5, 0.0);
    let eye = normalize(-centre);
    let axis = normalize(vec3f(item.x.x, item.y.x, item.z.x));
    let side = normalize(vec3f(item.x.z, item.y.z, item.z.z));
    let dir = vec3f(dot(axis, eye), dot(side, eye), eye.y);
    let folded = dir.xy / dot(abs(dir), vec3f(1.0));
    let oct = select(folded, (1.0 - abs(folded.yx)) * sign(folded), dir.z < 0.0);
    let tile = min(vec2u((oct + 1.0) * 4.0), vec2u(7u));
    let right = normalize(vec3f(eye.z, 0.0, -eye.x) + vec3f(0.000001, 0.0, 0.0));
    let up = cross(eye, right);
    let draw = transpose(mat3x3f(width * right, height * up, width * eye));
    item.x = vec4f(draw[0], centre.x);
    item.y = vec4f(draw[1], centre.y);
    item.z = vec4f(draw[2], centre.z);
    item.surface.z = 16777216.0 + 4.0 * f32(tile.x + 8u * tile.y);
    item.surface.w = f32(u32(item.surface.w) & 127u);
  }
  emit(mesh, 0u, item);
}
