// One last pass at full resolution. Sharpen the resolved picture only here:
// sharpening history would build a bright rim on each successive frame.
struct Film { shift: vec4f, screen: vec4f, lens: vec4f }
@group(1) @binding(0) var light: texture_2d<f32>;
@group(1) @binding(1) var glow: texture_2d<f32>;
@group(1) @binding(2) var smooth_: sampler;
@group(1) @binding(3) var<uniform> film: Film;
@group(1) @binding(4) var meter: texture_2d<f32>;
@group(1) @binding(5) var speed: texture_2d<f32>;

struct Spot { @builtin(position) at: vec4f, @location(0) uv: vec2f }

@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
fn on_screen(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308)); }

fn read_light(uv: vec2f) -> vec3f { return textureSampleLevel(light, smooth_, uv, 0.0).rgb; }

fn crisp(uv: vec2f, c: vec3f) -> vec3f {
  if (film.screen.w == 0.0) { return c; }
  let dx = vec2f(film.screen.x, 0.0);
  let dy = vec2f(0.0, film.screen.y);
  let l = read_light(uv - dx);
  let r = read_light(uv + dx);
  let t = read_light(uv - dy);
  let b = read_light(uv + dy);
  let low = min(min(l, r), min(t, b));
  let high = max(max(l, r), max(t, b));
  let edge = c - 0.25 * (l + r + t + b);
  // Restore more of the slope when fewer samples reached the lens.
  // A silhouette already has contrast. Do not paint a rim along it.
  let range = dot(high - low, vec3f(0.25, 0.5, 0.25));
  let contrast = range / (0.025 + dot(high, vec3f(0.25, 0.5, 0.25)));
  let gain = film.screen.w * (1.0 + 5.5 * clamp(1.0 - frame.size.x * film.screen.x, 0.0, 0.33)
                              * (1.0 - smoothstep(0.55, 1.0, contrast)));
  return clamp(c + gain * edge, min(c, low), max(c, high));
}
fn lens_light(uv: vec2f) -> vec3f {
  let c = textureSampleLevel(light, smooth_, uv, 0.0);
  if (film.lens.w > 0.0) {
    let radius = min(6.0, 4.0 * abs(1.0 - film.lens.w * max(c.a, 0.0) / frame.matrix[3].z));
    if (radius > 0.6) {
      var sum = c.rgb;
      var weight = 1.0;
      for (var i = 0; i < 12; i++) {
        let angle = f32(i) * 2.399963;
        let d = vec2f(cos(angle), sin(angle)) * radius * sqrt((f32(i) + 1.0) / 12.0);
        let sample = textureSampleLevel(light, smooth_, uv + d * film.screen.xy, 0.0);
        let w = 1.0 - smoothstep(0.05, 0.4, abs(sample.a - c.a) / max(c.a, 0.00001));
        sum += w * sample.rgb;
        weight += w;
      }
      return sum / weight;
    }
  }
  if (film.lens.z > 0.0) {
    let v = textureLoad(speed, clamp(vec2i(uv * frame.size.xy), vec2i(0), vec2i(frame.size.xy) - 1), 0);
    let pixels = (v.xy + film.shift.xy - film.shift.zw) / film.screen.xy;
    let amount = length(pixels);
    if (v.w > 0.0 && amount > 12.0) {
      let d = pixels * film.screen.xy * min(0.35, 14.0 / amount);
      var sum = c.rgb;
      for (var i = 1; i < 5; i++) { sum += read_light(uv + d * f32(i) * 0.25); }
      return mix(c.rgb, sum * 0.2, smoothstep(12.0, 32.0, amount));
    }
  }
  return crisp(uv, c.rgb);
}

// A short toe, then a steep middle and a soft shoulder on luminance.
// Keep the hue through the shoulder until the highlight runs out of room.
fn print_light(c: vec3f) -> vec3f {
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let toe = 0.64 + 0.50 * y / (y + 0.09);
  let middle = y * toe;
  let hot = max(0.0, middle - 0.38);
  let bent = min(middle, 0.38) + 0.62 * hot / (hot + 0.62);
  let color = c * (bent / max(y, 0.000001));
  return mix(color, vec3f(bent), 0.60 * smoothstep(0.65, 2.8, y));
}

@fragment fn fs(p: Spot) -> @location(0) vec4f {
  var uv = p.uv;
  // filter: drops
  let off = p.uv - 0.5;
  var gain = frame.tone.x * (1.0 - 0.30 * dot(off, off));
  if (film.lens.x > 0.0) { gain *= exp2(textureLoad(meter, vec2i(0), 0).r); }
  // filter: night
  var c = lens_light(uv);
  // part: glow composite => c = max(c, vec3f(0.0));
  if (frame.tone.y > 0.0) {
    let scattered = textureSampleLevel(glow, smooth_, uv, 0.0).rgb;
    // The pyramid sums unit-weight blurs. Give it a share of the direct light
    // instead of adding energy. A uniform field stays at the same brightness.
    let levels = abs(film.lens.x);
    c = mix(c, scattered / levels, saturate(0.25 * frame.tone.y * levels));
  }
  // end: glow composite
  var rgb = print_light(max(c * gain, vec3f(0.0)));
  // filter: light in the drops
  // filter: colours
  // A fixed pattern, half an eight-bit step. It must not crawl in a still sky.
  let noise = fract(52.9829189 * fract(dot(floor(p.at.xy), vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(on_screen(clamp(rgb, vec3f(0.0), vec3f(1.0))) + noise / 255.0, 1.0);
}
