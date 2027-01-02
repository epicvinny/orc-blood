// Jittered reconstruction. Variance clipping in YCoCg follows Salvi (2016) and
// Karis (2014). Compress hot lights before computing bounds so they cannot
// open the whole gamut for a dark twig beside them.
struct Resolve {
  shift: vec4f, // current and previous jitter in UV
  screen: vec4f, // output pixel, history weight, sharpness
}
@group(1) @binding(0) var<uniform> settings: Resolve;
@group(1) @binding(1) var scene: texture_2d<f32>;
@group(1) @binding(2) var motion: texture_2d<f32>;
@group(1) @binding(3) var depth: texture_depth_2d;
@group(1) @binding(4) var history: texture_2d<f32>;
@group(1) @binding(5) var linear_edge: sampler;
@group(1) @binding(6) var<uniform> old_frame: Frame;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}

fn compressed(c: vec3f) -> vec3f {
  let y = dot(c, vec3f(0.25, 0.5, 0.25));
  return vec3f(y, 0.5 * (c.r - c.b), c.g - y) / (1.0 + y);
}
fn expanded(v: vec3f) -> vec3f {
  return max(vec3f(v.x - v.z + v.y, v.x + v.z, v.x - v.z - v.y) / max(0.0001, 1.0 - v.x), vec3f(0.0));
}

// Catmull-Rom. Pair the two positive lobes with the sampler. Omit the
// four small corner products and normalise so a flat field stays flat.
fn previous(uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(history));
  let centre = floor(uv * size - 0.5) + 0.5;
  let f = uv * size - centre;
  let l = -0.5 * f * (1.0 - f) * (1.0 - f);
  let r = -0.5 * f * f * (1.0 - f);
  let middle = 1.0 - l - r;
  let pair = (centre + (f + l - 2.0 * r) / middle) / size;
  let lo = (centre - 1.0) / size;
  let hi = (centre + 2.0) / size;
  let c = textureSampleLevel(history, linear_edge, pair, 0.0);
  let x = textureSampleLevel(history, linear_edge, vec2f(lo.x, pair.y), 0.0).rgb * l.x
        + textureSampleLevel(history, linear_edge, vec2f(hi.x, pair.y), 0.0).rgb * r.x;
  let y = textureSampleLevel(history, linear_edge, vec2f(pair.x, lo.y), 0.0).rgb * l.y
        + textureSampleLevel(history, linear_edge, vec2f(pair.x, hi.y), 0.0).rgb * r.y;
  let rgb = (c.rgb * middle.x * middle.y + x * middle.y + y * middle.x)
          / (1.0 - (l.x + r.x) * (l.y + r.y));
  // Only the central footprint has non-negative depth weights.
  return vec4f(max(rgb, vec3f(0.0)), c.a);
}

