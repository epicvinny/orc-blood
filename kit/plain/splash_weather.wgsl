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

@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Fleck {
  let gale = i >= 1024u;
  let crown = v >= 6u;
  let cell = select(0.41, 0.87, gale);
  let key = vec2i(floor(sun.eye.xz / cell)) + vec2i(vec2u(i % 32u, (i / 32u) % 32u)) - 16;
  let seed = u32(key.x) * 2654435761u + u32(key.y) * 2246822519u;
  let phase = water.rest.w * select(1.84, 1.47, gale) + scatter_seed(seed).x;
  let t = fract(phase);
  let a = scatter_seed(seed + u32(floor(phase)) * 3266489917u);
  let rest = (vec2f(key) + 0.13 + 0.74 * a.xy) * cell - sun.eye.xz;
  let far = length(rest);
  var fade = 1.0 - smoothstep(cell * 11.0, cell * 15.0, far);
  let hidden = Fleck(vec4f(0.0, 0.0, -1.0, 1.0), vec3f(0.0), vec2f(0.0), vec4f(0.0));
  if (fade <= 0.0 || (!gale && (a.z > water.more.y || (crown && t > 0.32)))) { return hidden; }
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
    // Fresh white is stored twice, on the two sides of this instant.
    // Wind tears it away on the rising face, never from a trough.
    let map = water.caps[0];
    let q = (rest - map.xy) * map.z + 0.5;
    let cap = textureSampleLevel(breakers, soft_, q, i32(map.w), 0.0);
    let fresh = mix(cap.z, cap.x, water.caps[2].x) * water.caps[2].y;
    let strength = length(water.wind.xy);
    fade *= smoothstep(11.0, 18.0, strength) * smoothstep(0.03, 0.35, fresh + tide.foam);
    fade *= smoothstep(-0.03, 0.12, by.y + 0.055 * waves.goes.y);
    if (fade < 0.01) { return hidden; }
    let along = vec3f(water.wind.x, 0.0, water.wind.y) / strength;
    let lift = 4.0 * t * (1.0 - t);
    centre += along * (0.87 * t) + vec3f(0.0, lift * (0.22 + 0.39 * a.z), 0.0);
    let slant = along * 0.17 + vec3f(0.0, 0.21 * (1.0 - 2.0 * t), 0.0);
    extent = uv.x * normalize(frame.right.xyz) * (0.10 + 0.12 * a.y) + uv.y * slant;
    fade *= lift;
    kind = 2.0;
  } else if (crown) {
    let lift = 1.0 - abs(t * 6.25 - 1.0);
    let h = lift * (0.017 + 0.032 * a.x);
    centre.y += h;
    extent = uv.x * normalize(frame.right.xyz) * (0.033 + 0.065 * t) + vec3f(0.0, uv.y * h, 0.0);
    kind = 1.0;
  }
  let place = centre + extent;
  return Fleck(frame.matrix * vec4f(place, 1.0), place, uv, vec4f(kind, t, fade, a.y));
}

@fragment fn fs(f: Fleck) -> @location(0) vec4f {
  let r = length(f.uv);
  let t = f.life.y;
  let x = f.uv.x;
  let y = f.uv.y;
  var fade = f.life.z;
  if (f.life.x == 0.0) {
    let rim = 1.0 - smoothstep(0.018, 0.12, abs(r - 0.82));
    let wake = 1.0 - smoothstep(0.02, 0.12, abs(r - 0.61));
    fade *= (rim + 0.37 * wake) * (1.0 - t) * 0.64;
  } else if (f.life.x == 1.0) {
    let teeth = sin(18.0 * x + f.life.w * 61.0);
    let lip = 0.86 * x * x - 0.47 + 0.32 * teeth;
    fade *= (1.0 - smoothstep(lip - 0.23, lip + 0.14, y)) * (1.0 - smoothstep(0.74, 1.0, abs(x)));
  } else {
    let p = f.uv * vec2f(21.0, 12.0) + vec2f(f.life.w * 411.0, -t * 7.0);
    let gap = scatter_seed(u32(i32(floor(p.x))) + u32(i32(floor(p.y))) * 197u);
    fade *= (1.0 - smoothstep(0.12, 1.0, r)) * (0.23 + 0.74 * smoothstep(0.64, 0.9, gap.x));
  }
  let light = sun.ambient_up.rgb + 0.19 * sun.sun_light.rgb * cloud_shade(f.place);
  let grey = vec3f(0.93, 0.98, 1.0) * dot(light, vec3f(0.2126, 0.7152, 0.0722));
  return vec4f(in_haze(grey, f.place), fade);
}
