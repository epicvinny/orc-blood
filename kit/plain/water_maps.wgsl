// Four maps of how steep the waves make the water round the camera, each coarser and wider than the one before. A pixel looks here instead of adding up
// a hundred waves. Behind water_terms.wgsl. After a change: node kit/plain/make-shader.mjs

@group(0) @binding(1) var white_maps: texture_2d_array<f32>;
@group(0) @binding(2) var soft_: sampler;

// The slope of the surface along x and z, height on the near map, and what is left of its foam.
fn slope_of(layer: u32, uv: vec2f) -> vec4f {
  let map = terms.maps[layer];
  let p = map.xy + (uv - 0.5) * map.z;
  var lean = vec2f(0.0);
  var change = vec3f(0.0);
  var height = 0.0;
  for (var i = 0u; i < u32(map.w); i++) {
    let w = terms.waves[i];
    let t = of_turn(dot(w.at.xy, p) + w.at.z) * w.seen[layer];
    lean -= w.lean.xy * t.x;
    change += w.at.w * t.y * vec3f(w.at.x * w.at.x, w.at.y * w.at.y, w.at.x * w.at.y);
    if (layer == 0u) { height += w.breaks.w * t.y; }
  }
  // The two principal directions can compress by quite different amounts.
  let sides = 1.0 - change.xy;
  let area = sides.x * sides.y - change.z * change.z;
  let tilt = (sides.yx * lean + change.z * lean.yx) / max(area, 0.18);
  return vec4f(tilt, height, textureSampleLevel(white_maps, soft_, uv, layer, 0.0).r);
}
struct Maps {
  @location(0) a: vec4f,
  @location(1) b: vec4f,
  @location(2) c: vec4f,
  @location(3) d: vec4f,
}
@fragment fn fs(s: Spot) -> Maps { return Maps(slope_of(0u, s.uv), slope_of(1u, s.uv), slope_of(2u, s.uv), slope_of(3u, s.uv)); }
