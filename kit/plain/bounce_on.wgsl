// Joint bilateral upsampling. Test the plane, too: accept a sloping floor and reject the shin next to it.
// With no matching neighbour leave the original light. This matters on the edges of a blade of grass.
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(at.xy);
  let z = metres(pixel);
  if (z >= 85.0) { return vec4f(0.0); }
  let surface = textureLoad(form, pixel, 0);
  let n = unpack_normal(surface.zw);
  let place = ray_at(pixel) * z;
  // Nearby cutouts can face either way. Share contact across their
  // different normals only when both depths agree.
  let radius = 0.018 + 0.006 * z;
  let thin = 0.45 * surface.y;
  let q = (at.xy - 1.5) / f32(light_step());
  let last = vec2i(textureDimensions(lit)) - 1;
  var sum = vec4f(0.0);
  var weight = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1);
    let tap = clamp(vec2i(floor(q)) + o, vec2i(0), last);
    let p = centre(tap);
    let depth = metres(p);
    let normal = unpack_normal(textureLoad(form, p, 0).zw);
    let plane = abs(dot(n, ray_at(p) * depth - place));
    let away = max(plane, abs(depth - z) * 0.14) / radius;
    let axis = 0.86 - 0.72 * abs(fract(q) - vec2f(o));
    let w = axis.x * axis.y * max(thin, saturate(1.4 * dot(normal, n))) * saturate(1.0 - away * away);
    sum += textureLoad(lit, tap, 0) * w;
    weight += w;
  }
  let light = sum / max(0.22, weight);
  // Standard straight alpha over linear light. Recover the additive term before the card multiplies it by alpha.
  let alpha = max(light.a, select(0.0, 0.0001, any(light.rgb > vec3f(0.0))));
  return vec4f(light.rgb / max(alpha, 0.0001), alpha);
}
