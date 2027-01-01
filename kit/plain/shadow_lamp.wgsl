// One face of a cube is a page in the depth array. Stay in the margin of the face
// also at a corner. No pixel noise or brightness enters the sample positions.
fn lamp_shadow(i: u32, place: vec3f, n: vec3f, turn: f32) -> f32 {
  // part: lamp shadow sampling => return 1.0;
  let how = frame.lamp_shades[i];
  if (how.x < 0.0 || turn < 0.0) { return 1.0; }
  let raw = place - frame.lamps[2u * i].xyz;
  let side = f32(textureDimensions(lamp_maps).x);
  let slope = 1.0 - saturate(dot(n, -raw) / max(length(raw), 0.0001));
  let p = raw + n * (length(raw) / side) * (0.65 + 2.8 * slope);
  let a = abs(p);
  var q: vec3f;
  var face: i32;
  if (a.x >= a.y && a.x >= a.z) { q = vec3f(p.z, p.y, a.x); face = select(0, 1, p.x < 0.0); }
  else if (a.y >= a.z) { q = vec3f(p.x, p.z, a.y); face = select(2, 3, p.y < 0.0); }
  else { q = vec3f(p.x, p.y, a.z); face = select(4, 5, p.z < 0.0); }
  let layer = i32(how.x) + face;
  let z = how.y + how.z / max(q.z * (1.0 - 0.7 / side) - 0.001, 0.0001);
  if (z <= 0.0 || z >= 1.0) { return 1.0; }
  let uv = q.xy / q.z * LAMP_NARROW * vec2f(0.5, -0.5) + 0.5;
  let centre = textureSampleCompareLevel(lamp_maps, lamp_look, uv, layer, z);
  if (how.w <= 1.0) { return centre; }
  // Recover the blocker distance from perspective depth. A footprint in texels
  // depends on its separation from the receiver and the light's apparent size.
  let base = vec2i(floor(uv * side - 0.5));
  let depths = vec4f(textureLoad(lamp_maps, base + vec2i(0, 1), layer, 0),
                     textureLoad(lamp_maps, base + vec2i(1, 1), layer, 0),
                     textureLoad(lamp_maps, base + vec2i(1, 0), layer, 0),
                     textureLoad(lamp_maps, base, layer, 0));
  let blockers = how.z / (depths - how.y);
  let ratio = clamp((q.z - blockers) / max(blockers, vec4f(0.001)), vec4f(0.0), vec4f(2.0));
  let f = fract(uv * side - 0.5);
  let separation = mix(mix(ratio.w, ratio.z, f.x), mix(ratio.x, ratio.y, f.x), f.y);
  let radius = clamp(0.55 + 0.036 * separation * side / q.z, 0.55, min(3.3, side * 0.015 - 0.6));
  let x = vec2f(radius / side, 0.0);
  let y = x.yx;
  let pair = textureSampleCompareLevel(lamp_maps, lamp_look, uv + x, layer, z)
           + textureSampleCompareLevel(lamp_maps, lamp_look, uv - x, layer, z);
  let cross_ = pair + textureSampleCompareLevel(lamp_maps, lamp_look, uv + y, layer, z)
                    + textureSampleCompareLevel(lamp_maps, lamp_look, uv - y, layer, z);
  let close = (cross_ + 2.0 * centre) / 6.0;
  if (how.w < 8.0 || radius < 1.0) { return close; }
  let a1 = (x + y) * 0.52;
  let a2 = (x - y) * 0.52;
  let inner = textureSampleCompareLevel(lamp_maps, lamp_look, uv + a1, layer, z)
            + textureSampleCompareLevel(lamp_maps, lamp_look, uv - a1, layer, z)
            + textureSampleCompareLevel(lamp_maps, lamp_look, uv + a2, layer, z)
            + textureSampleCompareLevel(lamp_maps, lamp_look, uv - a2, layer, z);
  return mix(close, (cross_ + centre + inner) / 9.0, smoothstep(1.0, 1.5, radius));
  // end: lamp shadow sampling
}
