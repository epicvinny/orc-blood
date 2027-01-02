// Blend the slopes in one frame before projecting them into the tangent plane.
// As for laid_on, the image is upright on walls. The top sees x and z.
fn wrapped(p: Point, right: vec3f, down: vec3f) -> Coating {
  let scale = -1.0 / p.layer.y;
  let dx = right * scale;
  let dy = down * scale;
  let footprint = max(length(dx), length(dy));
  let visible = 1.0 - smoothstep(0.11, 0.38, footprint);
  if (visible <= 0.0 || textureDimensions(color_picture).x < 2u || textureDimensions(surface_picture).x < 2u) {
    return Coating(vec4f(0.0), vec4f(0.5, 0.5, 1.0, 1.0), vec3f(0.0), 1.0);
  }
  let n = normalize(p.normal);
  let sides = abs(vec3f(dot(n, p.side_x), dot(n, p.side_y), dot(n, p.side_z)));
  let fourth = sides * sides * sides * sides;
  let weights = max(fourth * sides * sides - 0.002, vec3f(0.0));
  let blend = weights / dot(weights, vec3f(1.0));
  let here = p.within * scale;
  // A low frequency warp bends neighbouring repeats together, including across mesh boundaries.
  let drift = vec3f(cloudy(here * 0.43), cloudy(here * 0.57 + 4.1), cloudy(here * 0.51 + 7.7));
  let at = here + 0.27 * (drift - 0.5);
  var color = vec3f(0.0);
  var slopes = vec3f(0.0);
  var finish = vec2f(0.0);
  for (var axis = 0u; axis < 3u; axis++) {
    let weight = blend[axis];
    if (weight <= 0.0) { continue; }
    let u = select(0u, 2u, axis == 0u);
    let v = select(1u, 2u, axis == 1u);
    let up = select(1.0, -1.0, axis == 1u);
    let uv = vec2f(at[u], -up * at[v]);
    let across = vec2f(dx[u], -up * dx[v]);
    let below = vec2f(dy[u], -up * dy[v]);
    let relief = textureSampleGrad(surface_picture, pictures, uv, across, below);
    color += weight * textureSampleGrad(color_picture, pictures, uv, across, below).rgb;
    slopes[u] += weight * (2.0 * relief.x - 1.0);
    slopes[v] += weight * (2.0 * relief.y - 1.0) * up;
    finish += weight * relief.zw;
  }
  let gain = vec3f(p.layer.zw, p.tint.w);
  let lean = p.side_x * slopes.x + p.side_y * slopes.y + p.side_z * slopes.z;
  let fine = 1.0 - smoothstep(0.018, 0.105, footprint);
  let tangent = (lean - n * dot(lean, n)) * fine;
  let open = mix(1.0, smoothstep(-0.36, 0.53, finish.x), visible);
  let rough = mix(1.0, finish.y * (1.0 - p.uv.x), visible);
  return Coating(vec4f(color * gain, visible), vec4f(0.5, 0.5, open, rough), tangent, finish.x);
}
