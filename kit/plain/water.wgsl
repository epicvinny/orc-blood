// The sheet of water, and its light. It is drawn over the finished picture, behind what stands before it: it knows how far away the ground under it is, and
// sees a small copy of the picture for what shows through it and what it mirrors.
// Behind frame.wgsl, the sun's functions, air.wgsl and waves.wgsl. After a change: node kit/plain/make-shader.mjs

@group(2) @binding(1) var depth_picture: texture_depth_2d;
// the picture without the water, half the size and smaller
@group(2) @binding(2) var scene: texture_2d<f32>;
@group(2) @binding(3) var maps: texture_2d_array<f32>;
@group(2) @binding(4) var skins: texture_2d_array<f32>;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(6) var around: texture_2d<f32>;
@group(2) @binding(7) var soft_: sampler;
@group(2) @binding(8) var repeated: sampler;

struct Sheet {
  @builtin(position) at: vec4f,
  // where this water would be at rest, and where it is
  @location(0) rest: vec2f,
  @location(1) place: vec3f,
}

// Rows round the camera, the farthest first, so that a near crest is laid over what is behind it.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Sheet {
  let row = water.rows[strip + (v & 1u)];
  let angle = water.sheet.x + water.sheet.y * f32(v >> 1u);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let moved = lifted(rest, u32(row.z), max(row.y, row.x * water.sheet.y));
  let place = vec3f(rest.x + moved.x, water.rest.x + moved.y, rest.y + moved.z);
  return Sheet(frame.matrix * vec4f(place, 1.0), rest, place);
}

// The mean square slope of all waves shorter than so many metres.
fn uneven_below(long: f32) -> f32 {
  let x = clamp(log2(max(long, 0.0001) / 0.02), 0.0, 14.99);
  let i = u32(x);
  return mix(water.lost[i >> 2u][i & 3u], water.lost[(i + 1u) >> 2u][(i + 1u) & 3u], fract(x));
}

// The four things that the water takes from the rest of the picture. Each stands here once.

// How many metres ahead of the camera the nearest solid thing is at a place of the picture.
fn metres_ahead(uv: vec2f) -> f32 {
  let at = vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * frame.size.xy);
  return frame.matrix[3].z / max(textureLoad(depth_picture, at, 0), 0.0000001);
}
// The sun that comes to a place of the water.
fn sun_on(place: vec3f, pixel: vec2f) -> vec3f { return sun.sun_light.rgb * (sun_shadow_by(place, vec3f(0.0, 1.0, 0.0), pixel, SHADOW_LOOKS) * cloud_shade(place)); }
// The air between the eye and the water.
fn through_air(color: vec3f, place: vec3f) -> vec3f { return in_haze(color, place); }
// What a smooth or rough surface mirrors that way: the sky, and of the land and the things on it what stands in the picture. First they are looked for
// as if they were endlessly far, then as far as they turn out to be there.
fn mirrored(place: vec3f, way: vec3f, rough: f32) -> vec3f {
  let blur = sqrt(rough);
  let q = way.xz / (abs(way.x) + abs(way.y) + abs(way.z));
  let sky = textureSampleLevel(around, soft_, q * 0.5 + 0.5, blur * f32(textureNumLevels(around) - 2u)).rgb;
  let front = dot(way, frame.ahead.xyz);
  let start = dot(place, frame.ahead.xyz);
  var seen = way;
  var at = on_picture(seen);
  for (var i = 0; i < LOOKS; i++) {
    if (at.z > 1.0 || front <= 0.01) { return sky; }
    let far = (metres_ahead(at.xy) - start) / front;
    // it stands before the water there and hides what the water sees
    if (far <= 0.0) { return sky; }
    seen = place + way * min(far, 50000.0);
    at = on_picture(seen);
  }
  if (at.z > 1.0) { return sky; }
  return mix(sky, textureSampleLevel(scene, soft_, at.xy, blur * 5.0).rgb, (1.0 - smoothstep(0.8, 1.0, at.z)) * water.paint.w);
}
// Where a way from the camera meets the picture, 0 to 1 from its top left, and how far outside it is.
fn on_picture(way: vec3f) -> vec3f {
  let front = dot(way, frame.ahead.xyz);
  if (front <= 0.0001) { return vec3f(0.5, 0.5, 9.0); }
  let p = vec2f(dot(way, frame.right.xyz) / dot(frame.right.xyz, frame.right.xyz), dot(way, frame.up.xyz) / dot(frame.up.xyz, frame.up.xyz)) / front;
  return vec3f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5, max(abs(p.x), abs(p.y)));
}

