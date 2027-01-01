// Four clusters of the tetrahedron around a point. Their weights vary continuously across each face.
// Eight exact lamp evaluations at most, however many lights are in reach.
@group(3) @binding(0) var<storage, read> lamps: array<vec4f>;
@group(3) @binding(1) var broad_light: texture_2d<f32>;
@group(3) @binding(2) var broad_way: texture_2d<f32>;

fn lamps_here(place: vec3f, n: vec3f, cell: vec3i) -> vec3f {
  let at = vec2i(cell.x, cell.y * 24 + cell.z);
  let colour = textureLoad(broad_light, at, 0);
  let way = textureLoad(broad_way, at, 0);
  let total = max(dot(colour.rgb, vec3f(0.333333)), 0.00001);
  let towards = way.xyz / total;
  var given = colour.rgb * mix(0.25, saturate(dot(n, towards)), saturate(length(towards)));
  for (var k = 0; k < 2; k++) {
    let i = u32(select(colour.w, way.w, k != 0));
    if (i == 0u) { continue; }
    let lamp = lamps[2u * i - 1u];
    let d = lamp.xyz - place;
    let r2 = dot(d, d);
    if (r2 >= lamp.w * lamp.w) { continue; }
    let source = lamps[2u * i];
    let cosine = saturate(dot(n, d) * inverseSqrt(r2 + 0.001));
    let ratio = r2 / (lamp.w * lamp.w);
    let left = 1.0 - ratio * ratio;
    given += source.rgb * (cosine * left * left / (3.141593 * (r2 + source.w * source.w + 0.15)));
  }
  return given;
}

fn extra_lamps(point: vec3f, n: vec3f) -> vec3f {
  let place = point + (frame.eye.xyz - lamps[0].xyz);
  let q = place * 0.2 + vec3f(11.5, 5.5, 11.5);
  // One cell of overlap lets the field move five metres without a jump in brightness.
  let edge = vec3f(10.5, 4.5, 10.5) - abs(point) * 0.2;
  let share = smoothstep(0.0, 1.25, min(edge.x, min(edge.y, edge.z)));
  if (share <= 0.0) { return vec3f(0.0); }
  let c = vec3i(floor(q));
  let f = fract(q);
  let a = select(1, 0, f.x >= f.y);
  let b = select(0, 1, f.x >= f.y);
  let first = select(2, a, f[a] >= f.z);
  let last = select(b, 2, f[b] >= f.z);
  let middle = 3 - first - last;
  var one = vec3i(0);
  one[first] = 1;
  var two = vec3i(1);
  two[last] = 0;
  let sum = lamps_here(place, n, c) * (1.0 - f[first])
          + lamps_here(place, n, c + one) * (f[first] - f[middle])
          + lamps_here(place, n, c + two) * (f[middle] - f[last])
          + lamps_here(place, n, c + vec3i(1)) * f[last];
  return sum * (share / (1.0 + max(sum.r, max(sum.g, sum.b)) / 0.34));
}
