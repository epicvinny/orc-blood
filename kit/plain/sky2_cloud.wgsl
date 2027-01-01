// Store the upper hemisphere in a square. Its edge is the horizon.
// The clear sky table has a different mapping that favours low elevations.
@group(1) @binding(0) var clear_sky: texture_2d<f32>;
@group(1) @binding(1) var sky_filter: sampler;
@group(2) @binding(0) var folds: texture_2d<f32>;
@group(2) @binding(1) var repeat_air: sampler;

fn cell_air(q: vec2f) -> vec2f {
  let f = fract(q);
  let uv = (floor(q) + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0;
  return textureSampleLevel(folds, repeat_air, uv, 0.0).rg;
}
fn deck(q: vec2f) -> f32 {
  return 0.64 * cell_air(q).x + 0.36 * cell_air(q * 3.0 + 17.0).x;
}
fn fold(q: vec2f, h: f32) -> f32 {
  let pair = cell_air(q + vec2f(37.0, 17.0) * floor(h));
  return mix(pair.x, pair.y, smoothstep(0.0, 1.0, fract(h)));
}
// Two scales of rounded tops in each read. Integer frequencies keep
// the same 256-cell period as the shadow, even in the finer creases.
fn billows(q: vec2f, h: f32, ripple: f32, weights: vec4f) -> f32 {
  if (weights.x <= 0.0) { return 0.0; }
  let uv = q + vec2f(0.074 * ripple + 0.13 * h, 0.17 * h);
  let broad = textureSampleLevel(folds, repeat_air, uv * (3.0 / 16.0), 0.0).ba;
  if (weights.z <= 0.0) { return dot(broad - 0.58, weights.xy); }
  let small = textureSampleLevel(folds, repeat_air, uv * (9.0 / 16.0) + 0.37, 0.0).ba;
  return dot(vec4f(broad, small) - 0.58, weights);
}
@fragment fn fs(s: AirCell) -> @location(0) vec4f {
  let d = s.uv * 2.0 - 1.0;
  let way = normalize(vec3f(0.5 * (d.x + d.y), 1.0 - max(abs(d.x), abs(d.y)), 0.5 * (d.x - d.y)));
  let c = dot(way, frame.sun.xyz);
  let air = textureSampleLevel(clear_sky, sky_filter, vec2f(c * 0.5 + 0.5, sqrt(way.y)), 0.0);
  // Henyey and Greenstein with g = 0.76.
  let phase = 0.1056 / pow(max(1.5776 - 1.52 * c, 0.0576), 1.5);
  let sky = air.rgb + frame.sun_color.rgb * (air.a * phase);
  let amount = frame.tone.z;
  let base = frame.painted[0].w - frame.eye.y;
  if (amount <= 0.0 || way.y < 0.015 || base <= 0.0) { return vec4f(sky, 1.0); }

  let slope = frame.sun.xz / max(frame.sun.y, 0.12);
  let ray = way.xz / max(way.y, 0.04);
  let centre = frame.drift.xy + (ray - slope) * base * frame.drift.z;
  // Integrate extinction, not a count of occupied cells. A cloud keeps
  // its opacity across detail levels. Fixed centres avoid temporal noise.
  let span = 0.46;
  let path = span / (max(way.y, 0.15) * f32(CLOUD_STEPS));
  let top = frame.horizon.rgb * 0.62 + frame.sky.rgb * 0.38;
  let warm = frame.sun_color.rgb * (0.65 + 0.45 * max(c, 0.0) * max(c, 0.0));
  let fine = CLOUD_STEPS >= 10;
  // A grazing ray crosses several small lobes between two samples.
  // Average those scales towards their mean before they form stripes.
  let stride = length(ray) * span / f32(CLOUD_STEPS);
  let weight = 1.0 - smoothstep(vec4f(0.25), vec4f(0.80), stride * vec4f(3.0, 6.0, 9.0, 18.0));
  let lobes = vec4f(0.49, 0.26, 0.17, 0.08) * weight;
  // Skip empty space before reading any folds. Each signed pair can
  // add at most half its weight, each dome at most 1 - 0.58.
  let coarse = select(1.0, weight.y, fine);
  let detail = select(1.0, weight.w, fine);
  let extra = dot(lobes, vec4f(0.30 * 0.42)) + 0.095 * coarse + 0.04 * detail;
  // Small tufts on the underside can be sampled directly at the
  // condensation plane. They pass the eye even at a grazing angle,
  // where the steps through the volume would miss them.
  var tuft = 0.0;
  if (fine) {
    let foot = centre - ray * (0.5 * span);
    let fringe = textureSampleLevel(folds, repeat_air, foot * (11.0 / 16.0), 0.0).ba;
    let close = smoothstep(0.17, 0.51, way.y);
    tuft = dot(fringe - 0.58, vec2f(0.062, 0.038)) * close;
  }
  let empty = select(-0.16, -0.034 - extra - max(0.0, tuft), fine);
  var through_air = 1.0;
  var radiance = vec3f(0.0);
  for (var j = 0; j < CLOUD_STEPS; j++) {
    let h = (f32(j) + 0.5) / f32(CLOUD_STEPS);
    let q = centre + ray * (span * (h - 0.5));
    let side = 2.0 * h - 1.0;
    let roof = select(0.18 * side * side, 0.045 + 0.34 * h * h, fine);
    let cover = deck(q) - frame.horizon.w - roof;
    if (cover < empty) { continue; }
    var billow = 0.0;
    var ripple = 0.0;
    if (coarse > 0.0) { billow = (fold(q * 7.0, h * select(2.0, 3.0, fine)) - 0.5) * coarse; }
    if (detail > 0.0) { ripple = (fold(q * 17.0, h * 5.0) - 0.5) * detail; }
    var shape = cover + 0.19 * billow + 0.08 * ripple;
    var density = smoothstep(-0.08, 0.13, shape);
    if (fine) {
      // The floor stays level at the condensation height. Only the
      // crown grows into the dry air above it.
      shape += 0.30 * billows(q, h, ripple, lobes) + tuft * (1.0 - h);
      density = smoothstep(-0.034, 0.074, shape) * smoothstep(0.0, 0.13, h);
    }
    if (density <= 0.0) { continue; }
    let ahead = deck(q + slope * (0.22 * (1.0 - h)));
    let shade = exp(-5.0 * max(ahead - frame.horizon.w + 0.09, 0.0) * (1.0 - h));
    var light = top * (0.52 + 0.40 * h) + warm * shade * (0.48 + 0.50 * h + 0.18 * billow);
    if (fine) {
      // Light entering the side crosses a short lobe before the
      // larger bank. Leave a cool foot under an unbroken ceiling.
      let lip = billows(q + slope * 0.046, h + 0.10, ripple, lobes);
      let depth = max(ahead - frame.horizon.w + 0.18 * lip + 0.04, 0.0);
      let direct = exp(-10.0 * depth * (1.0 - h) - 3.0 * max(shape, 0.0));
      light = top * (0.73 + 0.55 * h + 0.14 * billow) + warm * direct * (0.34 + 0.66 * h);
    }
    let taken = through_air * (1.0 - exp(-density * path * 9.0));
    radiance += taken * light;
    through_air -= taken;
    if (through_air < 0.015) { break; }
  }
  // In overcast weather light also crosses a high sheet of thin cloud.
  // Its optical path grows at grazing angles. Keep the same attenuation
  // for what is seen through it, including the disc of the sun.
  let sheet = select(0.98 * smoothstep(0.58, 1.0, amount),
                     0.46 * amount + 0.52 * smoothstep(0.82, 1.0, amount), fine);
  // The high veil follows the broadest folds. Drifting in the same
  // coordinates keeps a thin overcast moving as slowly as its shadow.
  let thickness = cell_air(centre + 19.0).x - 0.5;
  let band = 1.0 - exp(-sheet * (1.0 + 0.54 * thickness) / max(way.y, 0.36));
  let grey = dot(top, vec3f(0.2126, 0.7152, 0.0722));
  let diffuse = mix(top, vec3f(grey), 0.34) * (0.78 - 0.11 * thickness) + frame.sun_color.rgb * select(0.053, 0.094, fine);
  // A high veil lies behind the towers. In rain the low sheet also
  // obscures their feet.
  let behind = radiance + through_air * mix(sky, diffuse, band);
  let sheet_first = mix(radiance + through_air * sky, diffuse, band);
  let sky_and_cloud = mix(sheet_first, behind, select(0.0, 1.0 - smoothstep(0.86, 1.0, amount), fine));
  let visible = smoothstep(0.015, 0.19, way.y) * smoothstep(0.0, 0.24, amount) * smoothstep(0.0, 80.0, base);
  // A distant ridge and the air behind it must meet at the same
  // horizon. A short view in rain extends this transition higher.
  let damp = smoothstep(0.00058, 0.00132, frame.more.y);
  let veiled = sheet * damp * (1.0 - smoothstep(0.12, 0.64, way.y));
  let weather = mix(sky_and_cloud, frame.horizon.rgb, veiled);
  return vec4f(mix(sky, weather, visible), mix(1.0, through_air * (1.0 - band), visible));
}
