// Where the water of each pixel was in the last picture, for whoever lays pictures over each other (frame_motion.wgsl has the same for solid things). Drawn
// after its light, by the same corners. Behind water_light.wgsl and the sheet or the ribbon, whose own `fs` is called `lit` then.
// After a change: node kit/plain/make-shader.mjs

// How much the last picture of the water is still worth, 0 to 1, where a pixel covers so many metres of it. Its points are where they are said to be, but
// the waves run through them, and the shortest that a pixel shows turn round soonest. A third of a radian is as much as may go by while pictures are laid
// over each other, or the waves would wash each other away; and a picture that counts nine tenths is there for ten.
fn still_true(along: f32) -> f32 {
  let turned = sqrt(9.81 * 6.2831853 / clamp(along * 4.0, 0.05, 20.0)) * water.past.w;
  return clamp((1.0 - turned / 0.35) / 0.9, 0.0, 1.0);
}
@fragment fn fs(s: SHAPE) -> @location(0) vec4f {
  let uv = s.at.xy * frame.size.zw;
  let here = max(dot(s.place, frame.ahead.xyz), 0.0001);
  let far = length(s.place);
  let down = max(-s.place.y / max(far, 0.0001), 0.012);
  // at the shore, where more of the ground is seen than of the water, and in a boat the ground keeps its own
  if ((metres_ahead(uv) / here - 1.0) * far * down < water.absorbs.w * 0.5 || stirred(s.place.xz).w < -1.0) { discard; }
  if (water.more.z < 0.5 || s.old.w <= 0.0) { return vec4f(0.0); }
  // the water leaves no depth of its own, so the depth is that of the ground behind it
  var deep = 0.0;
  if (textureLoad(depth_picture, vec2i(s.at.xy), 0) > 0.0) {
    let ground = then_at(s.place * (metres_ahead(uv) / here));
    deep = ground.z / max(ground.w, 0.0001);
  }
  let to = s.old.xy / s.old.w * vec2f(0.5, -0.5) + 0.5 - uv;
  return vec4f(clamp(to, vec2f(-2.0), vec2f(2.0)), deep, still_true(far * length(frame.up.xyz) * 2.0 * frame.size.w / down));
}
