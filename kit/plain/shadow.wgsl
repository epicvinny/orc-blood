// Contact hardening after Fernando (PCSS). Work in light-space metres. The four nearest
// depths give a continuous estimate of separation even as a thin caster crosses a texel.
fn shadow_gap(uv: vec2f, side: f32, layer: i32, depth: f32, metres: f32) -> f32 {
  let base = vec2i(floor(uv * side - 0.5));
  let d = vec4f(textureLoad(shadows, base + vec2i(0, 1), layer, 0),
                textureLoad(shadows, base + vec2i(1, 1), layer, 0),
                textureLoad(shadows, base + vec2i(1, 0), layer, 0),
                textureLoad(shadows, base, layer, 0));
  let gap = clamp((depth - d) * metres, vec4f(0.0), vec4f(30.0));
  let f = fract(uv * side - 0.5);
  return mix(mix(gap.w, gap.z, f.x), mix(gap.x, gap.y, f.x), f.y);
}

// A fixed pattern in the sun's plane. One hardware comparison already blends four texels.
// Tighten it at contact instead of pulling a foot's shadow away with a large bias.
// Return the gap too. A high branch leaves more sky open than a nearby wall.
fn outdoor_sample(k: Cascade, rel: vec3f, normal: vec3f, looks: i32) -> vec2f {
  let facing = dot(normal, sun.to_sun.xyz);
  let n = select(-normal, normal, facing >= 0.0);
  let slope = 1.0 - saturate(abs(facing));
  let p = rel + n * k.size.x * (0.26 + slope * 1.35);
  let uv = vec2f(dot(p, k.right.xyz) + k.right.w, dot(p, k.up.xyz) + k.up.w) * vec2f(0.5, -0.5) + 0.5;
  let depth = dot(p, k.depth.xyz) + k.depth.w - (0.00025 + k.size.x * 0.22) / k.size.y;
  let layer = i32(k.size.z);
  let light = textureSampleCompareLevel(shadows, shadow_sampler, uv, layer, depth);
  if (looks < 2) { return vec2f(light, 0.0); }
  let side = f32(textureDimensions(shadows).x);
  // If all four bilinear weights see sun the weighted gap is already zero.
  // Still filter the ring, so a thin neighbouring silhouette fades in.
  var gap = 0.0;
  if (light < 1.0) { gap = shadow_gap(uv, side, layer, depth, k.size.y); }
  // Angular radius of the sun. Bound the footprint near fine silhouettes.
  let radius = clamp(gap * 0.00465 / k.size.x, 0.55, 3.5);
  let step = radius / side;
  let a = vec2f(0.86, 0.34) * step;
  let b = vec2f(-a.y, a.x);
  // Bias away from the receiver plane at grazing angles, also on a wide penumbra.
  let z = depth - k.size.x * slope * radius / k.size.y;
  let pair = textureSampleCompareLevel(shadows, shadow_sampler, uv + a, layer, z)
           + textureSampleCompareLevel(shadows, shadow_sampler, uv - a, layer, z);
  if (looks < 4) { return vec2f(0.5 * light + 0.25 * pair, gap); }
  let ring = pair + textureSampleCompareLevel(shadows, shadow_sampler, uv + b, layer, z)
                  + textureSampleCompareLevel(shadows, shadow_sampler, uv - b, layer, z);
  let close = (2.0 * light + ring) / 6.0;
  if (looks < 8 || radius <= 0.8) { return vec2f(close, gap); }
  let c = 0.46 * (a + b);
  let d = vec2f(-c.y, c.x);
  let inner = textureSampleCompareLevel(shadows, shadow_sampler, uv + c, layer, z)
            + textureSampleCompareLevel(shadows, shadow_sampler, uv - c, layer, z)
            + textureSampleCompareLevel(shadows, shadow_sampler, uv + d, layer, z)
            + textureSampleCompareLevel(shadows, shadow_sampler, uv - d, layer, z);
  return vec2f(mix(close, (ring + inner + light) / 9.0, smoothstep(0.8, 1.4, radius)), gap);
}

// A shaft is finite in depth too. Fade out of either end on cliffs at a low sun.
fn shadow_share(k: Cascade, rel: vec3f) -> f32 {
  let x = dot(rel, k.right.xyz) + k.right.w;
  let y = dot(rel, k.up.xyz) + k.up.w;
  let z = dot(rel, k.depth.xyz) + k.depth.w;
  let side = 1.0 - smoothstep(0.84, 0.98, max(abs(x), abs(y)));
  return side * smoothstep(0.0003, 0.006, min(z, 1.0 - z));
}

// The bright part of a clear sky lies near the sun. Let a local caster hide
// some of it too. A distant ridge can hide the disc but leave that sky open.
// This starts at zero also for a back face that skipped its shadow lookup.
var<private> sky_blocked: f32;

fn sky_left(s: Surface) -> f32 {
  // Keep the reflection on metals and polished surfaces.
  let matt = smoothstep(0.25, 0.65, s.roughness) * (1.0 - s.metallic);
  return 1.0 - 0.84 * matt * sky_blocked;
}

fn sun_shadow_by(rel: vec3f, normal: vec3f, at: vec2f, samples: i32) -> f32 {
  sky_blocked = 0.0;
  if (sun.maps.x == 0.0) { return 1.0; }
  // A nearby object cannot throw a second silhouette inside mountain shade.
  var open = 1.0;
  let hill = sun.cascades[4];
  if (hill.size.y > 0.0) {
    let weight = shadow_share(hill, rel);
    if (weight > 0.0) {
      open = mix(1.0, outdoor_sample(hill, rel, normal, 1).x, weight);
      if (open == 0.0) { return 0.0; }
    }
  }
  var left = 1.0;
  var shade = 0.0;
  var cover = 0.0;
  for (var i = 0u; i < u32(sun.maps.x); i++) {
    let k = sun.cascades[i];
    let share = shadow_share(k, rel);
    if (share <= 0.0) { continue; }
    let looks = select(samples, min(2, samples), i >= 2u);
    let hit = outdoor_sample(k, rel, normal, looks);
    shade += left * share * hit.x;
    cover += left * share * (1.0 - hit.x) * (1.0 - 0.23 * smoothstep(2.0, 7.0, hit.y));
    left *= 1.0 - share;
    if (left == 0.0) { break; }
  }
  let day = smoothstep(0.20, 1.65, dot(sun.sun_light.rgb, vec3f(0.3, 0.5, 0.2)));
  let facing = smoothstep(0.0, 0.35, dot(normal, sun.to_sun.xyz));
  sky_blocked = cover * day * facing * (0.55 + 0.45 * saturate(normal.y)) * open;
  return min(shade + left, open);
}
