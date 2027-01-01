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
}

// Rows round the camera, the farthest first, so that a near crest is laid over what is behind it.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Sheet {
  let row = water.rows[min(strip * 4u + v % 5u, u32(water.sheet.w))];
  let angle = water.sheet.x + water.sheet.y * min(f32(v / 5u), water.sheet.z);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let under = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let part = 1.0 - exp(-max(water.foam.z - under.x, 0.0) * water.foam.w);
  let lift = lifted(rest, u32(row.z), max(row.y, row.x * water.sheet.y));
  let moved = lift.by * part;
  let ring = stirred(rest + moved.xz);
  let place = vec3f(rest.x + moved.x, water.rest.x + moved.y + surf_at(under.y, rest + sun.eye.xz).x + ring.z, rest.y + moved.z);
  let world = rest + sun.eye.xz;
  // gusts come over the water in patches: where one touches it the ripples stand up, and between them it lies smooth
  let gone = water.wind.xy * water.rest.w;
  let wide = textureSampleLevel(lace, repeated, (world - gone * 0.55) / 520.0, 0.0).b;
  let narrow = textureSampleLevel(lace, repeated, (world - gone * 0.8).yx / 137.0, 0.0).a;
  // The edge of a gust is shorter across the wind than along it.
  let across = vec2f(-water.wind.y, water.wind.x) / max(0.01, length(water.wind.xy));
  let stretch = (world - gone * 0.63);
  let lanes = textureSampleLevel(lace, repeated, (stretch + across * dot(stretch, across) * 2.7) / 113.0, 1.0).b;
  let gust_band = smoothstep(0.32, 0.65, wide * 0.39 + narrow * 0.32 + lanes * 0.29);
  let gust = 1.0 + water.foam.y * (gust_band * 1.09 - 0.58);
  let far = max(length(place), 0.0001);
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w;
  let along = pixel / max(-place.y / far, 0.012);
  let lost = 0.5 * (uneven_below(along * 2.2) + uneven_below(max(pixel * 2.2, along * 0.16))) * gust * gust;
  let lit = sun_shadow_by(place, vec3f(0.0, 1.0, 0.0), vec2f(0.0), i32(water.wind.z));
  return Sheet(frame.matrix * vec4f(place, 1.0), rest, place, vec4f(under.yzw, part), then_at(place - lift.goes * part * water.past.w), vec4f(gust, lost, lit, cloud_shade(place)));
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
  var white = 0.0;
  var left_out = 0.0;
  var rest_of = 1.0;
  for (var i = 0u; i < 4u && rest_of > 0.0; i++) {
    let map = water.maps[i];
    let from_middle = (s.rest - map.xy) / map.z;
    let edge = max(abs(from_middle.x), abs(from_middle.y));
    let much = rest_of * (1.0 - smoothstep(0.36, 0.47, edge));
    if (much > 0.0) {
      let m = textureSampleGrad(maps, repeated, from_middle + 0.5, i, right / map.z, down / map.z);
      lean += m.xy * much;
      white += m.w * much;
      rest_of -= much;
      if (i > 0u) { left_out += much; }
    }
  }
  lean *= s.shore.w * mix(1.0, s.breeze.x, 0.27);
  white *= s.shore.w;
  if (s.shore.x < 9.0) {
    let surf = surf_at(s.shore.x, world);
    lean += s.shore.yz * ((surf_at(s.shore.x + 0.06, world).x - surf.x) / 0.06);
    white = max(white, surf.y);
  }
  let gust = s.breeze.x;
  // the short waves, each size only while a pixel can show it
  var skin = vec2f(0.0);
  var bent = vec2f(0.0);
  // The footprint on still water is known. Keep the long crests sharp across the view,
  // but filter the ripples in the distance without following a new slope at each fold.
  let footprint = max(pixel, along * 0.40);
  for (var i = 0u; i < 4u; i++) {
    let k = water.skins[i];
    // Each picture is finer than the last.
    if (pixel * k.x >= 0.08) { break; }
    let seen = select(1.0, left_out, i == 0u) * (1.0 - smoothstep(0.03, 0.08, pixel * k.x));
    if (seen > 0.0) {
      let m = textureSampleLevel(skins, repeated, (s.rest + bent) * k.x + k.zw, i, log2(footprint * k.y)).xy;
      skin += m * seen;
      // each size is carried to and fro by the one above it. So no crest is a straight line, and the pictures don't repeat side by side
      bent += m * 0.022 / k.x;
    }
  }
  lean += skin * gust * mix(0.54, 1.0, s.shore.w);
  // rings stand where they are seen, and not where that water would rest
  let ring = stirred(s.place.xz);
  lean += ring.xy;
  white = max(white, wake_foam(ring.w));

  // what is finer than a pixel makes it rough
  let lost = max(s.breeze.y, 0.0);
  // of waves that one can't tell apart, those that face the eye are seen most
  let toward = -normalize(s.place.xz + vec2f(0.0001, 0.0));
  lean -= toward * sqrt(lost) * 0.55 * smoothstep(0.35, 0.02, view.y);
  // farther out than the maps know it there is only its share of all the water
  let much = saturate(mix(white, sqrt(water.foam.x) * (0.5 + gust * 0.5), rest_of));
  // how high its ground is there, and how hard waves of this height break on what stands in it, now more, now less
  let ground = textureSampleLevel(bed, soft_, water.bed.xy + s.rest * water.bed.zw, 0.0).x;
  let wild = saturate(water.rest.y * 1.1) * (0.55 + 0.45 * sin(water.rest.w * 2.1 + world.x * 1.7 + world.y * 2.3));
  let trail = world - water.wind.xy * 0.02 * water.rest.w;
  let web = vec4f(trail - s.shore.yz * (0.48 * sin(6.2831853 * (water.surf.w + s.shore.x * water.surf.z))), along, -1.0);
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
