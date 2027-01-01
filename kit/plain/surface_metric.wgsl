// A repeating scan in the object's own metres. The original atlas of the model
// still supplies broad colour, worn edges, cavities, cutouts and the metal mask.
@group(2) @binding(6) var tile_colour: texture_2d<f32>;
@group(2) @binding(7) var tile_relief: texture_2d<f32>;
@group(2) @binding(8) var tile_sampler: sampler;

fn lay_tile(s: ptr<function, Surface>, p: Point, right: vec3f, down: vec3f, pixel: f32) {
  let layer = finishes[0];
  if (layer.fine.z < 1.0 || p.surface.y < 0.0 || textureDimensions(tile_colour).x <= 128u) { return; }
  let repeat = 1.0 / layer.fine.w;
  let near = (1.0 - smoothstep(0.014, 0.085, pixel * repeat))
           * (1.0 - smoothstep(9.0, 19.0, length(p.place)));
  if (near <= 0.0) { return; }

  // The same three directions as laid_on. Use the smooth mesh normal for the
  // weights so that the old normal map cannot choose between projections.
  let n = normalize(p.normal);
  let sides = abs(vec3f(dot(n, p.side_x), dot(n, p.side_y), dot(n, p.side_z)));
  let axes = sides * sides * sides;
  let weights = max(axes * axes - 0.002, vec3f(0.0));
  let blend = weights / dot(weights, vec3f(1.0));
  let index = u32(layer.fine.z) - 1u;
  let start = vec2f(f32(index % 3u), f32(index / 3u)) * (1344.0 / 4096.0) + 96.0 / 4096.0;
  let span = 1216.0 / 4096.0;
  let pos = p.within * repeat;
  let dx = right * (repeat * span);
  let dy = down * (repeat * span);
  let count = select(1u, 3u, FINISH_DETAIL == 2u);
  var color = vec3f(0.0);
  var lean = vec3f(0.0);
  var surface = vec2f(0.0);
  for (var axis = 0u; axis < 3u; axis++) {
    if (blend[axis] == 0.0) { continue; }
    let u = select(0u, 2u, axis == 0u);
    let v = select(1u, 2u, axis == 1u);
    let sign_v = select(-1.0, 1.0, axis == 1u);
    let uv = vec2f(pos[u], pos[v] * sign_v);
    let across = vec2f(dx[u], dx[v] * sign_v);
    let below = vec2f(dy[u], dy[v] * sign_v);
    let e = examples(uv);
    for (var k = 0u; k < count; k++) {
      let shifted = uv + select(vec2f(0.0), e.offsets[k], count == 3u);
      let weight = blend[axis] * select(1.0, e.weights[k], count == 3u);
      let at = start + span * fract(shifted);
      let detail = textureSampleGrad(tile_relief, tile_sampler, at, across, below);
      color += weight * textureSampleGrad(tile_colour, tile_sampler, at, across, below).rgb;
      surface += weight * detail.zw;
      lean[u] += weight * (detail.x * 2.0 - 1.0);
      lean[v] -= weight * (detail.y * 2.0 - 1.0) * sign_v;
    }
  }
  let amount = layer.type_.y * near;
  let gain = clamp(color * 4.25, vec3f(0.18), vec3f(2.4));
  (*s).albedo *= mix(vec3f(1.0), gain, amount);
  (*s).roughness = mix((*s).roughness, surface.y, 0.52 * amount);
  (*s).occlusion *= 1.0 + min(0.0, surface.x - 0.5) * amount * 0.39;
  let local = p.side_x * lean.x + p.side_y * lean.y + p.side_z * lean.z;
  let slope = local - n * dot(local, n);
  (*s).normal = normalize((*s).normal + slope * amount * layer.type_.w);
}