// Thin feature locks after FSR 2 (GDC 2023). Borrow the two lowest bits
// of half depth for up to three pictures. Error below 0.4% on normal
// values, well inside the depth test. Leave the sky and distant haze alone.
fn keep(z: f32, life: u32) -> f32 {
  if (z < 0.00006104) { return z; }
  let bits = pack2x16float(vec2f(z, 0.0));
  return unpack2x16float((bits & 65532u) | life).x;
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy * settings.screen.xy;
  let here = uv + settings.shift.xy;
  let loc = here * frame.size.xy;
  let limit = vec2i(frame.size.xy) - 1;
  let mid = clamp(vec2i(floor(loc)), vec2i(0), limit);
  let cell = loc - vec2f(mid) - 0.5;
  var mean = vec3f(0.0);
  var square = vec3f(0.0);
  var low = vec3f(1.0);
  var high = vec3f(-1.0);
  var sum = vec4f(0.0);
  var cross = vec4f(0.0);
  var centre_y = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let p = clamp(mid + vec2i(x, y), vec2i(0), limit);
      let sample = compressed(max(textureLoad(scene, p, 0).rgb, vec3f(0.0)));
      let d = vec2f(f32(x), f32(y)) - cell;
      // Keep support at half a pixel and limit the negative tail on cutouts.
      let rr = dot(d, d);
      let w = saturate(1.0 - rr * 0.59);
      sum += vec4f(sample, 1.0) * (w * w * (1.0 - 0.64 * rr));
      if (y == 0) {
        if (x == 0) { centre_y = sample.x; }
        else { cross[select(0u, 1u, x > 0)] = sample.x; }
      } else if (x == 0) { cross[select(2u, 3u, y > 0)] = sample.x; }
      mean += sample;
      square += sample * sample;
      high = max(high, sample);
      low = min(low, sample);
    }
  }
  mean /= 9.0;
  let sigma = sqrt(max(square / 9.0 - mean * mean, vec3f(0.0)));
  let fresh = clamp(sum.rgb / sum.a, low, high);
  let z = textureLoad(depth, mid, 0);
  let surface = textureLoad(motion, mid, 0);
  // A translucent surface may cover either the ground or clear sky.
  // Its own motion takes precedence. In its absence keep the waves of
  // this picture, without extending their contrast beyond nearby samples.
  var forget = surface.w == 0.0 && surface.z >= 0.0;
  if (frame.sea_at.y > 0.0 && frame.sea_at.x < 0.0) {
    let q = (vec2f(mid) + 0.5) * frame.size.zw * 2.0 - 1.0;
    let down = frame.ahead.y + frame.right.y * q.x - frame.up.y * q.y;
    let there = frame.matrix[3].z / max(z, 0.0000001);
    forget = forget || (down < -0.00001 && down * there < frame.sea_at.x);
  }
  if (forget) {
    let crisp = clamp(fresh + settings.screen.w * (fresh - mean), low, high);
    return vec4f(expanded(crisp), -1.0);
  }
  // Only centres within one pixel can have weight above 0.36. These are
  // the four surrounding depth texels. Keep the centre on ties.
  let first = vec2i(floor(loc - 0.5));
  var nearest = z;
  var near_at = mid;
  for (var y = 0; y <= 1; y++) {
    for (var x = 0; x <= 1; x++) {
      let tap = first + vec2i(x, y);
      let p = clamp(tap, vec2i(0), limit);
      let other = textureLoad(depth, p, 0);
      let d = vec2f(tap - mid) - cell;
      if (other > nearest && 1.0 - 0.65 * dot(d, d) > 0.36) { nearest = other; near_at = p; }
    }
  }
  var past = surface;
  if (any(near_at != mid)) { past = textureLoad(motion, near_at, 0); }
  if (nearest == 0.0 && past.z < 0.0) {
    let q = uv * 2.0 - 1.0;
    let ray = frame.ahead.xyz + q.x * frame.right.xyz - q.y * frame.up.xyz;
    let old = old_frame.matrix * vec4f(ray, 0.0);
    past = vec4f(old.xy * vec2f(0.5, -0.5) / max(old.w, 0.0001) - (here - 0.5), 0.0, f32(old.w > 0.0));
  }
  let to = here + past.xy - settings.shift.zw;
  var weight = settings.screen.z * past.w;
  if (any(to <= vec2f(0.0)) || any(to >= vec2f(1.0))) { weight = 0.0; }
  if (weight <= 0.0) { return vec4f(expanded(fresh), keep(z, 0u)); }
  let speed = length((to - uv) / settings.screen.xy);
  let closest = textureLoad(history, vec2i(to * vec2f(textureDimensions(history))), 0);
  var old = closest;
  if (speed > 0.01) { old = previous(to); }
  let old_z = closest.a;
  // A newly exposed background must not inherit the foreground colour.
  let missing = abs(old_z - past.z) / max(past.z, 0.000001);
  let moving = smoothstep(0.25, 12.0, speed);
  // A moving silhouette may lend its velocity to a newly uncovered background.
  // Reject it there. Also test the depth of the filtered footprint: a centre
  // texel can agree even as a tap beside it still lands on the old silhouette.
  let borrowed = (nearest - z) / max(nearest, 0.000001);
  let mixed = abs(old.a - past.z) / max(past.z, 0.000001);
  let split = select(0.0, length((past.xy - surface.xy) / settings.screen.xy), surface.z >= 0.0);
  // With two stationary surfaces a change in coverage is often jitter
  // on a thin edge. Reject a moving foreground or a reactive hole at once.
  let uncertain = select(1.0, smoothstep(0.06, 0.55, max(speed, split)), old_z >= 0.0);
  weight *= 1.0 - mix(0.12, 1.0, uncertain) * smoothstep(0.015, 0.08, missing);
  weight *= 1.0 - max(smoothstep(0.15, 1.5, speed), smoothstep(0.3, 1.2, split))
                  * smoothstep(0.025, 0.12, max(mixed, borrowed));
  // A narrow ridge or valley has neighbours of the same sign on
  // opposite sides. A step in brightness alone must not get a lock.
  let contrast = cross - centre_y;
  let sides = max(min(contrast.xz, contrast.yw), -max(contrast.xz, contrast.yw));
  let rise = max(0.003 + 0.05 * mean.x, sigma.x * 0.78);
  let thin = max(sides.x, sides.y) > rise;
  let prior = select(0u, pack2x16float(vec2f(old_z, 0.0)) & 3u, old_z >= 0.00006104);
  // A per-pixel reactive mask. Water supplies wave confidence in w.
  // Fire, spray, smoke and moving cutouts can change light over a
  // perfectly valid underlying velocity. Check broad light before clipping.
  let past_light = compressed(old.rgb);
  let change = abs(past_light.x - mean.x) / (0.006 + mean.x * 0.10 + sigma.x);
  let reactive = max(1.0 - past.w, smoothstep(1.6, 3.1, change));
  let follows = weight > 0.70 && reactive < 0.25 && split < 0.75 && z > 0.0;
  let life = select(0u, select(max(prior, 1u) - 1u, 3u, thin), follows);
  let held = f32(follows && prior > 0u);
  let radius = sigma * (mix(1.7, 1.32, moving) + 0.65 * held) + 0.001;
  let a = max(low, mean - radius);
  let b = min(high, mean + radius);
  let centre = (a + b) * 0.5;
  let offset = past_light - centre;
  let distance = abs(offset) / max((b - a) * 0.5, vec3f(0.0001));
  let clipped = centre + offset / max(1.0, max(distance.x, max(distance.y, distance.z)));
  weight *= 1.0 - max(0.9 * reactive, 0.7 * smoothstep(0.025, 0.18, abs(fresh.x - clipped.x)) * moving);
  // A sample near the centre of its pixel is a better witness than one between four corners.
  weight *= 1.0 - mix(0.22, 0.065, held) * saturate(1.0 - 4.0 * dot(cell, cell));
  // A thin highlight can fall between samples at a low resolution.
  // Keep its last clipped value only while the neighbourhood still
  // supports it. Give it up quickly when the surface moves.
  let scale = frame.size.x * settings.screen.x;
  if (scale < 0.79) {
    let coarse = saturate((0.79 - scale) * 8.5);
    let lit = smoothstep(0.40, 1.25, (clipped.x - mean.x) / rise);
    let ridge = coarse * held * lit * (1.0 - smoothstep(0.10, 0.85, speed)) * (1.0 - reactive);
    weight = mix(weight, max(0.965, weight), ridge);
  }
  let result = clamp(mix(fresh, clipped, weight), low, high);
  return vec4f(expanded(result), keep(z, life));
}
