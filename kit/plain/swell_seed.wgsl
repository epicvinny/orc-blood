// Keep one travelling amplitude at each signed frequency until the wind changes.
@group(0) @binding(1) var<storage, read_write> seeds: array<vec4f>;

fn fraction(n: u32) -> f32 {
  var x = n;
  x = (x ^ (x >> 16u)) * 0x7feb352du;
  x = (x ^ (x >> 15u)) * 0x846ca68bu;
  return (f32((x ^ (x >> 16u)) >> 8u) + 0.5) / 16777216.0;
}

// The same distribution as WindSea.share, in radians about the wind.
fn spread(theta: f32, ratio: f32) -> f32 {
  var b = 2.61 * pow(ratio, 1.3);
  if (ratio >= 0.95) { b = 2.28 * pow(ratio, -1.3); }
  if (ratio >= 1.6) { b = pow(10.0, -0.4 + 0.8393 * pow(ratio, -1.134)); }
  let beta = clamp(b * sea.wind.w, 0.25, 6.0);
  let e = exp(-2.0 * beta * abs(theta - TAU * round(theta / TAU)));
  let edge = exp(-TAU * beta);
  return 2.0 * beta * (1.0 + edge) * e / ((1.0 - edge) * (1.0 + e) * (1.0 + e));
}

fn seed_at(p: vec3u) -> vec4f {
  let m = mode(p);
  let rings = length(m);
  let band = sea.bands[p.z];
  if (rings == 0.0 || any(abs(m) == vec2f(f32(N / 2u)))) { return vec4f(0.0); }
  let wavelength = band.x / rings;
  if (wavelength <= band.y || wavelength >= band.w) { return vec4f(0.0); }
  // Give the next grid the remaining energy. The shared part fades in amplitude.
  var power = smoothstep(band.y, band.z, wavelength);
  if (p.z == 0u) {
    let lift = smoothstep(sea.wave.z, band.w, wavelength);
    power *= 1.0 - lift * lift;
  } else {
    power *= 1.0 - smoothstep(sea.bands[p.z - 1u].y, band.w, wavelength);
  }

  let k = TAU / wavelength;
  let pull = 0.000074 * k * k;
  let omega = sqrt(k * (9.81 + pull));
  let r = sea.wind.x / omega;
  let distance = (omega - sea.wind.x) / (sea.wind.x * select(0.07, 0.09, omega > sea.wind.x));
  let peak = exp(-1.25 * r * r * r * r + 1.1939 * exp(-0.5 * distance * distance));
  let energy = 0.5 * sea.wind.y * peak * (9.81 + 3.0 * pull) / ((9.81 + pull) * pow(omega, 4.0));
  let direction = spread(atan2(m.y, m.x) - sea.wind.z, 1.0 / r);
  // A cell spans 1/rings in both log wavelength and angle. Its opposite
  // contributes the conjugate, so each travelling wave carries half the power.
  let variance = power * energy * direction / (rings * rings);
  let key = index_of(p) + 0x9e3779b9u * u32(sea.wave.x);
  let amplitude = sqrt(-0.5 * variance * log(fraction(key * 2u + 1u)));
  return vec4f(amplitude * circle(TAU * fraction(key * 2u)), omega / TAU, k);
}

@compute @workgroup_size(8, 8)
fn cs(@builtin(global_invocation_id) p: vec3u) { seeds[index_of(p)] = seed_at(p); }
