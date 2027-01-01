// Where the water of each pixel was in the last picture, for whoever lays pictures over each other (frame_motion.wgsl has the same for solid things). Drawn
// after its light, by the same corners. Behind water_light.wgsl and the sheet or the ribbon, whose own `fs` is called `lit` then.
// After a change: node kit/plain/make-shader.mjs

// The sheet follows the water, but the short waves run through it. Even at a grazing angle the pixel is narrow
// across the view. A wave four such pixels long turns this far between pictures. Its reflection turns twice as far.
fn still_true(across: f32) -> f32 {
  let turned = sqrt(9.81 * 6.2831853 / clamp(across * 4.0, 0.05, 20.0)) * water.past.w;
  let change = 2.0 * turned / 0.16;
  let square = change * change;
  return 1.0 / (1.0 + square * square);
}
@fragment fn fs(s: SHAPE) -> @location(0) vec4f {
  let uv = s.at.xy * frame.size.zw;
  let z = textureLoad(depth_picture, vec2i(s.at.xy), 0);
  let there = frame.matrix[3].z / max(z, 0.0000001);
  let here = max(dot(s.place, frame.ahead.xyz), 0.0001);
  let far = length(s.place);
  let down = max(crossing(s, -s.place / max(far, 0.0001)), 0.15);
  // at the shore, where more of the ground is seen than of the water, and in a boat the ground keeps its own
  if (coverage(s) < 0.5 || (there / here - 1.0) * far * down < water.absorbs.w * 0.5 || stirred(s.place.xz).w < -1.0) { discard; }
  if (water.more.z < 0.5 || s.old.w <= 0.0) { return vec4f(0.0); }
  // Below one part in 256 the contribution of the previous wave is
  // negligible. Use the frame's fresh, sharpened path. A tiny non-zero
  // weight would still pay for the reprojection and bypass sharpening.
  let trust = still_true(far * length(frame.up.xyz) * 2.0 * frame.size.w);
  if (trust < 0.00390625) { return vec4f(0.0); }
  // the water leaves no depth of its own, so the depth is that of the ground behind it
  var deep = 0.0;
  if (z > 0.0) {
    let ground = then_at(s.place * (there / here));
    deep = ground.z / max(ground.w, 0.0001);
  }
  let to = s.old.xy / s.old.w * vec2f(0.5, -0.5) + 0.5 - uv;
  return vec4f(clamp(to, vec2f(-2.0), vec2f(2.0)), deep, trust);
}
