// A thin rim runs out for thirty milliseconds. As the hole closes,
// the water at its centre rises in one jet, with a bead at the tip.
// Return half width, height, sideways travel at the tip and cover.
fn rain_tip(age: f32, seed: vec3f, pixel: f32) -> vec4f {
  let wall = age < 0.030;
  let t = saturate(select((age - 0.030) / 0.060, age / 0.030, wall));
  let peak = select(0.010 + 0.012 * seed.x, 0.003 + 0.005 * seed.x, wall);
  let height = peak * 4.0 * t * (1.0 - t);
  let width = select(0.0016 + 0.0009 * seed.y, 0.004 + 0.007 * t, wall);
  let drawn = max(vec2f(width, height), vec2f(0.8, 1.5) * max(pixel, 0.00001));
  let lean = (seed.y - 0.5) * height * 0.86;
  let cover = (0.35 + 0.53 * seed.z) * (width / drawn.x) * (height / drawn.y);
  return vec4f(drawn, lean, cover);
}

fn rain_glint(uv: vec2f, age: f32) -> f32 {
  let x = abs(uv.x);
  if (age < 0.030) {
    let rim = abs(uv.y - (0.92 * x * x - 0.25));
    let edge = 1.0 - smoothstep(0.03, 0.41, rim);
    let wall = smoothstep(0.36, 0.76, x) * (1.0 - smoothstep(0.15, 0.78, uv.y));
    return max(0.72 * edge, wall) * (1.0 - smoothstep(0.72, 1.0, x));
  }
  let stem = (1.0 - smoothstep(0.03, 0.61, x)) * (1.0 - smoothstep(-0.12, 0.30, uv.y));
  let bead = length(vec2f(uv.x, 3.3 * (uv.y - 0.64)));
  return max(0.69 * stem, 1.0 - smoothstep(0.10, 0.88, bead));
}
