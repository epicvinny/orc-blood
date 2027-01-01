// Keep the scene in the same linear units next time, even if exposure changes.
@group(0) @binding(0) var light: texture_2d<f32>;
@group(1) @binding(0) var depth: texture_depth_2d;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy);
  return vec4f(textureLoad(light, p, 0).rgb, textureLoad(depth, p, 0));
}
