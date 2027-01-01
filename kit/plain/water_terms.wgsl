// The waves once more, for the maps that are made of them in each picture: what each of them gives to each map is worked out before, or every point
// would do it again. Places are relative to the camera. After a change: node kit/plain/make-shader.mjs

struct Term {
  // turns a metre along x and z, where in its turn it is under the camera, how much it pushes the water together
  at: vec4f,
  // how steep it is along x and z; the cosine and sine of its turn from one moment to the one before it
  lean: vec4f,
  // how much of it each map shows, and how much it counts for the breaking in the first three
  seen: vec4f,
  breaks: vec4f,
}
struct Terms {
  // for each map its middle (x, z), metres across, and how many waves are in it
  maps: array<vec4f, 4>,
  // for the first three maps: how much the water has to be pushed together to break, and by how much more it is all white
  breaks: array<vec4f, 3>,
  // what is left of foam from one moment to the next
  foam: vec4f,
  waves: array<Term, 294>,
}
@group(0) @binding(0) var<uniform> terms: Terms;

// Sine and cosine of so many whole turns.
fn of_turn(t: f32) -> vec2f {
  let a = (t - round(t)) * 6.2831853;
  return vec2f(sin(a), cos(a));
}
struct Spot {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
