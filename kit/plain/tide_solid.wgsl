// Only geometry that reaches the surface counts. In particular a deck
// well above the river leaves the stream open between the piers.
@group(0) @binding(1) var channel: texture_2d<f32>;
struct Solid {
  @builtin(position) at: vec4f,
  @location(0) height: f32,
}
@vertex fn vs(@location(0) corner: vec3f, @location(5) x: vec4f,
              @location(6) y: vec4f, @location(7) z: vec4f) -> Solid {
  let p = vec4f(corner,1.0);
  return Solid(overhead(vec2f(dot(p,x),dot(p,z))), dot(p,y)-grid.sea);
}
struct Bed { @builtin(frag_depth) depth: f32, @location(0) height: f32 }
@fragment fn fs(s: Solid, @builtin(front_facing) top: bool) -> Bed {
  let p = vec2i(s.at.xy);
  if (!new_ground(p)) { discard; }
  let level = textureLoad(channel,p,0).x;
  let rise = s.height - level;
  if (rise > 0.4 || rise < -3.0) { discard; }
  // When the uppermost remaining face is the inside of a closed
  // solid, the cut passed through it. A pier with its top above
  // water must still obstruct flow. Keep the real height for sorting.
  return Bed(0.5 + rise*0.125, select(level+0.4,s.height,top));
}
