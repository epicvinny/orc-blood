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
  // First, middle, last mesh and the two errors in metres (last mesh in pick.z).
  pick: vec4u,
  error: vec4f,
}
struct View {
  sides: array<vec4f, 5>,
  full: vec4f,
}
struct Draw {
  indices: u32, copies: atomic<u32>, first: u32, base: i32, start: u32,
}
@group(0) @binding(1) var<storage, read> plants: array<Plant>;
@group(0) @binding(2) var<storage, read> offsets: array<u32>;
@group(0) @binding(3) var<storage, read_write> visible: array<Copy>;
@group(0) @binding(4) var<storage, read_write> draws: array<Draw>;
@group(0) @binding(5) var<uniform> view: View;
@group(0) @binding(6) var depth: texture_2d<f32>;

// Greene, Kass and Miller, Hierarchical Z-Buffer Visibility. Infinite reverse Z:
// the nearest point must be *behind the farthest* sample of every touched tile.
// A hole, the near plane, a change of camera or an incomplete footprint keeps the object.
fn hidden(at: vec3f, r: f32) -> bool {
  if (view.full.z == 0.0) { return false; }
  let clip = frame.matrix * vec4f(at, 1.0);
  if (clip.w <= r + clip.z) { return false; }
  let ndc = clip.xy / clip.w;
  let scale = 1.0 / vec2f(length(frame.right.xyz), length(frame.up.xyz));
  let halfsize = frame.size.xy * 0.5;
  let middle = (vec2f(ndc.x, -ndc.y) + 1.0) * halfsize;
  let pad = halfsize * (scale + abs(ndc)) * r / (clip.w - r) + 2.0;
  if (any(middle < pad) || any(middle + pad >= frame.size.xy)) { return false; }
  // The first level is half size. Map by the actual size, including odd edges.
  let level = min(u32(ceil(log2(max(pad.x, pad.y)))), textureNumLevels(depth) - 1u);
  let scale_uv = vec2f(textureDimensions(depth, level)) / frame.size.xy;
  let lo = vec2u((middle - pad) * scale_uv);
  let hi = vec2u((middle + pad) * scale_uv);
  if (any(hi - lo > vec2u(2u))) { return false; }
  // The shared minimum is binary16. Leave one rounding step, even below 2^-14.
  let nearest = (clip.z / (clip.w - r)) * 1.001 + 0.00000012;
  for (var y = lo.y; y <= hi.y; y++) {
    for (var x = lo.x; x <= hi.x; x++) {
      if (nearest >= textureLoad(depth, vec2u(x, y), level).x) { return false; }
    }
  }
  return true;
}

fn emit(slot: u32, item: Copy) {
  let i = atomicAdd(&draws[slot].copies, 1u);
  visible[offsets[slot] + i] = item;
}

@compute @workgroup_size(64)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&plants)) { return; }
  let root = vec3f(plants[i].item.x.w, plants[i].item.y.w, plants[i].item.z.w) - frame.eye.xyz;
  let metres = length(root.xz);
  let reach = plants[i].reach;
  if (metres >= reach.y) { return; }
  let bound = plants[i].ball;
  let at = bound.xyz - frame.eye.xyz;
  let z = dot(at, frame.ahead.xyz);
  let r = bound.w + 0.002 + abs(z) * 0.0001;
  let pixel = max(z - r, 0.0) / view.full.x;
  var seen = r * 2.0 >= pixel * view.full.y;
  for (var j = 0u; j < 5u; j++) {
    if (dot(view.sides[j], vec4f(at, 1.0)) < -r) { seen = false; break; }
  }
  if (seen && reach.w > 0.0 && hidden(at, r)) { seen = false; }
  let casts = metres < reach.z;
  if (!seen && !casts) { return; }
  let choice = plants[i].pick;
  let error = plants[i].error;
  let mesh = select(select(choice.x, choice.y, pixel >= error.x), choice.z, pixel >= error.y);
  var item = plants[i].item;
  item.x.w = root.x;
  item.y.w = root.y;
  item.z.w = root.z;
  if (metres > reach.x) {
    let fade = max(0.0001, 1.0 - smoothstep(reach.x, reach.y, metres));
    item.x.y *= fade;
    item.y.y *= fade;
    item.z.y *= fade;
    item.surface.w = f32((u32(f32(u32(item.surface.w) >> 7u) * fade) << 7u) | (u32(item.surface.w) & 127u));
  }
  if (error.z > 0.0 && mesh == choice.z) {
    // The sun still sees the branches. A view-facing card would cast a thin line at noon.
    if (casts) { emit(choice.y + 1u, item); }
    if (!seen) { return; }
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
    emit(mesh, item);
    return;
  }
  if (seen) { emit(mesh, item); }
  if (casts) { emit(mesh + 1u, item); }
}
