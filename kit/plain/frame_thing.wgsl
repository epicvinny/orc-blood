@group(0) @binding(1) var<storage, read> last_things: array<vec4f>;

fn last_corner(i: u32, c: vec4f, mark: f32) -> vec4f {
  let x = last_things[4u * i];
  let y = last_things[4u * i + 1u];
  let z = last_things[4u * i + 2u];
  let look = last_things[4u * i + 3u].w;
  if (look < 0.0) { return vec4f(0.0); }
  let sway = last_sway_of(look);
  let foot = vec3f(x.w, y.w, z.w);
  let still = vec3f(dot(x, c), dot(y, c), dot(z, c));
  let wind = last_swayed(c.xyz, foot, still.y - foot.y, mark, sway);
  return before.matrix * vec4f(still + wind.xyz, 1.0);
}