// Threads of foam with holes between them, 0 to 1. Their size goes with the distance, so that a pixel can show them; `fine`: metres that it covers.
fn threads(world: vec2f, fine: f32) -> f32 {
  let size = clamp(log2(max(fine, 0.0001) / 0.035) * 0.5, 0.0, 3.0);
  let wide = 3.1 * exp2(2.0 * floor(size));
  let small = textureSampleLevel(lace, repeated, world / wide, 0.0);
  let large = textureSampleLevel(lace, repeated, world.yx / (wide * 4.0) + 0.3, 0.0).r;
  return mix(small.r * 0.75 + small.g * 0.25, large, fract(size) * 0.8 + 0.2);
}

@fragment fn fs(s: Sheet) -> @location(0) vec4f {
  let far = max(length(s.place), 0.0001);
  let look = s.place / far;
  let view = -look;
  let here = dot(s.place, frame.ahead.xyz);
  let world = s.rest + sun.eye.xz;
  // one pixel covers more water the flatter one looks at it: so many metres across, and along the look
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w;
  let along = pixel / max(view.y, 0.012);
  let right = dpdx(s.rest);
  let down = dpdy(s.rest);

  // How steep it is. The long waves stand in the maps: the finest one that reaches this far, and towards its end more and more of the next
  var lean = vec2f(0.0);
  var pushed = 0.0;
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
      pushed += m.z * much;
      white += m.w * much;
      rest_of -= much;
      if (i > 0u) { left_out += much; }
    }
  }
  // gusts come over the water in patches: where one touches it the ripples stand up, and between them it lies smooth
  let gone = water.wind.xy * water.rest.w;
  let wide = textureSampleLevel(lace, repeated, (world - gone * 0.55) / 520.0, 0.0).b;
  let narrow = textureSampleLevel(lace, repeated, (world - gone * 0.8).yx / 137.0, 0.0).a;
  let gust = 1.0 + water.foam.y * (clamp(wide * 1.5 + narrow * 0.9 - 0.7, 0.0, 1.0) - 0.6);
  // the short waves, each size only while a pixel can show it
  var skin = vec2f(0.0);
  var bent = vec2f(0.0);
  let shares = vec4f(left_out, 1.0, 1.0, 1.0);
  for (var i = 0u; i < 4u; i++) {
    let k = water.skins[i];
    let seen = shares[i] * (1.0 - smoothstep(0.03, 0.08, pixel * k.x));
    if (seen > 0.0) {
      let m = textureSampleGrad(skins, repeated, (s.rest + bent) * k.x + k.zw, i, right * k.x, down * k.x).xy;
      skin += m * seen;
      // each size is carried to and fro by the one above it. So no crest is a straight line, and the pictures don't repeat side by side
      bent += m * 0.022 / k.x;
    }
  }
  lean += skin * gust;

  // what is finer than a pixel makes it rough (Bruneton, Neyret and Holzschuch, "Real-time Realistic Ocean Lighting", 2010)
  let lost = 0.5 * (uneven_below(along * 2.2) + uneven_below(max(pixel * 2.2, along * 0.16))) * gust * gust;
  // of waves that one can't tell apart, those that face the eye are seen most
  let toward = -normalize(s.place.xz + vec2f(0.0001, 0.0));
  lean -= toward * sqrt(lost) * 0.55 * smoothstep(0.35, 0.02, view.y);
  var n = normalize(vec3f(-lean.x, 1.0, -lean.y));
  // and none that looks away from it is seen at all
  let facing_raw = dot(n, view);
  n = normalize(n + view * max(0.02 - facing_raw, 0.0));

  // how much water lies between this point and the ground behind it, along the look
  let uv = s.at.xy * frame.size.zw;
  let behind = metres_ahead(uv);
  let through = max((behind / here - 1.0) * far, 0.0);
  let deep = through * view.y;

  let sunny = sun_on(s.place, s.at.xy);
  let risen = max(sun.to_sun.y, 0.0);
  // what a white sheet on the water would give back
  let day = sunny / PI * risen + ambient_from(vec3f(0.0, 1.0, 0.0));

  // The ground, bent by the waves before it
  let bend = vec2f(dot(vec3f(n.x, 0.0, n.z), frame.right.xyz) / dot(frame.right.xyz, frame.right.xyz), -dot(vec3f(n.x, 0.0, n.z), frame.up.xyz) / dot(frame.up.xyz, frame.up.xyz));
  var under = uv - bend * min(through, 3.0) * 0.16 / max(here, 0.5);
  var path = (metres_ahead(under) / here - 1.0) * far;
  // something before the water would show in it
  if (path <= 0.0) { under = uv; path = through; }
  let ground = textureSampleLevel(scene, soft_, under, 0.0).rgb;
  // it is darker by the way that the light came down to it and by the way back up, each colour by its own share
  let kept = exp(-water.absorbs.rgb * (path + path * view.y * 0.9));
  let body = water.deep.rgb * day * (1.0 - kept);
  // the low sun shines through the crests
  let sunward = normalize(sun.to_sun.xz + vec2f(0.0001, 0.0));
  let crest = clamp((s.place.y - water.rest.x) / max(water.rest.y, 0.1) + 0.35, 0.0, 1.2);
  let lit_through = pow(saturate(dot(look.xz, sunward)), 3.0) * crest * saturate(0.35 + dot(lean, sunward) * 2.5) * water.deep.w;
  let glow = water.deep.rgb * vec3f(0.9, 1.6, 1.25) * sunny / PI * lit_through * (1.0 - risen * 0.6);
  // where it has just broken it is full of air, and lighter
  let much = saturate(mix(white, sqrt(water.foam.x) * (0.5 + gust * 0.5), rest_of));
  let airy = water.paint.rgb * exp(-water.absorbs.rgb * 1.6) * day * much * much * 0.35;
  let inside = ground * kept + body + glow + airy;

  // what it mirrors
  let rough = clamp(sqrt(0.0012 + lost), 0.03, 0.75);
  var r = reflect(look, n);
  r.y = max(r.y, 0.012 + 0.25 * max(-r.y, 0.0));
  r = normalize(r);
  let sky = mirrored(s.place, r, rough);
  let facing = saturate(dot(n, view));
  let uneven = sqrt(lost * 0.5);
  let mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * uneven)) / (1.0 + 22.7 * pow(uneven, 1.5));

  // the sun in it
  let half_way = normalize(view + sun.to_sun.xyz + vec3f(0.0, 0.00001, 0.0));
  let a2 = rough * rough;
  let nh = saturate(dot(n, half_way));
  let nl = saturate(dot(n, sun.to_sun.xyz));
  let spread = nh * nh * (a2 - 1.0) + 1.0;
  let vis = 0.5 / max(nl * sqrt(facing * facing * (1.0 - a2) + a2) + facing * sqrt(nl * nl * (1.0 - a2) + a2), 0.001);
  let glint = sunny * min(a2 / (PI * spread * spread) * vis * nl * (0.02 + 0.98 * pow(1.0 - saturate(dot(view, half_way)), 5.0)), 400.0);

  var color = mix(inside, sky, mirror) + glint;

  // foam: thick it is white all over, and where it gets old only threads of it are left
  let drift = water.wind.xy * 0.02 * water.rest.w;
  let cover = smoothstep(1.0 - much, 1.3 - much, threads(world - drift, along)) * saturate(much * 3.0);
  color = mix(color, water.paint.rgb * (sunny / PI * saturate(dot(n, sun.to_sun.xyz)) + ambient_from(n)), cover * 0.94);

  // it goes out at the shore without an edge
  let shown = smoothstep(0.0, water.absorbs.w, deep);
  return vec4f(min(through_air(color, s.place), vec3f(20000.0)), shown);
}
