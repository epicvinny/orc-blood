@group(2) @binding(14) var caps: texture_2d_array<f32>;

// Read fresh white and fading lace at the same place on the moving water.
// Both answers straddle the present moment by exactly one fixed step.
fn white_at(rest: vec2f) -> vec2f {
  let age = water.caps[2];
  if (age.w == 0.0) { return vec2f(0.0); }
  var foam = vec2f(0.0);
  var part = 1.0;
  for (var i = 0u; i < 2u; i++) {
    let grid = water.caps[i];
    let q = (rest - grid.xy) * grid.z;
    let share = part * (1.0 - smoothstep(0.32, 0.48, max(abs(q.x), abs(q.y))));
    if (share > 0.0) {
      let amounts = textureSampleLevel(caps, soft_, q + 0.5, i32(grid.w), 0.0);
      foam += share * mix(amounts.zw, amounts.xy, age.x) * age.yz;
      part -= share;
    }
  }
  return foam + vec2f(0.0, part * water.foam.x);
}

// The sheet of the sea. Behind water_light.wgsl. After a change: node kit/plain/make-shader.mjs

struct Sheet {
  @builtin(position) at: vec4f,
  // where this water would be at rest, and where it is
  @location(0) rest: vec2f,
  @location(1) place: vec3f,
  // the seconds to the shore, how these grow along x and z, and how much of their height the open waves have left here
  @location(2) shore: vec4f,
  // where it was in the last picture
  @location(3) old: vec4f,
  // Gust strength, unresolved slope variance, sunlight past the land and past the clouds.
  @location(4) breeze: vec4f,
  // The tilt of a group of waves, still visible beyond the last slope map.
  @location(5) swell: vec2f,
  @location(6) variance: vec2f,
}

// The same places on the periodic grids are sampled for lift and tilt.
// A wave too short for a triangle still affects a pixel's reflection.
fn small_lift(rest: vec2f, cell: f32) -> vec3f {
  var by = vec3f(0.0);
  for (var i = 0u; i < 2u; i++) {
    let grid = water.skins[i];
    let seen = 1.0 - smoothstep(0.016, 0.039, cell * grid.x);
    if (seen <= 0.0 || grid.x == 0.0) { break; }
    let uv = rest * grid.x + grid.zw + vec2f(0.5 * grid.x / grid.y);
    by += textureSampleLevel(shifts, repeated, uv, i + 4u, 0.0).xyz * seen;
  }
  // The rules have no short waves. Bound even an exceptional superposition.
  let limit = mix(0.019, 0.049, smoothstep(8.0, 20.0, length(water.wind.xy)));
  return by * min(1.0, limit / max(0.00001, length(by)));
}

