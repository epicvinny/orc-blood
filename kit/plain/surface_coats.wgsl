// Up to three ordered finishes. Coat light uses Schlick's Fresnel approximation and
// an isotropic GGX lobe (Walter et al.). The base still sees every lamp and shadow.
struct FinishLayer { type_: vec4f, tint: vec4f, site: vec4f, fine: vec4f }
@group(2) @binding(5) var<uniform> finishes: array<FinishLayer, 3>;
struct FinishLight { coat: f32, rough: f32, sheen: f32, through: f32 }

fn finish_base(p: Point, dx: vec2f, dy: vec2f, right: vec3f, down: vec3f) -> vec2f {
  let depth = finishes[0].fine.y;
  if (TILED_FINISH || FINISH_DETAIL < 2u || depth <= 0.0 || length(p.place) > 6.0) { return p.uv; }
  let eye = normalize(-p.place);
  let n = normalize(p.normal);
  let facing = dot(n, eye);
  let plane = cross(right, down);
  let area = dot(plane, n);
  if (abs(area) < 1e-12 || facing < 0.14) { return p.uv; }
  // Project onto the actual tangent frame, including mirrored islands.
  let tangent = (dx * dot(cross(down, n), eye) + dy * dot(cross(n, right), eye)) / area;
  let ray = tangent * depth / max(0.3, facing) * smoothstep(0.14, 0.45, facing)
          * (1.0 - smoothstep(2.0, 6.0, length(p.place)));
  let height = textureSampleGrad(surface_picture, pictures, p.uv, dx, dy).r;
  let top = textureSampleGrad(surface_picture, pictures, p.uv + ray * (height - 0.5), dx, dy).r;
  return p.uv + ray * (0.5 * (height + top) - 0.5);
}

// A triangular lattice of translated examples, following Heitz and Neyret (2018).
// Derivatives belong to the unwrapped tile. The same shifts drive colour and relief.
struct Example { offsets: array<vec2f, 3>, weights: vec3f }
fn examples(uv: vec2f) -> Example {
  let skew = vec2f(uv.x - uv.y * 0.57735027, uv.y * 1.15470054);
  let cell = floor(skew);
  let f = fract(skew);
  let a = 1.0 - f.x - f.y;
  let diagonal = cell + select(vec2f(1.0), vec2f(0.0), a >= 0.0);
  let weights = select(vec3f(-a, 1.0 - f.y, 1.0 - f.x), vec3f(a, f.x, f.y), a >= 0.0);
  let squared = weights * weights;
  return Example(array<vec2f, 3>(three(vec3i(vec2i(diagonal), 7)).xy,
    three(vec3i(vec2i(cell) + vec2i(1, 0), 7)).xy, three(vec3i(vec2i(cell) + vec2i(0, 1), 7)).xy),
    squared / dot(squared, vec3f(1.0)));
}

fn finer(s: ptr<function, Surface>, p: Point, dx: vec2f, dy: vec2f, across: vec3f, down: vec3f) {
  let rate = finishes[0].fine.x;
  let fine = 1.0 - smoothstep(0.006, 0.045, rate * max(length(dx), length(dy)));
  if (rate < 1.0 || fine <= 0.0 || FINISH_DETAIL == 0u) { return; }
  let uv = p.uv * rate;
  let e = examples(uv);
  var color = vec3f(0.0);
  var tilt = vec2f(0.0);
  let count = select(1u, 3u, FINISH_DETAIL == 2u);
  for (var k = 0u; k < count; k++) {
    let at = uv + select(vec2f(0.0), e.offsets[k], count == 3u);
    let weight = select(1.0, e.weights[k], count == 3u);
    color += weight * textureSampleGrad(color_picture, pictures, at, dx * rate, dy * rate).rgb;
    tilt += weight * (textureSampleGrad(normal_picture, pictures, at, dx * rate, dy * rate).xy * 2.0 - 1.0);
  }
  let normal = (*s).normal;
  let u = across * dy.y - down * dx.y;
  let v = across * dy.x - down * dx.x;
  let m = max(1e-10, max(length(u), length(v)));
  (*s).normal = normalize(normal + (u * tilt.x + v * tilt.y) * (0.32 * fine / m) * sign(dx.x * dy.y - dx.y * dy.x));
  // A ratio keeps the mean pigment instead of multiplying two dark albedos together.
  let grain = clamp((color + 0.03) / ((*s).albedo + 0.03), vec3f(0.55), vec3f(1.65));
  (*s).albedo *= mix(vec3f(1.0), grain, fine * 0.27);
}

