// Frozen opaque picture. The first hit uses the kit's own material pass. Walk up to two more
// surfaces, sampling the sun and local lights explicitly (Kajiya 1986, PBRT 4, ch. 13).
@group(2) @binding(2) var corners: texture_2d<u32>;
@group(2) @binding(3) var sheets: texture_2d_array<f32>;
@group(2) @binding(4) var wrap_sheet: sampler;
@group(2) @binding(5) var dome: texture_2d<f32>;
@group(2) @binding(6) var colors: texture_2d<f32>;
@group(2) @binding(7) var slopes: texture_2d<f32>;
@group(2) @binding(8) var emission: texture_2d<f32>;
@group(2) @binding(9) var planes: texture_2d<f32>;
@group(2) @binding(10) var depth: texture_depth_2d;
@group(2) @binding(11) var background: texture_2d<f32>;
@group(2) @binding(12) var<storage, read_write> means: array<vec4f>;

fn corner_at(i: u32) -> vec4u {
  return textureLoad(corners, vec2u(i % 4096u, i / 4096u), 0);
}
fn on_sheet(a: vec4u, b: vec4u, c: vec4u, uv: vec2f) -> vec4f {
  let st = unpack2x16float(a.x) * (1.0 - uv.x - uv.y) + unpack2x16float(b.x) * uv.x + unpack2x16float(c.x) * uv.y;
  return textureSampleLevel(sheets, wrap_sheet, st, i32(a.w & 65535u), 0.0);
}
fn covers(tri: RayTriangle, uv: vec2f) -> bool {
  let a = corner_at(tri.id);
  if ((a.w & 65536u) == 0u) { return true; }
  return on_sheet(a, corner_at(tri.pad), corner_at(tri.spare), uv).a >= f32(a.w >> 18u) / 8192.0;
}

var<private> state: u32;
fn random_part() -> f32 {
  // Xorshift32 (Marsaglia 2003). A pixel's sequence does not depend on scheduling.
  state ^= state << 13u;
  state ^= state >> 17u;
  state ^= state << 5u;
  return f32(state >> 8u) * (1.0 / 16777216.0);
}
fn around_axis(n: vec3f, z: f32) -> vec3f {
  let t = normalize(cross(n, select(vec3f(0,1,0), vec3f(1,0,0), abs(n.y) > 0.9)));
  let a = random_part() * 2.0 * PI;
  return n * z + (t * cos(a) + cross(n, t) * sin(a)) * sqrt(max(0.0, 1.0 - z*z));
}
fn outside_light(w: vec3f) -> vec3f {
  // The same octahedral sky as the mirrors. Its added sun would count the direct sample twice.
  let v = w.xz / dot(abs(w), vec3f(1));
  let st = select((1.0 - abs(v.yx)) * select(vec2f(-1), vec2f(1), v >= vec2f(0)), v, w.y >= 0.0);
  let env = textureSampleLevel(dome, wrap_sheet, st * 0.5 + 0.5, 0.0).rgb;
  let facing = dot(w, sun.to_sun.xyz);
  let added = sun.sun_light.rgb / PI * (3.5 * smoothstep(0.93, 0.975, facing) + 0.5 * smoothstep(0.55, 0.95, facing));
  return max(vec3f(0), env - added * (1.0 - frame.sky.w) * smoothstep(-0.03, 0.015, w.y));
}

fn away(p: vec3f, flat: vec3f, ray: vec3f) -> vec3f {
  return p + select(-flat, flat, dot(ray, flat) >= 0.0) * max(0.001, length(p) * 0.000002);
}
fn direct_at(s: Surface, p: vec3f, v: vec3f, flat: vec3f, leaf: bool) -> vec3f {
  var result = vec3f(0);
  let sunlight = sun.sun_light.rgb * cloud_shade(p);
  if (any(sunlight > vec3f(0)) && (leaf || dot(s.normal, sun.to_sun.xyz) > -0.005)) {
    let w = around_axis(sun.to_sun.xyz, 1.0 - random_part() * 0.0000108);
    if (!obstructed(away(p, flat, w), w, 0.001, 100000.0).found) {
      result += direct_light(s, v, w, sunlight);
      // The thin side of a spray takes part of the sun through the leaf, as in map_light.
      if (leaf) {
        let through = 0.55 * saturate(-dot(s.normal, w)) + 0.75 * pow(saturate(-dot(v, w)), 5.0);
        result += s.albedo * vec3f(0.88, 1.0, 0.90) * sunlight * (through / PI);
      }
    }
  }
  for (var i = 0u; i < u32(frame.nebula.w); i++) {
    let lamp = frame.lamps[2u * i];
    let light = frame.lamps[2u * i + 1u];
    let delta = lamp.xyz - p;
    let r = length(delta);
    if (r >= lamp.w || r < 0.001 || dot(delta, s.normal) <= 0.0) { continue; }
    let w = delta / r;
    if (!obstructed(away(p, flat, w), w, 0.001, r - 0.001).found) {
      let left = 1.0 - pow(r / lamp.w, 4.0);
      result += direct_light(s, v, w, light.rgb * (left * left / (r*r + light.w*light.w + 0.15)));
    }
  }
  return result;
}