// Rows round the camera, the farthest first, so that a near crest is laid over what is behind it.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Sheet {
  let row = water.rows[min(strip * 4u + v % 5u, u32(water.sheet.w))];
  let angle = water.sheet.x + water.sheet.y * min(f32(v / 5u), water.sheet.z);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let under = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let part = 1.0 - exp(-max(water.foam.z - under.x, 0.0) * water.foam.w);
  let span = max(row.y, row.x * water.sheet.y);
  let lift = lifted(rest, u32(row.z), span);
  let moved = (lift.by + small_lift(rest, span)) * part;
  let ring = stirred(rest + moved.xz);
  let local = live_at(rest + sun.eye.xz);
  let curve = dot(rest, rest) / 12742000.0;
  let place = vec3f(rest.x + moved.x, water.rest.x + moved.y + surf_at(under.y, rest + sun.eye.xz).x + ring.z + local.rise * local.share - curve, rest.y + moved.z);
  let world = rest + sun.eye.xz;
  // gusts come over the water in patches: where one touches it the ripples stand up, and between them it lies smooth
  let gone = water.wind.xy * water.rest.w;
  let wide = textureSampleLevel(lace, repeated, (world - gone * 0.42) / 537.0, 0.0).ba;
  let wind = water.wind.xy / max(0.01, length(water.wind.xy));
  let across = vec2f(-wind.y, wind.x);
  // A patch of wind outruns the swell. Bend its long streaks by that
  // slower motion so they part and join instead of repeating abreast.
  let stretch = world - wind * (0.4 * water.rest.w);
  let long = vec2f(dot(stretch, wind), dot(stretch, across));
  let lanes = textureSampleLevel(lace, repeated, (long + (wide - 0.5) * vec2f(28.0, 9.0)) / vec2f(183.0, 29.0), 1.0).ba;
  let group = textureSampleLevel(lace, repeated, (world - gone * 0.31).yx / 164.0 + wide * 0.09, 0.0).ba;
  // At the horizon even a row of the mesh can span many streaks.
  // Slicks drift more slowly than the patches. Strong wind tears them apart.
  let strength = length(water.wind.xy);
  let fetch = smoothstep(3.0, 19.0, under.y);
  let slick = smoothstep(0.47, 0.72, lanes.x * 0.72 + lanes.y * 0.28)
              * (1.0 - smoothstep(5.0, 14.0, strength)) * fetch * (1.0 - smoothstep(0.8, 4.0, span));
  let blowing = smoothstep(0.26, 0.75, wide.x * 0.62 + group.x * 0.38);
  let force = water.foam.y * saturate(strength) * (1.0 - smoothstep(22.0, 120.0, span));
  let gust = mix(1.0, mix(0.45, 1.30, blowing) * (1.0 - 0.72 * slick), force);
  let swell = (wind * (group.y - 0.5) + across * (group.x - 0.5) * 0.53)
            * (force * saturate(water.rest.y * 3.0) * part * 0.045 * (1.0 - smoothstep(4.0, 26.0, span)));
  let far = max(length(place), 0.0001);
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w;
  let along = pixel / max(-place.y / far, 0.012);
  let variance = vec2f(uneven_below(max(pixel, along * 0.25) * 2.2), uneven_below(along * 2.2)) * gust * gust;
  let lost = 0.5 * (variance.x + variance.y);
  let lit = sun_shadow_by(place, vec3f(0.0, 1.0, 0.0), vec2f(0.0), i32(water.wind.z));
  return Sheet(frame.matrix * vec4f(place, 1.0), rest, place, vec4f(under.yzw, part), then_at(place - lift.goes * part * water.past.w), vec4f(gust, lost, lit, cloud_shade(place)), swell, variance);
}

