struct View {
  sides: array<vec4f, 5>,
  full: vec4f,
  sun_right: vec4f, // radius of the first square in w
  sun_up: vec4f, // metres per shadow texel in w
}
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