fn path_light(start: vec3f, first: Surface, eye: vec3f, plane: vec4f) -> vec3f {
  var flat = normalize(plane.xyz);
  var leaf = plane.w > 0.5;
  var s = first;
  var p = start;
  var v = eye;
  var weight = vec3f(1);
  var sum = vec3f(0);
  for (var bounce = 0; bounce < 3; bounce++) {
    sum += weight * direct_at(s, p, v, flat, leaf);
    // Sample either the cosine hemisphere or the GGX half vector. Divide by the mixture density.
    let chance = mix(0.18, 0.95, s.metallic);
    let a2 = max(pow(s.roughness, 4.0), 0.000004);
    let u = random_part();
    var w: vec3f;
    if (random_part() < chance) {
      let half_way = around_axis(s.normal, sqrt((1.0-u) / (1.0 + (a2-1.0)*u)));
      if (dot(half_way, v) <= 0.0) { break; }
      w = reflect(-v, half_way);
    } else { w = around_axis(s.normal, sqrt(u)); }
    let cosine = dot(s.normal, w);
    if (cosine <= 0.0) { break; }
    let h = normalize(w + v);
    let nh = saturate(dot(s.normal, h));
    let d = nh * nh * (a2 - 1.0) + 1.0;
    let pdf = mix(cosine / PI, a2 * nh / (PI * d * d * max(4.0 * dot(h,v), 1e-6)), chance);
    weight *= direct_light(s, v, w, vec3f(1)) / max(pdf, 1e-7);
    p = away(p, flat, w);
    let hit = ray_hit(p, w, 0.001, 100000.0);
    if (!hit.found) { sum += weight * outside_light(w); break; }
    if (bounce == 2) { break; }
    let t = ray_faces[hit.id];
    let a = corner_at(t.id);
    let b = corner_at(t.pad);
    let c = corner_at(t.spare);
    let tint = unpack4x8unorm(a.y) * (1.0 - hit.uv.x - hit.uv.y) + unpack4x8unorm(b.y) * hit.uv.x + unpack4x8unorm(c.y) * hit.uv.y;
    let base = on_sheet(a,b,c,hit.uv).rgb * tint.rgb;
    let n = normalize(cross(t.b - t.a, t.c - t.a));
    v = -w;
    s = Surface(base, max(tint.w, 0.045), unpack4x8unorm(a.z).w, select(-n, n, dot(v,n) > 0.0), 1.0, 0.0);
    sum += weight * unpack4x8unorm(a.z).rgb * 8.0;
    p += w * hit.t;
    flat = n;
    leaf = (a.w & 131072u) != 0u;
  }
  return sum;
}

@vertex fn screen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn gather(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(at.xy);
  // The frame's axes stay still when the projection moves by a fraction of a pixel.
  // Project the optical axis to recover that shift in clip space before unprojecting.
  let centre = frame.matrix * vec4f(frame.ahead.xyz, 0.0);
  let coord = at.xy * frame.size.zw * 2.0 - 1.0 - centre.xy * vec2f(1.0, -1.0);
  let way = frame.ahead.xyz + coord.x * frame.right.xyz - coord.y * frame.up.xyz;
  let depth_at = textureLoad(depth, pixel, 0);
  let p = way * (frame.matrix[3].z / max(depth_at, 1e-8));
  // Derivatives of the triangle stay on it even at its edge. Neighbouring depth samples
  // can sit on an entirely different surface and would put the ray on the wrong side.
  let plane = textureLoad(planes, pixel, 0);
  let own = textureLoad(emission, pixel, 0);
  if (own.w == 0.0 || depth_at == 0.0) { return textureLoad(background, pixel, 0); }
  let paint = textureLoad(colors, pixel, 0);
  let normal = textureLoad(slopes, pixel, 0);
  let v = -normalize(way);
  let n = normalize(normal.xyz);
  let s = Surface(paint.rgb, paint.a, saturate(normal.w), n, 1.0, 0.0);
  let i = u32(at.y) * u32(frame.size.x) + u32(at.x);
  // One buffer per strip. Even the last, shorter strip wraps once without aliasing.
  // Keep the random sequence tied to the full picture, independent of the split.
  let address = i % arrayLength(&means);
  let old = means[address];
  state = ((i+1u)*0x9e3779b9u) ^ ((u32(old.w)+1u)*0x85ebca6bu);
  state = ((state ^ (state >> 16u))*0x7feb352du) | 1u;
  let color = own.rgb + path_light(p, s, v, plane);
  let average = old.rgb + (color - old.rgb) / (old.w + 1.0);
  means[address] = vec4f(average, old.w + 1.0);
  return vec4f(min(in_haze(average, p), vec3f(20000)), 1.0);
}
