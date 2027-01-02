// World cells stay put as the camera passes. The water under a splash
// is the moving sheet, including the tide, shore and passing rings.
@group(2) @binding(14) var breakers: texture_2d_array<f32>;
struct Fleck {
  @builtin(position) pixel: vec4f,
  @location(0) place: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) life: vec4f,
}

fn scatter_seed(k: u32) -> vec3f {
  var h = vec3u(k) * vec3u(2246822519u, 3266489917u, 668265263u);
  h = (h ^ (h >> vec3u(15u))) * 2246822519u;
  return vec3f(h >> vec3u(8u)) / 16777216.0;
}

// The two grids overlap. Interpolate the newly broken white on the
// same side of the step as the painted crest. Old foam stays put.
fn crest_white(rest: vec2f) -> f32 {
  let age = water.caps[2];
  if (age.w == 0.0) { return 0.0; }
  var left = 1.0;
  var fresh = 0.0;
  for (var i = 0u; i < 2u; i++) {
    let grid = water.caps[i];
    let q = (rest - grid.xy) * grid.z;
    let share = left * (1.0 - smoothstep(0.32, 0.48, max(abs(q.x), abs(q.y))));
    if (share > 0.0) {
      let cap = textureSampleLevel(breakers, soft_, q + 0.5, i32(grid.w), 0.0);
      fresh += share * mix(cap.z, cap.x, age.x) * age.y;
      left -= share;
    }
    if (left <= 0.0) { break; }
  }
  return fresh;
}

// Distance downwind, height over the moving crest and opacity.
fn spindrift(wind: f32, white: f32, age: f32, seed: f32, gust: f32) -> vec3f {
  let lift = 4.0 * age * (1.0 - age);
  let cover = smoothstep(11.0, 18.0, wind) * smoothstep(0.008, 0.20, white);
  return vec3f(wind * age * (0.12 + 0.10 * gust), lift * (0.10 + 0.19 * seed), cover * lift * (0.46 + 0.54 * gust));
}

