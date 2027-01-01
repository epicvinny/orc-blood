// Interpolate the old clip position, divide only at the pixel. Dividing at the corners
// instead would make a moving floor slide under the feet of a standing figure.
@group(0) @binding(2) var<uniform> before: Frame;

fn travel(pixel: vec2f, old: vec4f) -> vec4f {
  if (old.w < old.z || old.w <= 0.0) { return vec4f(0.0); }
  let uv = old.xy * vec2f(0.5, -0.5) / old.w + 0.5;
  let valid = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  return vec4f(clamp(uv - pixel * frame.size.zw, vec2f(-2.0), vec2f(2.0)), old.z / old.w, f32(valid));
}
