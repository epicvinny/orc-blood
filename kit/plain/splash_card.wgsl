// A cell holds the response to light first_uv the six directions in its
// own frame. The second picture also keeps small glints out of the matte.
@group(2) @binding(0) var solids: texture_depth_2d;
@group(3) @binding(0) var upper: texture_2d<f32>;
@group(3) @binding(1) var lower: texture_2d<f32>;
@group(3) @binding(2) var travel: texture_2d<f32>;
@group(3) @binding(3) var smooth_card: sampler;

struct Card {
  @builtin(position) pixel: vec4f,
  @location(0) place: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) cell: vec4f,
  @location(3) @interpolate(flat) size: vec4f,
  @location(4) @interpolate(flat) fade: vec4f,
  @location(5) @interpolate(flat) right: vec3f,
}

@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) anchor: vec4f, @location(1) shape: vec4f,
              @location(2) rect: vec4f, @location(3) strip: vec4f, @location(4) fade: vec4f) -> Card {
  let uv = vec2f(f32(i == 1u || i == 2u || i == 4u), f32(i == 2u || i == 4u || i == 5u));
  let right = normalize(vec3f(frame.right.x, 0.0, frame.right.z)) * sign(shape.x);
  let place = anchor.xyz + right * ((uv.x - shape.z) * abs(shape.x)) + vec3f(0.0, (shape.w - uv.y) * shape.y, 0.0);
  let first = floor(anchor.w);
  let next = min(first + 1.0, strip.y - 1.0);
  let dims = vec2f(textureDimensions(upper));
  let size = rect.zw / dims;
  let a = rect.xy / dims + vec2f(first % strip.x, floor(first / strip.x)) * size;
  let b = rect.xy / dims + vec2f(next % strip.x, floor(next / strip.x)) * size;
  return Card(frame.matrix * vec4f(place, 1.0), place, uv, vec4f(a, b), vec4f(size, strip.z, fract(anchor.w)), fade, right);
}

fn six(d: vec3f, right: vec3f, front: vec3f, a: vec4f, b: vec4f) -> f32 {
  let l = vec3f(dot(d, right), d.y, dot(d, front));
  return dot(l * l, select(vec3f(a.y, b.x, b.z), vec3f(a.x, a.z, b.y), l > vec3f(0.0)));
}

@fragment fn fs(c: Card) -> @location(0) vec4f {
  let there = frame.matrix[3].z / max(textureLoad(solids, vec2i(c.pixel.xy), 0), 0.0000001);
  let room = min(there - dot(c.place, frame.ahead.xyz), c.place.y - c.fade.x);
  if (room <= 0.0) { discard; }
  let cell = c.size.xy;
  let edge = vec2f(0.5) / (vec2f(textureDimensions(travel)) * cell);
  let t = c.size.w;
  let at = c.cell.xy + clamp(c.uv, edge, 1.0 - edge) * cell;
  let flow = (textureSampleLevel(travel, smooth_card, at, 0.0).rg * 2.0 - 1.0) * c.size.z;
  let first_uv = c.cell.xy + clamp(c.uv - t * flow, edge, 1.0 - edge) * cell;
  let to = c.cell.zw + clamp(c.uv + (1.0 - t) * flow, edge, 1.0 - edge) * cell;
  let first = textureSampleLevel(upper, smooth_card, first_uv, 0.0);
  let last = textureSampleLevel(upper, smooth_card, to, 0.0);
  let alpha = mix(first.a, last.a, t);
  if (alpha < 0.008) { discard; }
  let part = last.a * t / alpha;
  let a = mix(first, last, part);
  var b = mix(textureSampleLevel(lower, smooth_card, first_uv, 0.0), textureSampleLevel(lower, smooth_card, to, 0.0), part);
  b.z *= c.fade.w;
  let front = normalize(vec3f(-frame.ahead.x, 0.0, -frame.ahead.z));
  let direct = six(sun.to_sun.xyz, c.right, front, a, b);
  let sky = ambient_from(vec3f(0.0, 1.0, 0.0)) * (0.26 + 0.91 * a.z);
  let sunlit = sun.sun_light.rgb * cloud_shade(c.place);
  var lit = sky + sunlit * (direct / PI + b.a * 1.45);
  for (var i = 0u; i < u32(frame.nebula.w); i++) {
    let lamp = frame.lamps[2u * i];
    let d = lamp.xyz - c.place;
    let dd = dot(d, d);
    if (dd >= lamp.w * lamp.w) { continue; }
    let strength = 1.0 - dd / (lamp.w * lamp.w);
    let f = six(d * inverseSqrt(max(dd, 0.00001)), c.right, front, a, b);
    lit += frame.lamps[2u * i + 1u].rgb * (f * strength * strength / (PI * (dd + 0.16)));
  }
  return vec4f(in_haze(lit, c.place), saturate(alpha * c.fade.z) * smoothstep(0.0, c.fade.y, room));
}
