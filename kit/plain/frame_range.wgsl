// A range of reverse depths. On odd edges share the middle texel with the next cell.
// Thus every cell covers its whole footprint, even for a one-pixel-wide picture.
@group(0) @binding(0) var ranges: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}

fn span(at: vec2u) -> vec2f { return textureLoad(ranges, at, 0).xy; }

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec2f {
  let size = textureDimensions(ranges);
  let first = vec2u(at.xy) * 2u;
  let count = min(size, vec2u(2u) + (size & vec2u(1u)));
  var limits = vec2f(1.0, 0.0);
  for (var y = 0u; y < count.y; y++) {
    for (var x = 0u; x < count.x; x++) {
      let pair = span(first + vec2u(x, y));
      limits = vec2f(min(limits.x, pair.x), max(limits.y, pair.y));
    }
  }
  return limits;
}
