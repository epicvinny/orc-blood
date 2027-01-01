// A planted far crown uses the same tile for the colour and depth passes.
// The blue channel measures signed distance towards the eye, in tree heights.
fn crown_corner(corner: vec3f, uv: vec2f, key: f32) -> vec3f {
  if (key < 16777216.0 || textureDimensions(surface_picture).x < 2u) { return corner; }
  let height = (textureSampleLevel(surface_picture, pictures, uv, 0.0).b * 255.0 - 128.0) / 192.0;
  return corner + vec3f(0.0, 0.0, height);
}

fn crown_uv(uv: vec2f, key: f32) -> vec2f {
  if (key < 16777216.0) { return uv; }
  let cell = (u32(key) >> 2u) & 63u;
  return uv + vec2f(f32(cell & 7u), f32(cell >> 3u)) / 16.0;
}
