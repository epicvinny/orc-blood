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

@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) root: vec4f, @location(1) velocity: vec4f,
              @location(2) source: vec4f, @location(3) drift: vec4f) -> Drop {
  let index = i / 6u;
  let j = i % 6u;
  let uv = vec2f(select(-1.0, 1.0, j == 1u || j == 2u || j == 4u), select(-1.0, 1.0, j == 2u || j == 4u || j == 5u));
  let seed = f32(index) + source.x;
  let random = toss(seed);
  let mist = drift.w > 0.0 && index % 30u == 0u;
  let period = select(0.94, 2.0 + 2.0 * random.x, mist);
  let cycle = root.w / period + random.y;
  let steady = source.y < 0.0;
  let clock = select(root.w - 0.09 * random.y, fract(cycle) * period, steady);
  let a = toss(seed + 70.0 + select(0.0, floor(cycle), steady));
  let theta = 2.0 * PI * a.x;
  let out = vec3f(cos(theta), 0.0, sin(theta));
  let speed = velocity.xyz + out * (velocity.w * sqrt(a.y)) + vec3f(0.0, source.z * (0.26 + 0.74 * a.z), 0.0);
  let life = max(0.01, 2.0 * speed.y / 9.81);
  let ring = !steady && clock > life;
  let t = min(clock, life);
  var fade = source.w;
  var centre = root.xyz + out * (drift.z * random.z) + t * (speed - vec3f(0.0, 4.905 * t, 0.0));
  var radius = 0.001 + 0.004 * random.x * random.x;
  var x = normalize(frame.right.xyz);
  var y = normalize(frame.up.xyz);
  var kind = 0.0;
  var tail = vec3f(0.0);
  if (mist) {
    kind = 1.0;
    centre = root.xyz + out * (drift.z * random.z) + vec3f(drift.x, (1.0 + a.y) / period, drift.y) * clock;
    radius = 0.75 + (0.74 + 0.51 * random.z) * sqrt(clock / period);
    let angle = 6.28 * a.z + clock * (random.x - 0.5);
    let across = x;
    x = across * cos(angle) + y * sin(angle);
    y = y * cos(angle) - across * sin(angle);
    fade *= drift.w * smoothstep(0.0, 0.56, clock) * (1.0 - smoothstep(period * 0.48, period, clock));
    fade *= 1.0 - smoothstep(1.35, 2.0, centre.y - root.y);
    // Whoever stands in the mist sees through the puffs next to them.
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
    fade *= min(1.0, radius / max(0.00001, pixel));
    radius = max(radius, pixel);
    let velocity_now = speed - vec3f(0.0, 9.81 * t, 0.0);
    tail = velocity_now * (0.002 * uv.y);
    if (steady) {
      let along = normalize(velocity_now - frame.ahead.xyz * dot(velocity_now, frame.ahead.xyz) + x * 0.0001);
      y = along;
      x = cross(y, frame.ahead.xyz);
      let unit = max(0.001, pixel * frame.size.y / 1080.0);
      tail = along * uv.y * unit * (1.5 + 3.5 * random.y);
      fade = min(1.0, fade * 3.6);
    }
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
  if (r2 > 1.0) { discard; }
  let there = frame.matrix[3].z / max(textureLoad(solids, vec2i(d.pixel.xy), 0), 0.0000001);
  let gap = there - dot(d.place, frame.ahead.xyz);
  let sky = sun.ambient_up.rgb;
  let day = sun.sun_light.rgb * cloud_shade(d.place);
  var lit = sky + day * (0.42 / PI);
  var fade = d.look.x * smoothstep(0.0, select(0.012, 0.90, d.look.y == 1.0), gap);
  if (d.look.y == 1.0) {
    // A fold of the same vapour tears the puff into wisps. Between them
    // one sees the rock, or many puffs would close up to a white wall.
    let p = d.uv * 1.7 + vec2f(d.look.z * 67.0, d.phase.x * 0.3);
    let fold = vec2f(vapour(p + 7.3), vapour(p + 31.7)) - 0.5;
    let density = vapour(p + fold * 1.5) * 0.55 + vapour(p * 2.4 + fold * 2.2) * 0.30 + vapour(p * 5.3 - fold) * 0.15;
    let body = 1.0 - r2;
    fade *= body * smoothstep(0.34, 0.80, density + 0.24 * body - 0.08);
    lit = vec3f(0.96, 0.99, 1.0) * dot(sky + day * 0.14, vec3f(0.2126, 0.7152, 0.0722));
  } else if (d.look.y == 2.0) {
    fade *= 1.0 - smoothstep(0.0, 0.22, abs(r2 - 0.7));
  } else {
    let sparkle = max(0.0, 1.0 - 2.9 * distance(d.uv, vec2f(0.24, 0.32)));
    lit = lit * (0.5 + 0.48 * d.uv.y) + day * (sparkle * sparkle + 0.21 * r2);
    fade *= 1.0 - smoothstep(0.55, 1.0, r2);
    if (d.phase.y > 0.5) { lit = vec3f(0.96, 0.99, 1.0) * dot(sky + day * 0.25, vec3f(0.2126, 0.7152, 0.0722)); }
  }
  return vec4f(in_haze(lit, d.place), fade);
}
