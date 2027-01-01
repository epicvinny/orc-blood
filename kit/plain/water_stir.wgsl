// Rings in the water, wakes and the foam that they leave, in two small maps round what the camera looks at: each ring is a square that is added to the others.
// The same rings as in kit/stir.blood. After a change: node kit/plain/make-shader.mjs

struct Ring {
  @builtin(position) at: vec4f,
  // metres from the middle of the ring
  @location(0) spot: vec2f,
  // how wide and how high it began, how old it is, and its foam
  @location(1) @interpolate(flat) ring: vec4f,
  // 1 for the inside of a boat: then `spot` goes from -1 to 1 along it and across
  @location(2) @interpolate(flat) hollow: f32,
}
// its middle in the map, -1 to 1, how much of the map a metre is, and 1 for the inside of a boat; then as above, or half the boat's length along x and z
// and half its width, too
@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) at: vec4f, @location(1) ring: vec4f) -> Ring {
  let corner = vec2f(select(-1.0, 1.0, i == 1u || i == 2u || i == 4u), select(-1.0, 1.0, i == 2u || i == 4u || i == 5u));
  if (at.w > 0.5) {
    let p = at.xy + (ring.xy * corner.y + ring.zw * corner.x) * at.z;
    return Ring(vec4f(p.x, -p.y, 0.0, 1.0), corner, ring, 1.0);
  }
  let spot = corner * reach(ring);
  let p = at.xy + spot * at.z;
  return Ring(vec4f(p.x, -p.y, 0.0, 1.0), spot, ring, 0.0);
}
fn fast(wide: f32) -> f32 { return sqrt(9.81 * 2.6 * wide / 6.2831853); }
fn front(r: vec4f) -> f32 { return r.x * 0.5 + 0.62 * fast(r.x) * r.z; }
fn broad(r: vec4f) -> f32 { return r.x * (0.9 + 0.7 * r.z); }
fn reach(r: vec4f) -> f32 { return max(front(r) + broad(r) * 2.6, r.x * 1.5 + 0.9); }

// How steep the water is along x and z, how high, and how white. Far below 0 in the last: here is a boat and no water.
@fragment fn fs(r: Ring) -> @location(0) vec4f {
  if (r.hollow > 0.5) { return vec4f(0.0, 0.0, 0.0, select(0.0, -50.0, abs(r.spot.x) < sqrt(max(1.0 - r.spot.y * r.spot.y, 0.0)))); }
  let far = length(r.spot);
  let k = 6.2831853 / (2.6 * r.ring.x);
  let off = (far - front(r.ring)) / broad(r.ring);
  let left = (1.0 - r.ring.z / 4.0) * exp(-r.ring.z / 1.15) * r.ring.x / (r.ring.x + front(r.ring));
  let much = select(0.0, r.ring.y * left * exp(-off * off), abs(off) <= 2.6);
  let turn = (far - fast(r.ring.x) * r.ring.z) * k;
  let steep = much * (-k * sin(turn) - 2.0 * off / broad(r.ring) * cos(turn));
  // foam spreads a little and goes out from its hem
  let wide = r.ring.x * 1.5 + 0.9 * (1.0 - exp(-r.ring.z * 2.0));
  let foam = r.ring.w * exp(-r.ring.z * 1.1) * smoothstep(wide, wide * 0.3, far);
  return vec4f(r.spot / max(far, 0.0001) * steep, much * cos(turn), foam);
}