@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Fleck {
  let gale = i >= 1024u;
  let crown = v >= 6u;
  let cell = select(0.41, 1.54, gale);
  let key = vec2i(floor(sun.eye.xz / cell)) + vec2i(vec2u(i % 32u, (i / 32u) % 32u)) - 16;
  let seed = u32(key.x) * 2654435761u + u32(key.y) * 2246822519u;
  let phase = water.rest.w * select(1.84, 1.47, gale) + scatter_seed(seed).x;
  let t = fract(phase);
  let age = t / 1.84;
  let a = scatter_seed(seed + u32(floor(phase)) * 3266489917u);
  let rest = (vec2f(key) + 0.13 + 0.74 * a.xy) * cell - sun.eye.xz;
  let far = length(rest);
  var fade = 1.0 - smoothstep(cell * 11.0, cell * 15.0, far);
  let hidden = Fleck(vec4f(0.0, 0.0, -1.0, 1.0), vec3f(0.0), vec2f(0.0), vec4f(0.0));
  if (fade <= 0.0 || (!gale && (a.z > water.more.y || (crown && age >= 0.090)))) { return hidden; }
  let bed_here = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let depth = water.foam.z - bed_here.x;
  if (depth <= 0.0) { return hidden; }
  let waves = lifted(rest, u32(water.rest.z), 0.035);
  let by = waves.by * (1.0 - exp(-depth * water.foam.w));
  let horizontal = rest + by.xz;
  let tide = live_at(horizontal + sun.eye.xz);
  let level = water.rest.x + by.y + surf_at(bed_here.y, rest + sun.eye.xz).x + stirred(horizontal).z + tide.rise * tide.share;
  var centre = vec3f(horizontal.x, level + 0.008, horizontal.y);
  let j = v % 6u;
  let uv = vec2f(select(-1.0, 1.0, j == 1u || j == 2u || j == 4u), select(-1.0, 1.0, j == 2u || j == 4u || j == 5u));
  var extent = vec3f(uv.x, 0.0, uv.y) * (0.019 + 0.155 * t);
  var kind = 0.0;
  if (gale) {
    let strength = length(water.wind.xy);
    let fresh = max(crest_white(rest), tide.foam * tide.share);
    // A gust reaches neighbouring crests together. Follow the water in
    // world space so that circling the crest cannot change the wind.
    let along = vec3f(water.wind.x, 0.0, water.wind.y) / strength;
    let front = dot(rest + sun.eye.xz, along.xz) * 0.38 - water.rest.w * strength * 0.17;
    let gust = smoothstep(-0.6, 0.75, sin(front) + 0.36 * sin(front * 1.7));
    let drift = spindrift(strength, fresh, t, a.z, gust);
    fade *= drift.z * smoothstep(-0.03, 0.12, by.y + 0.055 * waves.goes.y);
    if (fade < 0.01) { return hidden; }
    // Keep the windward end against the lip. High threads travel
    // faster, leaving a flat, torn fringe in the lee.
    let reach = (0.78 + 0.54 * a.x) * (0.48 + t) + 0.42 * drift.x;
    let height = 0.075 + 0.135 * a.y;
    centre += along * (0.84 * reach + drift.x * 0.23) + vec3f(0.0, drift.y, 0.0);
    extent = along * (uv.x * reach + uv.y * 0.16) + vec3f(0.0, height * (uv.y + uv.x * 0.55), 0.0);
    extent += normalize(frame.right.xyz) * (uv.x * 0.13 * a.z);
    kind = 2.0;
  } else if (crown) {
    let pixel = 2.0 * max(0.0, dot(centre, frame.ahead.xyz)) * length(frame.up.xyz) * frame.size.w;
    let tip = rain_tip(age, a, pixel);
    let up = 0.5 + 0.5 * uv.y;
    centre.y = level + 0.001;
    extent = (uv.x * tip.x + tip.z * up) * normalize(frame.right.xyz) + vec3f(0.0, up * tip.y, 0.0);
    fade *= tip.w;
    kind = 1.0;
  }
  let place = centre + extent;
  return Fleck(frame.matrix * vec4f(place, 1.0), place, uv, vec4f(kind, t, fade, a.y));
}

@fragment fn fs(f: Fleck) -> @location(0) vec4f {
  let r = length(f.uv);
  let t = f.life.y;
  var fade = f.life.z;
  if (f.life.x == 0.0) {
    let rim = 1.0 - smoothstep(0.018, 0.12, abs(r - 0.82));
    let wake = 1.0 - smoothstep(0.02, 0.12, abs(r - 0.61));
    fade *= (rim + 0.37 * wake) * (1.0 - t) * 0.64;
  } else if (f.life.x == 1.0) {
    fade *= rain_glint(f.uv, t / 1.84);
  } else {
    let p = f.uv * vec2f(2.7, 5.1) + vec2f(f.life.w * 411.0 - t * 3.0, 0.46 * t);
    let key = bitcast<u32>(i32(floor(p.x)) + i32(floor(p.y)) * 197);
    let w = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
    let lo = mix(scatter_seed(key).x, scatter_seed(key + 1u).x, w.x);
    let hi = mix(scatter_seed(key + 197u).x, scatter_seed(key + 198u).x, w.x);
    let torn = smoothstep(0.26, 0.79, mix(lo, hi, w.y));
    fade *= (1.0 - smoothstep(0.08, 1.0, r)) * (0.06 + 0.55 * torn);
  }
  let light = sun.ambient_up.rgb + 0.19 * sun.sun_light.rgb * cloud_shade(f.place);
  let grey = vec3f(0.93, 0.98, 1.0) * dot(light, vec3f(0.2126, 0.7152, 0.0722));
  let veil = 1.45 * grey + 0.58 * frame.sky.rgb;
  return vec4f(in_haze(select(grey, veil, f.life.x == 2.0), f.place), fade);
}
