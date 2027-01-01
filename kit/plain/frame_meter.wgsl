// Read a fixed grid in log light. A few lamps or a bright strip of sky
// should not close the eye when the player walks into a room.
struct Meter { shift: vec4f, screen: vec4f, lens: vec4f }
@group(1) @binding(0) var<uniform> settings: Meter;
@group(1) @binding(1) var scene: texture_2d<f32>;
@group(1) @binding(2) var prior: texture_2d<f32>;
@group(1) @binding(3) var soft_: sampler;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs() -> @location(0) f32 {
  var sum = 0.0;
  for (var y = 0; y < 8; y++) {
    for (var x = 0; x < 12; x++) {
      let uv = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(12.0, 8.0);
      let color = textureSampleLevel(scene, soft_, uv * vec2f(0.88, 0.76) + vec2f(0.06, 0.16), 0.0).rgb;
      sum += log2(clamp(dot(color, vec3f(0.2126, 0.7152, 0.0722)) * frame.tone.x, 0.002, 0.6));
    }
  }
  // Allow for the toe of the print curve and the falloff towards the corners.
  let wanted = clamp(log2(0.10) - sum / 96.0, 0.0, 2.5);
  if (settings.screen.z == 0.0) { return wanted; }
  let old = textureLoad(prior, vec2i(0), 0).r;
  return old + clamp(wanted - old, -2.0 * settings.lens.y, 0.9 * settings.lens.y);
}
