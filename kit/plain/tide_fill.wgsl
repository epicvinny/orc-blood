@group(0) @binding(1) var ground: texture_2d<f32>;
@group(0) @binding(2) var channel: texture_2d<f32>;
@group(0) @binding(3) var mouth: texture_2d<f32>;
@group(0) @binding(4) var solid: texture_2d<f32>;
@group(0) @binding(5) var<storage,read_write> floor_: array<Floor>;
struct Basin { bed: vec4f, lift: f32 }
@group(0) @binding(6) var<uniform> basin: Basin;

fn under(p: vec2i) -> vec2f {
  return textureLoad(ground,clamp(p,vec2i(0),vec2i(textureDimensions(ground))-1),0).xy;
}
@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  if (!new_ground(p)) { return; }
  let uv = (world_at(p)+basin.bed.xy)*basin.bed.zw;
  let xy = uv*vec2f(textureDimensions(ground))-0.5;
  let q = vec2i(floor(xy));
  let a = fract(xy);
  // Follow the two triangles of the ground. A bilinear patch cuts
  // diagonally across a bar and can bury the last centimetre of wash.
  let nw = under(q);
  let se = under(q+vec2i(1));
  let side = select(under(q+vec2i(1,0)),under(q+vec2i(0,1)),a.y > a.x);
  let g = nw*(1.0-max(a.x,a.y)) + side*abs(a.x-a.y) + se*min(a.x,a.y);
  var river = textureLoad(channel,p,0);
  var sea = textureLoad(mouth,p,0).x;
  if (!finite_pair(river.xw) || !finite_pair(vec2f(sea))) {
    river = vec4f(0.0);
    sea = 1.0;
  }
  let height = textureLoad(solid,p,0).x;
  let base = select(river.x - river.w, g.x - basin.lift, sea >= 1.0);
  // Keep only the active layer of deep water. The long waves beyond
  // it are supplied by the sea. Dry cells retain their true elevation.
  let bottom = max(max(base,height),river.x-1.8);
  // A cut through a pier tops out at 40 cm. The ground itself may
  // rise further along a beach. Let a thin sheet climb that slope.
  let bank = sea > 0.0 && base > river.x+0.4 && base < river.x+0.9;
  let known = select(0.0,1.0,bottom < river.x+0.4 || bank);
  floor_[home(p)] = Floor(bottom,river.x,sea,g.y,safe_current(river.yz),known,1.0);
}
