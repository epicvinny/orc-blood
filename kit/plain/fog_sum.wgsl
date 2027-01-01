// Accumulate front to back up to the far face of this cell.
@group(1) @binding(0) var lit: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let height = i32(fog.grid.y);
  var at = vec2i(i32(pos.x), i32(pos.y) % height);
  var sum = vec4f(0.0);
  for (; at.y <= i32(pos.y); at.y += height) {
    sum += (1.0 - sum.a) * textureLoad(lit, at, 0);
  }
  return sum;
}
