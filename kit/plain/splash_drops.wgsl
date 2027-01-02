// Each source gives one instance. At any time the particle index and
// birth number alone determine a drop's path and its point of return.
@group(2) @binding(0) var solids: texture_depth_2d;
struct Drop {
  @builtin(position) pixel: vec4f,
  @location(0) place: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) look: vec3f,
  @location(3) @interpolate(flat) phase: vec2f,
}

fn toss(n: f32) -> vec3f {
  var p = fract(vec3f(n) * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xxy + p.yzz) * p.zyx);
}

// Half width, half length and mean cover. A longer exposure spreads
// the same light over the path. A larger pixel does the same across it.
fn drop_trace(radius: f32, pixel: f32, speed: f32) -> vec3f {
  let width = max(radius, 0.85 * pixel);
  let reach = radius + speed / 120.0;
  let half_length = max(width, reach);
  return vec3f(width, half_length, (radius / width) * (radius / half_length));
}

// The light scattered towards the eye comes from the open sky. A warm
// sunset may dim the veil, but the colour of the bank never enters it.
fn mist_light(sky: vec3f, above: vec3f) -> vec3f {
  let luma = vec3f(0.2126, 0.7152, 0.0722);
  let tint = above / max(0.001, dot(above, luma));
  let cool = clamp(tint, vec3f(0.74, 0.94, 1.02), vec3f(0.94, 1.0, 1.30));
  // The bank can be in shade while the veil still sees the sky.
  // Keep both terms in scene light so the same veil fades at night.
  let through = 2.6 * dot(sky, luma) + 1.6 * dot(above, luma);
  return mix(vec3f(1.0), cool, 0.62) * through;
}

// Neighbouring strips share each edge. Their tops curl outwards, so the
// hole in the middle stays open even when seen from above.
fn rim(index: u32, uv: vec2f, root: vec4f, velocity: vec4f, source: vec4f, radius: f32, high: f32, wave: bool) -> Drop {
  let steady = source.y < 0.0;
  let u = (f32(index - 44u) + 0.5 * (uv.x + 1.0)) * (2.0 * PI / 16.0);
  let v = uv.y * 0.5 + 0.5;
  let duration = select(0.12 + 0.42 * sqrt(high), 2.0 * sqrt(2.0 * high / 9.81), wave);
  let t = saturate(root.w / duration);
  let growth = select(4.0 * t * (1.0 - t), 1.0, steady);
  let forward = select(vec2f(1.0, 0.0), velocity.xz / max(0.001, length(velocity.xz)), length(velocity.xz) > 0.001);
  let ray = vec2f(cos(u), sin(u));
  let front = dot(ray, forward);
  let turn = toss(source.x).x * 6.28 + root.w * 5.0;
  let curl = 0.35 * sin(5.0 * u + turn) + 0.22 * sin(7.0 * u - turn);
  let lip = 0.77 + 0.31 * front + curl;
  let spread = select(t * (0.043 + 0.11 * velocity.w), 0.0, steady);
  let width = radius + spread + v * (0.014 + high * 0.49) * growth * (0.56 + 0.47 * lip);
  let side = ray * width + velocity.xz * select(root.w * 0.58, 0.0, steady);
  var place = root.xyz + vec3f(side.x, -0.014 + v * high * lip * growth, side.y);
  var fade = source.w * select(smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.62, 1.0, t)), 1.0, steady);
  if (wave) {
    // A wave breaks against one face. Spread a sheet across the face
    // and carry the loose lip downwind while its foot stays at the blow.
    let across = u / PI - 1.0;
    let axis = vec2f(-forward.y, forward.x);
    let reach = radius + v * (0.16 + 0.53 * high) * growth;
    let tip = (0.85 + 0.26 * curl) * (1.0 - across * across);
    let offset = axis * (across * reach) + v * (velocity.xz * (root.w * 0.78) + forward * (curl * reach * 0.35));
    place = root.xyz + vec3f(offset.x, -0.04 + v * high * tip * growth, offset.y);
    fade *= 1.0 - smoothstep(0.22, 0.68, t);
  }
  let clip = select(vec4f(0.0, 0.0, -1.0, 1.0), frame.matrix * vec4f(place, 1.0), fade > 0.001);
  return Drop(clip, place, vec2f(u, v), vec3f(fade, 3.0, turn), vec2f(root.w, select(0.0, 1.0, wave)));
}

