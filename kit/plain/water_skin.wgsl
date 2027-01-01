// The short waves, from seven metres down to five centimetres, in four pictures that go on without a seam at their edges. Each is a sum of waves that fit
// into it a whole number of times, and each wave runs at its own speed. After a change: node kit/plain/make-shader.mjs

// how often it goes into the picture along x and z, where in its turn it is, and how steep it is
@group(0) @binding(0) var<uniform> ripples: array<vec4f, 384>;

struct Spot {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> Spot {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Spot(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
fn steep(layer: u32, uv: vec2f) -> vec4f {
  var out = vec4f(0.0);
  for (var i = layer * 96u; i < layer * 96u + 96u; i++) {
    let r = ripples[i];
    let t = dot(r.xy, uv) + r.z;
    let a = (t - round(t)) * 6.2831853;
    // their crests are sharper than their troughs, too
    out += vec4f(-normalize(r.xy + vec2f(0.0001, 0.0)) * r.w * sin(a), r.w * cos(a), 0.0);
  }
  return vec4f(out.xy * (1.0 + clamp(out.z, -0.5, 1.0)), out.z, 0.0);
}
struct Skins {
  @location(0) a: vec4f,
  @location(1) b: vec4f,
  @location(2) c: vec4f,
  @location(3) d: vec4f,
}
@fragment fn fs(s: Spot) -> Skins { return Skins(steep(0u, s.uv), steep(1u, s.uv), steep(2u, s.uv), steep(3u, s.uv)); }
