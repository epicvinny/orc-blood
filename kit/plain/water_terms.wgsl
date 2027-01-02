// The waves once more, for the maps that are made of them in each picture: what each of them gives to each map is worked out before, or every point
// would do it again. Places are relative to the camera. After a change: node kit/plain/make-shader.mjs

struct Term {
  // turns a metre along x and z, where in its turn it is under the camera, how much it pushes the water together
  at: vec4f,
  // how steep it is along x and z; the cosine and sine of its turn from one moment to the one before it
  lean: vec4f,
  // how much of it each map shows, how much it counts for the breaking in the first three, then its height
  seen: vec4f,
  breaks: vec4f,
}
struct Terms {
  // for each map its middle (x, z), metres across, and how many waves are in it
  maps: array<vec4f, 4>,
  // for the first three maps: how much the water has to be pushed together to break, and by how much more it is all white
  breaks: array<vec4f, 3>,
  // what is left of foam from one moment to the next, and how white it gets; the middle and the half of the angle that the camera sees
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
// Only the part of the maps that the camera can see: a fan of eight triangles from a little behind it, or all of them when it looks down.
@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  var uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  if (terms.foam.w < 2.4) {
    let n = i % 3u;
    let middle = vec2f(cos(terms.foam.z), sin(terms.foam.z));
    // the smallest size of a map has cells of a thirty-second of it, and what lies beside the fan is empty
    uv = vec2f(0.5) - middle * 0.07;
    if (n > 0u) {
      let angle = terms.foam.z + terms.foam.w * (f32(i / 3u + n - 1u) / 4.0 - 1.0);
      uv += vec2f(cos(angle), sin(angle)) * 1.1;
    }
  }
  return Spot(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}