// The sheet itself has no edge. Only the ground and boats cut it off.
fn coverage(s: Sheet) -> f32 { return 1.0; }
fn crossing(s: Sheet, view: vec3f) -> f32 { return max(view.y, 0.0); }
@fragment fn fs(s: Sheet) -> @location(0) vec4f {
  let far = max(length(s.place), 0.0001);
  let view = -s.place / far;
  let world = s.rest + sun.eye.xz;
  // one pixel covers more water the flatter one looks at it: so many metres across, and along the look
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w;
  let along = pixel / max(view.y, 0.012);
  let right = dpdx(s.rest);
  let down = dpdy(s.rest);

  // How steep it is. The long waves stand in the maps: the finest one that reaches this far, and towards its end more and more of the next
  var lean = vec2f(0.0);
  var compression = 0.0;
  var rest_of = 1.0;
  for (var i = 0u; i < 4u && rest_of > 0.0; i++) {
    let map = water.maps[i];
    let from_middle = (s.rest - map.xy) / map.z;
    let edge = max(abs(from_middle.x), abs(from_middle.y));
    let much = rest_of * (1.0 - smoothstep(0.36, 0.47, edge));
    if (much > 0.0) {
      let m = textureSampleGrad(maps, repeated, from_middle + 0.5, i, right / map.z, down / map.z);
      lean += m.xy * much;
      compression += (1.0 - m.w) * much;
      rest_of -= much;
    }
  }
  lean = lean * s.shore.w * mix(1.0, s.breeze.x, 0.68) + s.swell;
  let local = live_at(world);
  let known = saturate(local.share);
  let saved = white_at(s.rest) * s.shore.w;
  var fringe = vec2f(0.0);
  var tear = vec2f(0.0);
  if (s.shore.x < 9.0) {
    let surf = surf_at(s.shore.x, world);
    lean += s.shore.yz * ((surf_at(s.shore.x + 0.06, world).x - surf.x) / 0.06);
    // As a wave draws back it leaves islands of foam on the sand.
    // Keep those in place as the smaller threads go out with the wash.
    if (s.shore.x < 4.0 && water.banks.y > 0.0 && water.surf.x > 0.0) {
      tear = textureSampleLevel(lace, repeated, world / 8.3 + lean * 0.19, 0.0).ba - 0.5;
      let age = fract(surf_turn(s.shore.x, world));
      let after = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.36, 0.94, age));
      let lace_left = after * smoothstep(2.4, 0.48, s.shore.x) * smoothstep(0.04, 0.19, water.rest.y);
      fringe.y = lace_left * saturate(0.42 + dot(tear, vec2f(1.37, 0.83))) * water.banks.y;
    }
    fringe.x = surf.y * saturate(0.64 + dot(tear, vec2f(1.65, 0.9)));
  }
  let gust = s.breeze.x;
  // the short waves, each size only while a pixel can show it
  var skin = vec2f(0.0);
  // Filter along the actual pixel axes. A grazing look sees far more
  // crests across a pixel than along its narrow side.
  let major = max(max(length(right), length(down)), 0.00001);
  let minor = abs(right.x * down.y - right.y * down.x) / major;
  let footprint = max(minor, major * 0.25);
  for (var i = 0u; i < 4u; i++) {
    let k = water.skins[i];
    if (k.x == 0.0 || footprint * k.x >= 0.065) { break; }
    let seen = 1.0 - smoothstep(0.025, 0.065, footprint * k.x);
    let uv = s.rest * k.x + k.zw + vec2f(0.5 * k.x / k.y);
    let m = textureSampleGrad(skins, repeated, uv, i, right * k.x, down * k.x);
    skin += m.xy * seen;
    compression += (1.0 - m.z) * seen;
  }
  lean += skin * gust * mix(0.43, 1.0, s.shore.w);
  // rings stand where they are seen, and not where that water would rest
  let ring = stirred(s.place.xz);
  lean += ring.xy + local.lean * known;
  let drift = mix(0.02 * water.wind.xy, local.flow, known);
  let trace = world - drift * water.rest.w;
  let fresh = max(saved.x * clamp(0.76 + compression, 0.42, 1.28), max(wake_foam(ring.w), mix(fringe.x, local.foam, known)));
  let old = max(saved.y * (1.0 - saved.x), mix(fringe.y, local.old, known));
  let froth = foam_at(trace, drift, fresh, old, far, right, down);
  lean += froth.lean;

  // what is finer than a pixel makes it rough
  let lost = max(s.breeze.y, 0.0);
  // of waves that one can't tell apart, those that face the eye are seen most
  let toward = -normalize(s.place.xz + vec2f(0.0001, 0.0));
  lean -= toward * sqrt(lost) * 0.55 * smoothstep(0.35, 0.02, view.y);
  // The simple foam material leaves old lace to the existing thread mask.
  let much = froth.cover;
  // how high its ground is there, and how hard waves of this height break on what stands in it, now more, now less
  let ground = textureSampleLevel(bed, soft_, water.bed.xy + s.rest * water.bed.zw, 0.0).x;
  let wild = smoothstep(0.04, 0.3, water.rest.y) * saturate(water.rest.y * 1.1) * (0.55 + 0.45 * sin(water.rest.w * 2.1 + world.x * 1.7 + world.y * 2.3));
  let trail = trace;
  // The negative fourth channel distinguishes the sea from a river.
  let web = vec4f(trail + tear * 0.33 - s.shore.yz * (0.48 * sin(6.2831853 * (water.surf.w + s.shore.x * water.surf.z))), along, -1.0 - s.variance.y);
  let sunward = normalize(sun.to_sun.xz + vec2f(0.0001, 0.0));
  let crest = clamp((s.place.y - water.rest.x) / max(water.rest.y, 0.1) + 0.35, 0.0, 1.2) * saturate(0.35 + dot(lean, sunward) * 2.5);
  // Over open water whole triangles see the sun. Look again at each pixel
  // on shadow edges, round boats and in the shallows under the trees.
  var sunny = sun.sun_light.rgb * (s.breeze.z * s.breeze.w);
  if (s.shore.x < 4.0 || ring.w != 0.0 || (s.breeze.z > 0.0001 && s.breeze.z < 0.9999)) {
    sunny = sun_on(s.place, s.at.xy);
  }
  var light = water_light(Point(s.place, normalize(vec3f(-lean.x, 1.0, -lean.y)), lost, much, web, crest, water.foam.z - ground, wild), s.at.xy, crossing(s, view), sunny);
  // none in a boat
  light.a *= step(-1.0, ring.w);
  return light;
}
