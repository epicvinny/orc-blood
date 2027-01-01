// One lookup for the sky, also in a mirror. The alpha left by the
// cloud layer dims both the disc and the stars.
@group(SKY_GROUP) @binding(0) var sky_view: texture_2d<f32>;
@group(SKY_GROUP) @binding(1) var sky_soft: sampler;
fn atmosphere(way: vec3f, fine: bool) -> vec3f {
  let q = vec2f(way.x + way.z, way.x - way.z) / max(dot(abs(way), vec3f(1.0)), 0.0001);
  let cloud = textureSampleLevel(sky_view, sky_soft, q * 0.5 + 0.5, 0.0);
  let up = smoothstep(-0.015, 0.02, way.y);
  var sky = mix(frame.horizon.rgb, cloud.rgb, up);
  if (up <= 0.0) { return sky; }
  let r = length(way - frame.sun.xyz);
  let moon = smoothstep(0.0, 0.07, frame.sun_color.b - frame.sun_color.r);
  let radius = mix(0.005, 0.011, moon);
  let edge = max(length(frame.up.xyz) * frame.size.w, 0.0003);
  let disc = 1.0 - smoothstep(radius - edge, radius + edge, r);
  let light = mix(22.0, 5.0, moon) * disc + 0.18 * exp(-r * 19.0);
  let clear = cloud.a * up;
  sky += frame.sun_color.rgb * (light * clear);
  if (fine && frame.more.x > 0.0) {
    // About five hundred stars per cube face on a clear night. The
    // atmosphere hides the faintest layer. Fade the same points at dusk.
    let stars = stars_on(way, 170.0, 0.016, 0.37, 1) + stars_on(way, 48.0, 0.019, 1.9, 2);
    sky += stars * (frame.more.x * clear * (1.0 - disc) * smoothstep(0.0, 0.18, way.y));
  }
  return sky;
}
