// Lift the river mesh to the highest wet mark. Intersect the ray with
// the actual ground so a bridge never gets the colour of the bed below.
@group(2) @binding(1) var depth_picture: texture_depth_2d;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(8) var repeated: sampler;

struct Bank {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  @location(1) slope: vec2f,
  @location(2) river: f32,
}
// Spray reaches above the line left by still water. Keep the lift
// and the height measured at the rock in the same units.
fn wet_mark() -> f32 { return water.stones.w * 1.45; }
@vertex fn vs(@location(0) at: vec4f, @location(3) lies: vec4f) -> Bank {
  let place = at.xyz - sun.eye.xyz + vec3f(0.0, wet_mark(), 0.0);
  return Bank(frame.matrix * vec4f(place, 1.0), place, lies.xy, 1.0 - lies.z);
}
@fragment fn fs(b: Bank) -> @location(0) vec4f {
  let here = dot(b.place, frame.ahead.xyz);
  let there = frame.matrix[3].z / max(textureLoad(depth_picture, vec2i(b.at.xy), 0), 0.0000001);
  let ground = b.place * (there / here);
  // Measure up from a sloping surface, including where the stream falls.
  let delta = ground - b.place;
  let under = dot(delta.xz, b.slope) - delta.y;
  let reach = wet_mark();
  if (under <= 0.0 || under >= reach + water.absorbs.w) { discard; }
  let grain = textureSampleLevel(lace, repeated, (ground.xz + sun.eye.xz) / 5.0, 0.0).b;
  let wet = smoothstep(0.0, 0.46, under / max(reach, 0.001) - grain * 0.20);
  let edge = 1.0 - smoothstep(reach, reach + water.absorbs.w, under);
  return vec4f(0.0, 0.0, 0.0, 0.78 * b.river * wet * edge);
}