fn dress(s: ptr<function, Surface>, p: Point, data: vec4f, dx: vec2f, dy: vec2f, across: vec3f, down: vec3f, footprint: f32) -> FinishLight {
  var light = FinishLight(0.0, 0.0, 0.0, 0.0);
  if (finishes[0].type_.x == 0.0 || p.surface.y < 0.0) { return light; }
  // part: texture grain =>
  if (!TILED_FINISH) { finer(s, p, dx, dy, across, down); }
  // end: texture grain
  if (finishes[0].type_.x == 10.0 && finishes[1].type_.x == 0.0) { return light; }
  let local = p.within;
  let world = p.place + sun.eye.xyz;
  let close = 1.0 - smoothstep(0.003, 0.038, footprint);
  let grain = cloudy(local * 2.9);
  var fibre = vec3f(0.0);
  if (close > 0.0 && FINISH_DETAIL > 0u) {
    let f = local * 37.0;
    fibre = vec3f(cloudy(f), cloudy(f + 19.0), cloudy(f + 71.0)) - 0.5;
  }
  let up = normalize(p.normal).y;
  for (var i = 0u; i < 3u; i++) {
    let l = finishes[i];
    let kind = u32(l.type_.x);
    if (kind == 0u) { break; }
    let slope = mix(1.0, smoothstep(-0.2, 0.75, up * sign(l.site.x)), abs(l.site.x));
    let height = select(1.0, smoothstep(-0.5, 0.5, (world.y - l.site.y) * l.site.z), l.site.z != 0.0);
    let low = mix(1.0, 1.0 - smoothstep(0.30, 0.99, data.r), l.site.w);
    let mask = mix(1.0, data.a, l.tint.a);
    var amount = l.type_.y * slope * height * low * mask;
    if (kind == 1u || kind == 2u || kind == 4u || kind == 5u) {
      amount *= smoothstep(0.04, 0.69, grain + amount * 0.52 + 0.10 * fibre.x - 0.23);
    }
    if (kind == 9u) { amount *= smoothstep(0.2, 0.8, (*s).metallic); }
    if (kind == 7u) { amount *= 1.0 - smoothstep(0.10, 0.65, (*s).metallic); }
    if (amount <= 0.0) { continue; }
    // Dye can soak into the base under a clear finish without hiding its reflection.
    if (kind == 11u) {
      (*s).albedo *= mix(vec3f(1.0), l.tint.rgb, amount);
      continue;
    }
    light.coat *= 1.0 - amount;
    light.sheen *= 1.0 - amount;
    light.through *= 1.0 - amount;
    let base = (*s).albedo;
    var grain_normal = fibre;
    var color = base;
    var rough = 0.85;
    var slope_ = 0.12;
    var metal = 0.0;
    switch kind {
      case 1u: {
        color = vec3f(0.052, 0.103, 0.064) * (0.52 + grain + fibre.z * 0.4);
        light.through += 0.22 * amount;
        slope_ = 0.39;
        rough = 0.95;
      }
      case 2u: { color = vec3f(0.24, 0.21, 0.18) * (0.8 + grain * 0.35); }
      case 3u, 6u: {
        // A transparent upper interface darkens or tints the substrate and adds its own reflection.
        color *= select(1.0, 0.63, kind == 3u);
        light.coat += amount;
        light.rough = select(select(0.19, 0.095, kind == 3u), l.type_.z, l.type_.z >= 0.0);
        (*s).albedo = mix(base, color * l.tint.rgb, amount);
        (*s).normal = normalize(mix((*s).normal, normalize(p.normal), amount * 0.30 * l.type_.w));
        continue;
      }
      case 4u: { color = vec3f(0.19, 0.057, 0.022) * (0.48 + grain); slope_ = 0.33; }
      case 5u: { color = vec3f(0.74, 0.81, 0.87) * (0.93 + grain * 0.12); rough = 0.78; }
      case 7u: { light.sheen += amount; slope_ = 0.17; rough = 0.89; }
      case 8u: { light.through += amount; rough = 0.76; }
      case 9u: {
        // Only the metal takes the linked highlights. The footprint limits their frequency.
        let weave = sin(local.x * 410.0) * cos(local.y * 585.0);
        let distinct = 1.0 - smoothstep(0.002, 0.008, footprint);
        color *= 1.0 + 0.23 * weave * distinct;
        grain_normal += vec3f(weave * distinct, 0.0, 0.0);
        metal = 0.94;
        rough = mix(0.51, 0.33, distinct);
      }
      default: { metal = (*s).metallic; rough = (*s).roughness; }
    }
    (*s).albedo = mix(base, color * l.tint.rgb, amount);
    (*s).roughness = mix((*s).roughness, max(0.045, select(rough, l.type_.z, l.type_.z >= 0.0)), amount);
    (*s).metallic = mix((*s).metallic, metal, amount);
    let lean = p.side_x * grain_normal.x + p.side_y * grain_normal.y + p.side_z * grain_normal.z;
    (*s).normal = normalize((*s).normal + lean * slope_ * close * amount * l.type_.w);
  }
  return light;
}

fn finish_light(color: vec3f, l: FinishLight, s: Surface, view: vec3f, shade: f32) -> vec3f {
  if (l.coat + l.sheen + l.through <= 0.0) { return color; }
  let facing = saturate(dot(s.normal, view));
  let grazing = pow(1.0 - facing, 5.0);
  let light = sun.sun_light.rgb * shade;
  var result = color + l.sheen * s.albedo * frame.sky.rgb * grazing * (0.55 * s.occlusion);
  let thin = l.through + 0.28 * l.sheen * grazing;
  if (thin > 0.0) { result += thin * through_leaf(s, view, s.normal, shade); }
  if (l.coat > 0.0) {
    var clear = s;
    clear.albedo = vec3f(0.0);
    clear.metallic = 0.0;
    clear.roughness = max(0.07, l.rough);
    let fresnel = 0.04 + 0.96 * grazing;
    let half_ = normalize(view + sun.to_sun.xyz + vec3f(0.0, 0.00001, 0.0));
    let h = saturate(dot(half_, s.normal));
    let a2 = pow(clear.roughness, 4.0);
    let d = h * h * (a2 - 1.0) + 1.0;
    let shine = min(4.0, 0.04 * a2 / (PI * d * d * 4.0 * max(0.12, facing)));
    let coat = from_everywhere(clear, view) + light * (shine * smoothstep(0.0, 0.2, dot(s.normal, sun.to_sun.xyz)));
    result = result * (1.0 - fresnel * l.coat) + coat * l.coat;
  }
  return result;
}
