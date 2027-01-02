// One record per emitter. A seed, the number within a stream and its
// generation pick a path. Seeking needs neither a previous draw nor a clock.
struct Source {
  origin: vec4f,  // relative to the eye, kind
  room: vec4f,    // whole box, life
  speed: vec4f,   // initial velocity, spread
  motion: vec4f,  // downward acceleration, wind, curl, seconds of trail
  look: vec4f,    // linear light, fade
  shape: vec4f,   // width, growth, age or -1, flags
  seed: vec4f,    // low and high words and count
}
@group(2) @binding(0) var solid: texture_depth_2d;
@group(3) @binding(0) var<storage, read> sources: array<Source>;
@group(3) @binding(1) var background: texture_2d<f32>;
@group(3) @binding(2) var air_sampler: sampler;
const POLLEN = 0u;
const RAIN = 1u;
const RAIN_HIT = 9u;
const SNOW = 2u;
const LEAF = 3u;
const DUST_MOTE = 4u;
const SMOKE_MOTE = 5u;
const SPARK_MOTE = 6u;
const FLAME = 7u;
const HEAT = 8u;

struct Mote {
  @builtin(position) clip: vec4f,
  @location(0) corner: vec2f,
  @location(1) @interpolate(flat) light: vec4f,
  @location(2) @interpolate(flat) look: vec4f, // kind, life fraction, random phase, width
  @location(3) @interpolate(flat) centre: vec3f,
}
fn spun(n: u32) -> u32 {
  var x = (n ^ (n >> 16u)) * 0x7feb352du;
  x = (x ^ (x >> 15u)) * 0x846ca68bu;
  return x ^ (x >> 16u);
}
fn random3(seed: u32) -> vec3f {
  return vec3f(vec3u(spun(seed), spun(seed + 1u), spun(seed + 2u)) >> vec3u(8u)) / 16777216.0;
}
// A curl of three travelling waves. Each component is independent
// of its own axis, so the field has zero divergence.
fn turbulence(q: vec3f) -> vec3f {
  return sin(q.yzx * 1.8 + q.zxy) + 0.37 * cos(q.zxy * 3.4 - q.yzx * 2.2);
}

