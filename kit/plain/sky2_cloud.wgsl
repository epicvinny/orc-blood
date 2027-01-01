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
  var through_air = 1.0;
  var radiance = vec3f(0.0);
  for (var j = 0; j < CLOUD_STEPS; j++) {
    let h = (f32(j) + 0.5) / f32(CLOUD_STEPS);
    let q = centre + ray * (span * (h - 0.5));
    let side = 2.0 * h - 1.0;
    let cover = deck(q) - frame.horizon.w - 0.18 * side * side;
    if (cover < -0.16) { continue; }
    let billow = fold(q * 7.0, h * 2.0) - 0.5;
    let shape = cover + 0.19 * billow + 0.08 * (fold(q * 17.0, h * 5.0) - 0.5);
    let density = smoothstep(-0.08, 0.13, shape);
    if (density <= 0.0) { continue; }
    let ahead = deck(q + slope * (0.22 * (1.0 - h)));
    let shade = exp(-5.0 * max(ahead - frame.horizon.w + 0.09, 0.0) * (1.0 - h));
    let light = top * (0.52 + 0.40 * h) + warm * shade * (0.48 + 0.50 * h + 0.18 * billow);
    let taken = through_air * (1.0 - exp(-density * path * 9.0));
    radiance += taken * light;
    through_air -= taken;
    if (through_air < 0.015) { break; }
  }
  // In overcast weather light also crosses a high sheet of thin cloud.
  // Its optical path grows at grazing angles. Keep the same attenuation
  // for what is seen through it, including the disc of the sun.
  let sheet = 0.98 * smoothstep(0.58, 1.0, amount);
  // The high veil follows the broadest folds. Drifting in the same
  // coordinates keeps a thin overcast moving as slowly as its shadow.
  let thickness = cell_air(centre + 19.0).x - 0.5;
  let band = 1.0 - exp(-sheet * (1.0 + 0.54 * thickness) / max(way.y, 0.36));
  let grey = dot(top, vec3f(0.2126, 0.7152, 0.0722));
  let diffuse = mix(top, vec3f(grey), 0.34) * (0.78 - 0.11 * thickness) + frame.sun_color.rgb * 0.053;
  let sky_and_cloud = mix(radiance + through_air * sky, diffuse, band);
  let visible = smoothstep(0.015, 0.19, way.y) * smoothstep(0.0, 0.24, amount) * smoothstep(0.0, 80.0, base);
  // A distant ridge and the air behind it must meet at the same
  // horizon. A short view in rain extends this transition higher.
  let damp = smoothstep(0.00058, 0.00132, frame.more.y);
  let veiled = sheet * damp * (1.0 - smoothstep(0.12, 0.64, way.y));
  let weather = mix(sky_and_cloud, frame.horizon.rgb, veiled);
  return vec4f(mix(sky, weather, visible), mix(1.0, through_air * (1.0 - band), visible));
}
