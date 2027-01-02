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
  // four pictures of the short waves: pictures and cells per metre, and where each begins under the camera
  skins: array<vec4f, 4>,
  // the share of all water that is white; how much the gusts change the short waves; how much higher the water stands than when its ground was told;
  // how soon the waves get lower where it is shallow
  foam: vec4f,
  // the ground: where the camera stands in its picture, 0 to 1 along both edges, and how much of it a metre is
  bed: vec4f,
  // two maps of what has stirred the water: the middle of each from the camera (x, z), one over the metres across, 0 for none
  stirs: array<vec4f, 2>,
  // the waves at the shore: metres high, metres up the beach, turns a second, and how many there have been
  surf: vec4f,
  // how the wind blows (x, z), how often to look for shadow and for reflected land
  wind: vec4f,
  // what it takes of red, green and blue in a metre; metres until the shore's edge is water
  absorbs: vec4f,
  // what one sees where there is no ground; how much light comes through the crests
  deep: vec4f,
  // colour of foam; how much of the sky and the land is mirrored
  paint: vec4f,
  // how bright the net of light on the ground is; how hard it rains; 1 if there was a picture before this one; how much the land hides of the mirrored sky
  more: vec4f,
  // how far the camera has come since then, and the seconds
  past: vec4f,
  // tint of submerged ground, then metres wetted above the highest run
  stones: vec4f,
  // shade at the bank, foam at the beach, foam in the river and its small ripples
  banks: vec4f,
  // tint of the river's bed and the local surface above a diving eye
  gravel: vec4f,
  // how uneven all waves are that are shorter than 2 cm, 4 cm, 8 cm and so on: their mean square slope
  lost: array<vec4f, 4>,
  // for each row: metres from the camera, metres to the next, how many waves it can follow
  rows: array<vec4f, 384>,
  // centres on the drifting water and interpolation between two fixed steps
  caps: array<vec4f, 3>,
  waves: array<Running, 294>,
}
@group(2) @binding(0) var<uniform> water: Water;

const TURN = 6.2831853;
// Sine and cosine of so many whole turns.
fn of_turn(t: f32) -> vec2f {
  let a = (t - round(t)) * TURN;
  return vec2f(sin(a), cos(a));
}
// Where water goes that rests at p, aside along x, up, aside along z, and how fast, metres a second. Only the first `many` waves, and none that is
// shorter than a few cells of so many metres, for it would only flicker.
struct Lift {
  by: vec3f,
  goes: vec3f,
}
fn lifted(p: vec2f, many: u32, cell: f32) -> Lift {
  var out = Lift(vec3f(0.0), vec3f(0.0));
  for (var i = 0u; i < many; i++) {
    let w = water.waves[i];
    let t = of_turn(dot(w.at.xy, p) + w.at.z);
    let much = smoothstep(2.5, 5.0, w.by.w / cell);
    out.by += vec3f(-w.by.x * t.x, w.at.w * t.y, -w.by.y * t.x) * much;
    out.goes += vec3f(w.by.x * t.y, w.at.w * t.x, w.by.y * t.y) * (w.by.z * much);
  }
  return out;
}
// Keep the film left on the beach in step with the last breaker.
fn surf_turn(shore: f32, at: vec2f) -> f32 {
  return breaker_turn(shore,at,water.surf.w);
}

fn breaker_turn(shore: f32, at: vec2f, beat: f32) -> f32 {
  let faster = min(0.4, water.surf.x / (water.surf.x + 0.55));
  let travel = shore - faster * min(3.0, shore);
  return beat + travel * water.surf.z + 0.25 * sin(0.11 * at.x + 0.07 * at.y) + 0.2 * sin(0.13 * at.y - 0.06 * at.x + 1.7);
}

// How much higher the water stands for the waves that come in to the shore, so many seconds away from it, and how white they are. The same as `Surf.at` in
// kit/water.blood; `at`: a place in the world.
fn surf_at(shore: f32, at: vec2f) -> vec2f {
  return breaker_at(shore,at,water.surf.w);
}

fn breaker_at(shore: f32, at: vec2f, beat: f32) -> vec2f {
  if (water.surf.x <= 0.0 || shore >= 9.0) { return vec2f(0.0); }
  let turn = breaker_turn(shore,at,beat);
  let f = fract(turn);
  let wave = floor(turn) + smoothstep(0.55, 0.90, f);
  let many = 0.72 + 0.28 * of_turn(wave * 0.3876953125 + 0.011 * at.x - 0.017 * at.y).x;
  // Match Surf.at, including the change of pieces in the trough.
  let rough = smoothstep(0.20, 0.42, water.surf.x);
  let piece = 0.5 + 0.5 * sin(TURN * (wave * 0.345703125) + 0.37 * at.x + 0.19 * at.y + 1.4 * sin(0.21 * at.y - 0.08 * at.x));
  let part = 1.0 - 0.43 * smoothstep(1.6, 3.4, shore) * (1.0 - piece);
  let behind = f / 0.20; let before = (1.0 - f) / 0.085;
  let crest = exp(-behind * behind) + exp(-before * before);
  let climb = sin(PI * sqrt(f));
  let high = many * (water.surf.x * smoothstep(9.0, 3.0, shore) * smoothstep(0.0, 1.2, shore) * part * crest + water.surf.y * smoothstep(2.0, 0.2, shore) * climb * climb);
  let breaks = smoothstep(5.8, 2.5, shore) * smoothstep(-0.2, 0.55, shore);
  let tumble = max(exp(-before * before * 3.8), exp(-f * (4.4 + 2.2 * piece)));
  let white = breaks * smoothstep(0.23, 0.79, piece) * many * tumble * smoothstep(0.055, 0.25, water.rest.y) * (1.65 * water.banks.y);
  return vec2f(high, white);
}