fn contact(p: vec3f) -> f32 {
  let clip = frame.matrix * vec4f(p, 1.0);
  if (clip.w < frame.matrix[3].z || any(abs(clip.xy) >= vec2f(clip.w))) { return 1e6; }
  let uv = clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5;
  let z = textureLoad(solid, vec2i(uv * frame.size.xy), 0);
  return frame.matrix[3].z / max(z, 1e-7) - clip.w;
}
@vertex fn vs(@builtin(vertex_index) index: u32, @builtin(instance_index) i: u32) -> Mote {
  let e = sources[index / 6u];
  let k = u32(e.origin.w);
  let flags = u32(e.shape.w);
  let seed = spun(i ^ (u32(e.seed.x) | (u32(e.seed.y) << 16u)));
  let repeating = e.shape.z < 0.0;
  let clock = frame.more.w;
  let span = e.room.w;
  let start = (f32(i) + f32(seed >> 8u) / 16777216.0) / e.seed.z;
  let cycle = clock / span + start;
  let age = select(e.shape.z / span, fract(cycle), repeating);
  let t = age * span;
  let id = seed ^ select(0u, spun(bitcast<u32>(i32(floor(cycle)))), repeating);
  let a = random3(id);
  let b = random3(id + 3u);
  let phase = 6.2831853 * b.y;
  var offset = (a - 0.5) * e.room.xyz;
  let wind = vec3f(frame.wind.x, 0.0, frame.wind.y) * frame.wind.z * e.motion.y;
  var velocity = e.speed.xyz + e.speed.w * (2.0 * b - 1.0) + wind;
  offset += velocity * t;
  offset.y -= 0.5 * e.motion.x * t * t;
  velocity.y -= e.motion.x * t;
  let wrapped = (flags & 2u) != 0u;
  if (e.motion.z > 0.0) {
    // The box of falling weather travels with the eye. Its paths and
    // their curl stay in the world even as the eye moves.
    let source = select(e.origin.xyz + frame.eye.xyz, vec3f(0.0), wrapped);
    let field = (offset + source - wind * clock) * 0.59 + vec3f(clock * 0.45, -t, phase);
    offset += turbulence(field) * e.motion.z * smoothstep(0.0, 0.25, age);
  }
  var fade = e.look.a;
  if (wrapped) {
    let q = fract((offset - e.origin.xyz - frame.eye.xyz) / e.room.xyz + 0.5) - 0.5;
    offset = q * e.room.xyz;
    let edge = max(abs(q.x), max(abs(q.y), abs(q.z)));
    fade *= 1.0 - smoothstep(0.38, 0.5, edge);
  }
  var p = e.origin.xyz + offset;
  var width = e.shape.x * mix(1.0, e.shape.y, age) * (0.78 + 0.44 * a.z);
  var long = width;
  var end = velocity * e.motion.w;
  var turn = 0.0;
  if (k == FLAME || k == HEAT) {
    // A rooted flame bends with the wind. Its contour moves without a
    // change in light when the stream would have started a new cycle.
    let root = random3(seed);
    p = e.origin.xyz + (root - 0.5) * e.room.xyz;
    width = e.shape.x;
    long = width * e.shape.y;
    if (k == FLAME && e.seed.z > 1.0) {
      // One tall centre surrounded by shorter tongues. Keep the roots
      // fixed across generations, also when the detail changes.
      if (i == 0u) { p = e.origin.xyz; }
      else {
        // Space the roots around the coals. A random clump of roots
        // would merge into a single bright streak from some angles.
        let angle = 2.399963 * f32(i) + 6.2831853 * random3(spun(u32(e.seed.x))).y;
        let ring = (0.30 + 0.18 * root.x) * vec2f(cos(angle), sin(angle));
        p = e.origin.xyz + vec3f(ring.x, root.y - 0.5, ring.y) * e.room.xyz;
        long *= 0.56 + 0.40 * root.y;
      }
    }
    p.y += long * 0.5;
    end = vec3f(0.0);
  } else {
    if (repeating) { fade *= smoothstep(0.0, 0.12, age); }
    fade *= 1.0 - smoothstep(0.64, 1.0, age);
    if (k == LEAF || k == SNOW) { turn = phase + t * 3.0; }
    if (k == LEAF) { long *= 1.6; width *= 0.26 + 0.74 * abs(cos(turn * 1.3)); }
  }
  let reach = dot(frame.ahead.xyz, p);
  var out: Mote;
  out.clip = vec4f(2.0, 2.0, 2.0, 1.0);
  if (reach < frame.matrix[3].z || fade <= 0.0001) { return out; }
  let right = normalize(frame.right.xyz);
  let up = normalize(frame.up.xyz);
  var hit = false;
  var since = age;
  var lean = 0.0;
  if ((flags & 1u) != 0u) {
    // A short swept segment. Stop at the first visible crossing, not
    // behind the surface. A raindrop spreads out at the contact.
    let span_back = min(t, select(0.034, 0.090, k == RAIN));
    let back = velocity * span_back;
    let now = contact(p);
    if (now <= 0.0) {
      let was = contact(p - back);
      if (was <= 0.0 || was > 1e5) { return out; }
      let along = -now / max(was - now, 0.00001);
      p -= back * along + frame.ahead.xyz * 0.015;
      if (k == RAIN) {
        hit = true;
        since = along * span_back;
        let tip = rain_tip(since, b, 4.0 * reach * length(frame.up.xyz) * frame.size.w);
        width = 2.0 * tip.x;
        long = tip.y;
        lean = tip.z;
        p.y += 0.5 * long;
        fade *= tip.w * (1.0 - smoothstep(4.0, 9.0, reach));
      } else { fade *= 1.0 - along; }
      end = vec3f(0.0);
    }
  }
  if (k == RAIN && !hit) {
    // The veil is half resolution. Spread a thin drop over one sample.
    // Keeping exactly the light that it covers hides all rain: a drop
    // gathers the bright sky, so a wide streak keeps more than its share.
    // Near the eye it is out of focus.
    let pixel = 4.0 * reach * length(frame.up.xyz) * frame.size.w;
    let blur = 0.012 * (1.0 - smoothstep(0.3, 2.8, reach));
    let drawn = max(width + blur, pixel * 1.35);
    fade *= 3.0 * pow(width / max(0.00001, drawn), 0.3) * smoothstep(0.4, 1.9, reach);
    width = drawn;
  }
  let corners = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1), vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  // Let the top move sideways without widening the foot or its depth fade.
  let q = corners[index % 6u] * vec2f(select(1.0, 2.9, k == FLAME), 1.0);
  var side = vec2f(cos(turn), sin(turn));
  let streak = vec2f(dot(end, right), dot(end, up));
  if (dot(streak, streak) > 1e-8) {
    side = normalize(vec2f(streak.y, -streak.x));
    long += length(streak);
    p -= end * 0.5;
  }
  let dr = (side * q.x * width + vec2f(-side.y, side.x) * q.y * long) * 0.5;
  out.clip = frame.matrix * vec4f(p + right * (dr.x + 0.5 * (q.y + 1.0) * lean) + up * dr.y, 1.0);
  out.corner = q;
  out.centre = p;
  out.light = vec4f(e.look.rgb, fade);
  out.look = vec4f(select(e.origin.w, f32(RAIN_HIT), hit), since, select(phase, 6.2831853 * start, k == FLAME || k == HEAT), width);
  return out;
}

fn free_air(m: Mote, uv: vec2f) -> f32 {
  let depth = textureLoad(solid, vec2i(uv * frame.size.xy), 0);
  let distance_to_wall = frame.matrix[3].z / max(depth, 1e-7) - dot(m.centre, frame.ahead.xyz);
  return saturate(distance_to_wall / max(0.012, m.look.w * 0.24)) * m.light.a;
}
fn flicker(q: vec2f, t: f32) -> f32 {
  return sin(q.y * 7.0 - t + sin(q.x * 3.1 + 1.5 * t)) + 0.48 * sin(q.y * 13.0 - t * 1.72 + q.x * 5.4);
}