@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) root: vec4f, @location(1) velocity: vec4f,
              @location(2) source: vec4f, @location(3) drift: vec4f, @location(4) shape: vec2f) -> Drop {
  let index = i / 6u;
  let j = i % 6u;
  let uv = vec2f(select(-1.0, 1.0, j == 1u || j == 2u || j == 4u), select(-1.0, 1.0, j == 2u || j == 4u || j == 5u));
  let wave = source.y > 0.0 && shape.y > 0.5;
  if (index >= 44u && shape.x > 0.0) { return rim(index, uv, root, velocity, source, drift.z, shape.x, wave); }
  let seed = f32(index) + source.x;
  let random = toss(seed);
  let mist = drift.w > 0.0 && index % 30u == 0u;
  let period = select(0.94, 2.0 + 2.0 * random.x, mist);
  let cycle = root.w / period + random.y;
  let steady = source.y < 0.0;
  var clock = select(root.w - 0.065 * random.y, fract(cycle) * period, steady);
  var a = toss(seed + 70.0 + select(0.0, floor(cycle), steady));
  let burst = steady && shape.y > 0.5 && !mist;
  let ribbon = burst && index % 10u < 2u;
  var start = drift.z * random.z;
  if (burst) {
    // A blow ejects one torn piece and its satellites together. Change
    // direction on the next blow, never in the middle of an arc.
    let group = source.x + f32(index / 10u) * 17.0;
    let beat = toss(group);
    let interval = 0.94 + 0.34 * beat.x;
    let n = (root.w - 0.038 * random.y) / interval + beat.y;
    clock = fract(n) * interval;
    let blow = toss(group + 137.0 * floor(n) + 31.0);
    // The fan opens in flight. All its threads leave the same lip.
    a = vec3f(blow.x + 0.085 * (random.x - 0.5), 0.66 + 0.34 * random.z, 0.43 + 0.39 * blow.y + 0.18 * random.x);
    start = drift.z * (0.78 * blow.z + 0.04 * random.z);
  }
  let theta = 2.0 * PI * a.x;
  let out = vec3f(cos(theta), 0.0, sin(theta));
  let speed = velocity.xyz + out * (velocity.w * sqrt(a.y)) + vec3f(0.0, source.z * (0.26 + 0.74 * a.z), 0.0);
  let life = max(0.01, 2.0 * speed.y / 9.81);
  // A crest will have left the point of impact when its drops return.
  let ring = !steady && !wave && clock > life;
  let t = min(clock, life);
  var fade = source.w;
  var centre = root.xyz + out * start + t * (speed - vec3f(0.0, 4.905 * t, 0.0));
  var radius = 0.001 + 0.004 * random.x * random.x;
  var x = normalize(frame.right.xyz);
  var y = normalize(frame.up.xyz);
  var kind = 0.0;
  var tail = vec3f(0.0);
  if (mist) {
    kind = 1.0;
    let age = clock / period;
    let rise = (0.84 + 0.80 * a.y) * age * (2.0 - age);
    centre = root.xyz + out * (drift.z * random.z) + vec3f(drift.x * clock, rise, drift.y * clock);
    radius = 1.35 + (1.26 + 0.45 * random.z) * sqrt(age);
    // Shear the upper fringe downwind. The body travels at the speed
    // of the air, even when its projected direction changes.
    y = y * (0.28 + 0.08 * random.x) + vec3f(drift.x, 0.0, drift.y) * (0.18 * age);
    fade *= drift.w * smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.53, 1.0, age));
    fade *= smoothstep(1.0, 7.0, length(centre));
  } else if (ring) {
    kind = 2.0;
    centre.y = root.y + 0.008;
    radius = 0.008 + (clock - life) * 0.39;
    x = vec3f(1.0, 0.0, 0.0);
    y = vec3f(0.0, 0.0, 1.0);
    fade *= 0.52 * (1.0 - smoothstep(0.0, 0.18, clock - life));
  } else {
    fade *= smoothstep(0.0, 0.016, clock) * (1.0 - smoothstep(life - 0.018, life, clock));
    let pixel = max(0.0, dot(centre, frame.ahead.xyz)) * length(frame.up.xyz) * frame.size.w;
    let velocity_now = speed - vec3f(0.0, 9.81 * t, 0.0);
    let depth = max(0.1, dot(centre, frame.ahead.xyz));
    let ray = select(frame.ahead.xyz, centre / depth, burst || wave);
    let flat = velocity_now - ray * dot(velocity_now, frame.ahead.xyz);
    let pace = length(flat);
    y = select(y, flat / max(0.0001, pace), pace > 0.0001);
    x = cross(y, frame.ahead.xyz);
    if (burst || wave) {
      let drop = drop_trace(0.001 + 0.002 * random.x * random.x, 2.0 * pixel, pace);
      // A stretched sheet pinches down to the same drop as its neighbours.
      let sheet = select(0.0, 1.0 - smoothstep(0.045, 0.22 + 0.09 * random.z, t), ribbon || (wave && random.z > 0.6));
      let span = (0.009 + 0.016 * random.z) * sheet;
      radius = max(drop.x, span);
      let reach = drop.y + sheet * pace * (0.018 + 0.014 * random.y);
      tail = y * uv.y * (reach - radius);
      fade *= mix(0.58 * drop.z, 0.16 * span / radius, sheet);
      kind = 4.0;
    } else {
      fade *= min(1.0, radius / max(0.00001, pixel));
      radius = max(radius, pixel * 1.15);
      tail = y * uv.y * (0.0035 * pace);
    }
    if (steady && shape.x > 0.0) { fade *= 0.65; }
  }
  let place = centre + (x * uv.x + y * uv.y) * radius + tail;
  let visible = f32(index) < abs(source.y) && fade > 0.001;
  let clip = select(vec4f(0.0, 0.0, -1.0, 1.0), frame.matrix * vec4f(place, 1.0), visible);
  return Drop(clip, place, uv, vec3f(fade, kind, random.x), vec2f(clock, select(0.0, 1.0, steady)));
}

