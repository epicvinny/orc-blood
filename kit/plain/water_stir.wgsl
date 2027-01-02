// Rings in the water, wakes and the foam that they leave, in two small maps round what the camera looks at: each ring is a square that is added to the others.
// The same rings as in kit/stir.blood. After a change: node kit/plain/make-shader.mjs

struct Ring {
  @builtin(position) at: vec4f,
  // metres from the middle of the ring
  @location(0) spot: vec2f,
  // how wide and how high it began, how old it is, and its foam
  @location(1) @interpolate(flat) ring: vec4f,
  // 1 for a hollow, minus the width for a bow wave, 0 for a ring.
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
  var spot = corner * 5.0;
  if (at.w == 0.0) { spot = corner * reach(ring); }
  let p = at.xy + spot * at.z;
  return Ring(vec4f(p.x, -p.y, 0.0, 1.0), spot, ring, at.w);
}
fn fast(wide: f32) -> f32 { return sqrt(9.81 * 2.6 * wide / 6.2831853); }
fn front(r: vec4f) -> f32 { return r.x * 0.5 + 0.62 * fast(r.x) * r.z; }
fn broad(r: vec4f) -> f32 { return r.x * (0.9 + 0.7 * r.z); }
fn reach(r: vec4f) -> f32 { return max(front(r) + broad(r) * 2.6, r.x * 1.5 + 0.9); }

fn inside_hull(spot: vec2f) -> f32 {
  return select(0.0, -50.0, dot(spot, spot) < 1.0);
}

// Pressure at the bow and the diverging waves from the shoulders.
// The latter are less than two centimetres high. The water below
// carries away the air torn off at the bow, even after a turn.
fn bow_wave(point: vec2f, width: f32, bow: vec4f) -> vec4f {
  let way = bow.xy;
  let arm = point * (2.0 / width);
  let along = dot(arm, way);
  let rr = dot(arm, arm);
  let lift = bow.z * exp(0.5 * (1.0 - rr)) * select(0.4, 1.0, along >= 0.0);
  let slope = (way - arm * along) * (2.0 * lift / width);
  let side = vec2f(-way.y, way.x);
  let across = dot(point, side);
  let sine = bow.w;
  let cosine = sqrt(max(0.0, 1.0 - sine * sine));
  let normal = way * sine + side * (sign(across) * cosine);
  let cross_ = (dot(point,normal) - 0.4 * width * cosine) / 0.11;
  let distance = length(point);
  let tail = smoothstep(0.18, 0.6, distance) * (1.0 - smoothstep(1.0, 5.0, distance));
  let crest = tail * exp(-cross_ * cross_) * smoothstep(-0.05, 0.2, abs(across));
  let wave = 0.12 * bow.z * crest;
  let collar = exp(-2.0 * (length(arm) - 1.15) * (length(arm) - 1.15)) * smoothstep(-1.0, 0.4, along);
  let foam = bow.z * (86.0 * collar + 28.0 * crest);
  return vec4f(slope - normal * (2.0 * cross_ * wave / 0.11), along * lift + wave, foam);
}

// How steep the water is along x and z, how high, and how white. Far below 0 in the last: here is a boat and no water.
@fragment fn fs(r: Ring) -> @location(0) vec4f {
  if (r.hollow > 0.5) { return vec4f(0.0, 0.0, 0.0, inside_hull(r.spot)); }
  if (r.hollow < 0.0) { return bow_wave(r.spot, -r.hollow, r.ring); }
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
