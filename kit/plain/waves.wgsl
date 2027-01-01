// Water: its numbers, and the sum of waves that lifts it. It is the sum of kit/water.blood with the same numbers, so a boat lies where its water is
// seen. Places are relative to the camera. After a change: node kit/plain/make-shader.mjs

struct Running {
  // turns a metre along x and z, where in its turn it is under the camera, metres from rest to crest
  at: vec4f,
  // how far it pushes the water together along x and z, metres; radians a second; metres from crest to crest
  by: vec4f,
}
struct Water {
  // its level above the camera, metres from trough to crest, how many waves there are, seconds
  rest: vec4f,
  // the sheet that is drawn: radians of its first column and from one to the next, columns, rows
  sheet: vec4f,
  // four maps of the waves, each coarser: their middle (x, z), metres across, how many waves are in it
  maps: array<vec4f, 4>,
  // four pictures of the short waves: how many go on a metre, and where each begins under the camera
  skins: array<vec4f, 4>,
  // the share of all water that is white; how much the gusts change the short waves
  foam: vec4f,
  // how the wind blows (x, z), its speed, rain
  wind: vec4f,
  // what it takes of red, green and blue in a metre; metres until the shore's edge is water
  absorbs: vec4f,
  // what one sees where there is no ground; how much light comes through the crests
  deep: vec4f,
  // colour of foam; how much of the land is mirrored
  paint: vec4f,
  // how uneven all waves are that are shorter than 2 cm, 4 cm, 8 cm and so on: their mean square slope
  lost: array<vec4f, 4>,
  // for each row: metres from the camera, metres to the next, how many waves it can follow
  rows: array<vec4f, 384>,
  waves: array<Running, 294>,
}
@group(2) @binding(0) var<uniform> water: Water;

const TURN = 6.2831853;
// Sine and cosine of so many whole turns.
fn of_turn(t: f32) -> vec2f {
  let a = (t - round(t)) * TURN;
  return vec2f(sin(a), cos(a));
}
// Where water goes that rests at p: aside along x, up, aside along z. Only the first `many` waves, and none that is shorter than a few cells of so many
// metres, for it would only flicker.
fn lifted(p: vec2f, many: u32, cell: f32) -> vec3f {
  var out = vec3f(0.0);
  for (var i = 0u; i < many; i++) {
    let w = water.waves[i];
    let t = of_turn(dot(w.at.xy, p) + w.at.z);
    out += vec3f(-w.by.x * t.x, w.at.w * t.y, -w.by.y * t.x) * smoothstep(2.5, 5.0, w.by.w / cell);
  }
  return out;
}