fn vapour(p: vec2f) -> f32 {
  let q = floor(p);
  let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
  let k = dot(q, vec2f(1.0, 137.0));
  return mix(mix(toss(k).x, toss(k + 1.0).x, f.x), mix(toss(k + 137.0).x, toss(k + 138.0).x, f.x), f.y);
}

@fragment fn fs(d: Drop) -> @location(0) vec4f {
  let r2 = dot(d.uv, d.uv);
  if (d.look.y != 3.0 && d.look.y != 1.0 && r2 > 1.0) { discard; }
  let there = frame.matrix[3].z / max(textureLoad(solids, vec2i(d.pixel.xy), 0), 0.0000001);
  let gap = there - dot(d.place, frame.ahead.xyz);
  let sky = sun.ambient_up.rgb;
  if (d.look.y == 1.0) {
    // A long fold splits into finer threads as it rises. Use the
    // distance to each edge separately so no round outline survives.
    let p = d.uv * vec2f(2.4, 3.2) + vec2f(d.look.z * 67.0, d.phase.x * 0.43);
    let fold = vapour(p);
    let wisps = vapour(p * vec2f(1.9, 2.6) + fold * 1.4);
    // Fold inwards. Even a trough must reach zero at the edge.
    let edge = 1.0 - smoothstep(vec2f(0.12), vec2f(1.0), abs(d.uv) + vec2f(0.0, 0.27 * abs(fold - 0.5)));
    let density = smoothstep(0.12, 0.84, 0.64 * fold + 0.36 * wisps);
    let cover = d.look.x * edge.x * edge.y * density * smoothstep(0.0, 0.72, gap);
    return vec4f(in_haze(mist_light(sky, frame.sky.rgb), d.place), cover);
  }
  if (d.look.y == 4.0) {
    let across = d.uv.x + d.uv.y * d.uv.y * (d.look.z - 0.5);
    let edge = smoothstep(0.0, 0.86, 1.0 - across * across - d.uv.y * d.uv.y);
    var cover = d.look.x * edge * smoothstep(0.0, 0.085, gap);
    if (d.phase.x < 0.31 && d.look.x > 0.04) {
      let tear = vapour(d.uv * vec2f(1.8, 4.0) + vec2f(d.look.z * 47.0, d.phase.x * 3.0));
      cover *= smoothstep(0.16, 0.68, tear + 0.10 - d.phase.x);
    }
    return vec4f(in_haze(sky, d.place), cover);
  }
  let day = sun.sun_light.rgb * cloud_shade(d.place);
  var lit = sky + day * (0.42 / PI);
  var fade = d.look.x * smoothstep(0.0, 0.012, gap);
  if (d.look.y == 3.0) {
    let v = d.uv.y;
    let wave = vec2f(cos(d.uv.x), sin(d.uv.x)) * 6.0;
    let loose = vapour(wave + vec2f(d.look.z, 1.5 * v));
    let lace = vapour(2.7 * wave - vec2f(d.look.z, v * 5.2));
    let fingers = smoothstep(0.35, 0.64, 0.53 * loose + 0.47 * lace + 0.10 - 0.32 * v);
    let contact = 0.2 * (1.0 - smoothstep(0.0, 0.34, v));
    fade *= (contact + 0.67 * fingers) * (1.0 - smoothstep(0.74, 1.0, v));
    if (d.phase.y > 0.5) {
      fade *= smoothstep(0.0, 0.18, v) * (1.0 - smoothstep(0.52, 1.0, abs(d.uv.x / PI - 1.0)));
      fade *= 0.64 * smoothstep(0.14, 0.67, 0.44 * loose + 0.56 * lace);
    }
    lit = vec3f(0.93, 0.98, 1.0) * dot(sky * 0.84 + day * (0.055 + 0.13 * lace), vec3f(0.2126, 0.7152, 0.0722));
  } else if (d.look.y == 2.0) {
    fade *= 1.0 - smoothstep(0.0, 0.22, abs(r2 - 0.7));
  } else {
    let sparkle = max(0.0, 1.0 - 2.9 * distance(d.uv, vec2f(0.24, 0.32)));
    lit = lit * (0.5 + 0.48 * d.uv.y) + day * (sparkle * sparkle + 0.21 * r2);
    fade *= 1.0 - smoothstep(0.55, 1.0, r2);
    if (d.phase.y > 0.5) { lit = vec3f(0.96, 0.99, 1.0) * dot(sky + day * 0.16, vec3f(0.2126, 0.7152, 0.0722)); }
  }
  return vec4f(in_haze(lit, d.place), fade);
}
