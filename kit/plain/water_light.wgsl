// The light of water, for the sheet of the sea and for rivers. It is drawn over the finished picture, behind what stands before it: it knows how far away the
// ground under it is, and sees a small copy of the picture for what shows through it and what it mirrors.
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
// of the ground under the water: how high it is over the level, the seconds to the shore, and how these grow along x and z
@group(2) @binding(9) var bed: texture_2d<f32>;

// of running water: how it leans along and across, from -1 to 1 as 0 to 1, how high it is, and threads that it draws out
@group(2) @binding(10) var stream: texture_2d<f32>;
// what has stirred the water, near and wide: how steep it is, how high, and how white
@group(2) @binding(11) var stirs: texture_2d_array<f32>;
fn stirred(rest: vec2f) -> vec4f {
  for (var i = 0u; i < 2u; i++) {
    let map = water.stirs[i];
    let p = (rest - map.xy) * map.z;
    if (map.z > 0.0 && max(abs(p.x), abs(p.y)) < 0.49) { return textureSampleLevel(stirs, soft_, p + 0.5, i, 0.0); }
  }
  return vec4f(0.0);
}

// Overlapping wakes cover some of the same surface. Even along the middle there are gaps.
fn wake_foam(sum: f32) -> f32 {
  let much = max(sum, 0.0);
  return much / (1.0 + much);
}

// the frame of the last picture; its places are from where the camera was then
@group(2) @binding(12) var<uniform> before: Frame;
@group(2) @binding(13) var shifts: texture_2d_array<f32>;
fn then_at(place: vec3f) -> vec4f { return before.matrix * vec4f(place + water.past.xyz, 1.0); }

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
fn sun_on(place: vec3f, pixel: vec2f) -> vec3f { return sun.sun_light.rgb * (sun_shadow_by(place, vec3f(0.0, 1.0, 0.0), pixel, i32(water.wind.z)) * cloud_shade(place)); }
// The air between the eye and the water.
fn through_air(color: vec3f, place: vec3f) -> vec3f { return in_haze(color, place); }
// What a smooth or rough surface mirrors that way: the sky, and of the land and the things on it what stands in the picture. First they are looked for
// as if they were endlessly far, then as far as they turn out to be there.
fn sky_along(way: vec3f, blur: f32) -> vec3f {
  let q = way.xz / (abs(way.x) + abs(way.y) + abs(way.z));
  return textureSampleLevel(around, soft_, q * 0.5 + 0.5, blur * f32(textureNumLevels(around) - 2u)).rgb;
}
fn mirror_cone(uv: vec2f, start: f32, way: vec3f, rough: f32, cone: vec2f) -> vec3f {
  let blur = sqrt(rough);
  let front = dot(way, frame.ahead.xyz);
  if (front <= 0.01 || water.more.w <= 0.0) { return sky_along(way, blur); }
  // A rough surface gathers a cone. The smaller copies of the picture already hold the mean over so many of its pixels.
  var size = max(blur * 5.0, min(log2(1.0 + rough * f32(textureDimensions(scene).y)), 6.0));
  // The reflected ray projects to a line between this pixel and the vanishing point.
  // At depth d the weight of this pixel on that line is start / d.
  let p = vec2f(dot(way, frame.right.xyz) / dot(frame.right.xyz, frame.right.xyz), dot(way, frame.up.xyz) / dot(frame.up.xyz, frame.up.xyz)) / front;
  let end = p * vec2f(0.5, -0.5) + 0.5;
  var at = end;
  // Across a grazing ray even a steep facet turns the reflection very
  // little. Along it the same tilt sweeps over much of the bank. Pick a
  // level for the narrow axis and gather up and down the wider one.
  var reach = vec2f(0.0);
  if (cone.y > 0.0) {
    let width = max(cone.x, 0.16 * cone.y);
    size = log2(1.0 + width * f32(textureDimensions(scene).y));
    let vertical = vec2f(frame.right.y, -frame.up.y);
    reach = vertical * (0.5 * max(cone.y - width, 0.0) / max(0.001, dot(vertical, vertical) * front));
  }
  // The far end of a reflected ray can miss a piling or the bow of
  // a boat standing just above its foot. Check the nearer span first.
  if (start < 25.0 && front > 0.1 && way.y > 0.04) {
    let step_to = start + front * min(2.0, 0.49 / way.y);
    let near_uv = mix(end, uv, start / step_to);
    let near_depth = metres_ahead(near_uv);
    if (near_depth > start && near_depth < step_to + 0.54) {
      at = mix(end, uv, start / near_depth);
    }
  }
  for (var i = 0; i < i32(water.wind.w); i++) {
    let deep = metres_ahead(at);
    // something stands before the water there and hides what the water sees: then a far blurred look, without the thing's edge
    if (deep <= start) { size = 6.0; reach = vec2f(0.0); break; }
    at = end + (uv - end) * (start / min(deep, start + front * 50000.0));
  }
  // a mountain goes on above the upper edge of the picture: what stands at the edge is taken for what is beyond it
  let edge = abs(at * 2.0 - 1.0);
  let share = (1.0 - smoothstep(1.3, 2.6, max(edge.x, edge.y))) * water.more.w;
  if (share <= 0.0) { return sky_along(way, blur); }
  var land = textureSampleLevel(scene, soft_, saturate(at), size).rgb;
  if (cone.y > 0.0) {
    let spread = reach * min(1.0, length(at - uv) / max(0.001, length(end - uv)));
    let high = textureSampleLevel(scene, soft_, saturate(at + spread), size).rgb;
    let low = textureSampleLevel(scene, soft_, saturate(at - spread), size).rgb;
    land = 0.5 * land + 0.25 * (high + low);
  }
  if (share >= 1.0) { return land; }
  return mix(sky_along(way, blur), land, share);
}
fn mirrored(uv: vec2f, start: f32, way: vec3f, rough: f32) -> vec3f {
  return mirror_cone(uv, start, way, rough, vec2f(0.0));
}

// The net of light that the sun throws through the ripples on the ground, 1 on the whole: two pictures of lumps that go over each other, bright where both
// have their seams. `deep`: metres of water over the ground, `fine`: metres that a pixel covers there.
fn net_of_light(world: vec2f, deep: f32, fine: f32) -> f32 {
  let much = water.more.x * smoothstep(0.03, 0.35, deep) * exp(-deep * 0.45) * smoothstep(0.35, 0.06, fine);
  if (much < 0.01) { return 1.0; }
  // it comes down aslant
  let at = world - sun.to_sun.xz / max(sun.to_sun.y, 0.4) * deep * 0.7;
  let size = log2(max(fine, 0.0001) * 200.0);
  let t = water.rest.w;
  // Fold the two sets of ridges through one another, and narrow
  // their sunward edge. Filter before a strand shrinks below a pixel.
  let a = textureSampleLevel(stream, repeated, at / 2.7 + vec2f(0.027, 0.017) * t, size);
  let b = textureSampleLevel(stream, repeated, at.yx / 2.3 - vec2f(0.021, 0.030) * t + 0.37 + (a.yx - 0.5) * 0.12, size);
  let seams = min(abs(a.b + 0.19 * b.b - 0.32), abs(b.b - 0.24 * a.b - 0.17));
  let strand = 1.0 - smoothstep(0.0, 0.057 + fine * 0.55, seams);
  let broad = 1.0 - smoothstep(0.0, 0.15, seams);
  return 1.0 + much * (1.83 * strand + 0.42 * broad - 0.46);
}

// How drops of rain make it lean: each square of the water has a ring that runs out, and begins anew at another place in it.
fn rained_on(world: vec2f, fine: f32) -> vec2f {
  var lean = vec2f(0.0);
  for (var n = 0u; n < 3u; n++) {
    let p = world * (3.4 + 1.3 * f32(n)) + 0.37 * f32(n);
    let cell = vec2i(floor(p));
    let own = u32(cell.x) * 0x9e3779b1u + u32(cell.y) * 0x85ebca77u + n * 0xc2b2ae3du;
    let t = water.rest.w * 1.7 + f32(own >> 20u) / 4096.0;
    var h = own + u32(i32(floor(t))) * 0x27d4eb2fu;
    h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
    h ^= h >> 13u;
    if (f32(h & 255u) / 255.0 > water.more.y * 0.9) { continue; }
    let spot = fract(p) - 0.25 - 0.5 * vec2f(f32((h >> 8u) & 1023u), f32((h >> 18u) & 1023u)) / 1023.0;
    let far = max(length(spot), 0.0001);
    let old = fract(t);
    let off = (far - old * 0.42) * 30.0;
    lean += spot / far * sin(off) * exp(-off * off * 0.10) * (1.0 - old) * (1.0 - old) * smoothstep(0.0, 0.12, old);
  }
  return lean * 0.45 * smoothstep(0.022, 0.007, fine);
}

// A point of the water, as its light needs it.
struct Point {
  // from the camera, and its normal with all the waves that a pixel can show
  place: vec3f,
  n: vec3f,
  // the mean square slope of all that are finer
  lost: f32,
  // how white it is, and the threads of foam there
  much: f32,
  // Sea: where to sample the threads and how fine. River: grain, height, freshness and threads.
  web: vec4f,
  // how much of a low sun comes through it
  crest: f32,
  // metres to the ground that it knows of, and how hard it breaks on what stands in it
  bed: f32,
  wild: f32,
  // how much foam of earlier waves still lies there
  old: f32,
}
fn water_light(p: Point, pixel: vec2f, down: f32, sunny: vec3f, local: Live) -> vec4f {
  let far = max(length(p.place), 0.0001);
  let look = p.place / far;
  let view = -look;
  let here = dot(p.place, frame.ahead.xyz);
  var up = p.n;
  if (water.more.y > 0.0) {
    let drops = rained_on(p.place.xz + sun.eye.xz, far * length(frame.up.xyz) * 2.0 * frame.size.w);
    up = normalize(up - vec3f(drops.x, 0.0, drops.y));
  }
  // no normal that looks away from the eye is seen
  let turn = dot(up, view);
  let n = normalize(up + view * max(0.02 - turn, 0.0) * select(1.0, 1.65, p.web.w >= 0.0));

  // how much water lies between this point and the ground behind it, along the look
  let uv = pixel * frame.size.zw;
  let through = max((metres_ahead(uv) / here - 1.0) * far, 0.0);
  let deep = through * max(down, 0.15);

  // there is less water than over its ground: a stone stands there, a post or a boat, and the water breaks at it
  let edge = smoothstep(0.34, 0.03, deep);
  var much = max(p.much, edge * smoothstep(0.15, 0.55, p.bed) * p.wild);
  // The last shallow part of a breaker clings to stones. Use the
  // visible intersection rather than a smoothed height from the map.
  if (p.web.w < 0.0) {
    let wash = smoothstep(0.24, 0.04, deep) * smoothstep(0.65, 0.05, abs(p.bed));
    much = max(much, wash * (0.36 + 0.91 * p.wild) * smoothstep(0.02, 0.13, water.rest.y) * water.banks.y);
  }

  let risen = max(sun.to_sun.y, 0.0);
  // what a white sheet on the water would give back
  let day = sunny / PI * risen + ambient_from(vec3f(0.0, 1.0, 0.0));

  // At a river mouth the last cut takes the colour of the sea.
  let fresh = select(0.0, p.web.z, p.web.w >= 0.0);
  let stones = mix(water.stones.rgb, water.gravel.rgb, fresh);
  // The ground, bent by the waves before it
  let bend = vec2f(dot(vec3f(n.x, 0.0, n.z), frame.right.xyz) / dot(frame.right.xyz, frame.right.xyz), -dot(vec3f(n.x, 0.0, n.z), frame.up.xyz) / dot(frame.up.xyz, frame.up.xyz));
  // Do not pull the edge of the picture into a wide band below a wave.
  let rim = min(uv, 1.0 - uv);
  let offset = bend * min(through, 3.0) * 0.16 / max(here, 0.5);
  var under = uv - offset * smoothstep(vec2f(0.0), abs(offset) + 0.001, rim);
  var path = (metres_ahead(under) / here - 1.0) * far;
  // something before the water would show in it
  if (path <= 0.0) { under = uv; path = through; }
  // Rays bend towards the normal on entering the water. Over a shallow
  // shelf an oblique line of sight can be several times longer than
  // the path to the stones. Use the depth at the refracted sample and
  // Snell's law (air to water, 3/4) for both legs of the light.
  let sea_water = p.web.w < 0.0;
  // Nearly level with the sea, even a long look can cross a shallow bed.
  let depth = path * max(down, select(0.15, 0.02, sea_water));
  let shelf = mix(1.0 - smoothstep(0.30, 0.66, depth), 1.0 - smoothstep(0.48, 1.48, depth), fresh);
  let sun_path = inverseSqrt(0.4375 + 0.5625 * risen * risen);
  let eye_path = inverseSqrt(0.4375 + 0.5625 * down * down);
  let refracted = depth * (sun_path + eye_path);
  // Both legs already count towards absorption. A further depth
  // factor would make the stones vanish just past the shallows.
  let travel = select(mix(path * (1.0 + max(view.y, 0.15) * 0.9), refracted, shelf), refracted, sea_water);
  let kept = exp(-water.absorbs.rgb * travel);
  var ground = vec3f(0.0);
  if (max(kept.r, max(kept.g, kept.b)) > 0.003) {
    // The tint of a deep bed gives way to the stone's own colour.
    let tint = mix(mix(stones, vec3f(1.0), 0.56), vec3f(dot(stones, vec3f(0.213, 0.715, 0.072))), fresh);
    let gravel = select(mix(stones, tint, shelf), stones, sea_water);
    ground = textureSampleLevel(scene, soft_, under, 0.0).rgb * gravel;
    // only the sun's part of its light goes together in a net
    let sun_part = sunny.g / PI * risen / max(day.g, 0.0001);
    ground *= mix(1.0, net_of_light((p.place + look * path).xz + sun.eye.xz, path * max(-look.y, 0.0), (far + path) * length(frame.up.xyz) * 2.0 * frame.size.w), sun_part);
  }
  // Red light is lost first. Keep the brightness of a low sun in the
  // scattered light without turning a green water column yellow.
  let noon = smoothstep(0.08, 0.67, sunny.b / max(0.0001, sunny.r));
  let luminance = dot(day, vec3f(0.213, 0.715, 0.072));
  let cold = mix(luminance * vec3f(0.64, 0.84, 1.14), day, noon);
  let veil = smoothstep(0.35, 0.92, frame.tone.z);
  // Under cloud the sky already colours the water seen in reflection.
  // Scattered light comes up through the darker, greener depths.
  let scatter = select(day, cold * mix(vec3f(1.0), vec3f(0.82, 0.91, 0.54), veil), sea_water);
  let body = water.deep.rgb * scatter * (1.0 - kept) * mix(vec3f(1.0), vec3f(0.96, 1.13, 0.83), fresh);
  // the low sun shines through the crests
  let lit_through = pow(saturate(dot(look.xz, normalize(sun.to_sun.xz + vec2f(0.0001, 0.0)))), 3.0) * p.crest * water.deep.w;
  let light = select(sunny, mix(vec3f(0.0, sunny.g * 0.46, sunny.b * 0.72), sunny, noon), sea_water);
  let gale = select(0.0, smoothstep(8.0, 18.0, length(water.wind.xy)) * smoothstep(0.15, 0.70, water.rest.y), sea_water);
  let back = smoothstep(-0.22, 0.40, (p.place.y - water.rest.x) / max(water.rest.y, 0.15));
  // Diffuse sky light passes through the thin tops even in rain.
  let crest_light = day * gale * back * water.deep.w * vec3f(0.024, 0.059, 0.042) * smoothstep(0.25, 1.6, p.bed);
  let glow = water.deep.rgb * vec3f(0.74, 1.55, 1.32) * light / PI * lit_through * (1.0 - risen * 0.6) + crest_light;
  // Air at sea follows the broken foam below. A rapid carries air throughout.
  let airy = water.paint.rgb * exp(-water.absorbs.rgb * 1.6) * day * much * much * select(mix(0.35, 0.054 + 0.068 * p.web.y, fresh), 0.0, sea_water);
  let wash_light = fresh * smoothstep(0.41, 0.015, p.wild) * smoothstep(0.17, 0.60, depth) * (1.0 - smoothstep(0.64, 1.24, depth));
  let inside = (ground * kept + body) * mix(vec3f(1.0), vec3f(0.94, 1.08, 1.02), wash_light) + glow + airy;

  // what it mirrors, less where it is rough (Bruneton, Neyret and Holzschuch, "Real-time Realistic Ocean Lighting", 2010)
  let floor2 = select(0.0012, 0.00016, sea_water) + water.more.y * 0.012;
  let rough = clamp(sqrt(floor2 + p.lost), 0.012, 0.75);
  let facing = saturate(dot(n, view));
  let along = select(p.lost, max(0.0, -p.web.w - 1.0), sea_water);
  let across = max(0.0, 2.0 * p.lost - along);
  let cone = sqrt(vec2f(across, along) + floor2) * vec2f(facing, 1.0);
  // A distant pixel spans many crests. In a light wind their mean
  // keeps an upright bank in place while the ripples stretch it below.
  let distant = smoothstep(24.0, 78.0, far);
  let calm = select(0.0, 1.0 - smoothstep(6.0, 11.0, length(water.wind.xy)), sea_water);
  let bank_view = calm * distant * smoothstep(0.045, 0.15, down);
  var r = mix(reflect(look, n), vec3f(look.x, down, look.z), 0.72 * bank_view);
  r.y = max(r.y, 0.012 + 0.25 * max(-r.y, 0.0));
  r = normalize(r);
  // At a distance the low side of the cone would sample the bottom
  // in front of the bank. Keep its foot above the reflected horizon.
  let rise = mix(cone.y, min(cone.y, max(0.025, r.y * 0.56)), distant);
  let footprint = vec2f(cone.x, rise) * vec2f(1.0 - 0.64 * bank_view, 1.0 + 0.40 * bank_view);
  var sky = mirror_cone(uv, here, r, rough, select(vec2f(0.0), footprint, sea_water));
  // Raised facets catch light above a dark bank. When that part of the
  // sky is outside the frame the last row of trees cannot stand for it.
  if (fresh > 0.0) {
    // A narrow gap between the banks can still show the brighter sky.
    // Use the reflected elevation of each fold. A flatter reflection
    // keeps the actual silhouette, including posts and passing feet.
    // An unbroken patch in the pool and narrow bright crests where
    // the steep short waves turn up towards a gap in the canopy.
    let quiet = 1.0 - smoothstep(0.004, 0.22, p.wild);
    let ridge = r.y - max(view.y, 0.09) + (p.web.y - 0.34) * 0.28;
    let open = smoothstep(0.052, 0.186, ridge) * smoothstep(0.12, 0.34, r.y);
    let overhead = sky_along(r, rough);
    let clear = max(overhead, ambient_from(vec3f(0.0, 1.0, 0.0)) * vec3f(1.89, 2.21, 2.48));
    let gleam = smoothstep(0.15, 0.42, ridge) * smoothstep(0.40, 0.77, p.web.y) * (1.0 - smoothstep(0.03, 0.14, rough));
    let tips = gleam * smoothstep(0.90, 0.52, view.y + 0.22 * p.much) * smoothstep(0.98, 0.65, r.y);
    let cloud = 0.91 + smoothstep(0.08, 0.52, ridge) + 29.0 * tips;
    let sheet = vec3f(0.43, 0.57, 0.78) * smoothstep(0.06, 0.35, r.y);
    sky = mix(sky, clear * sheet, quiet * fresh * 0.41 * smoothstep(0.12, 0.73, p.bed));
    sky = mix(sky, clear * cloud, fresh * open * (1.0 - 0.72 * smoothstep(0.16, 0.75, p.much)));
  } else if (sea_water) {
    // A slope can see cloud above the bank. Let the reflected direction
    // reveal it, and the view through the surface take over below it.
    let open = smoothstep(0.045, 0.18, down) * (1.0 - smoothstep(0.18, 0.43, down));
    let lit = open * veil * smoothstep(0.012, 0.048, cone.y) * (1.0 - distant);
    // Near the horizon waves hide the bright backs of those behind.
    // The last slopes there see the pale sky through the haze.
    let hidden = max(distant, 1.0 - smoothstep(0.04, 0.19, down)) * smoothstep(0.035, 0.10, cone.y);
    let horizon = 1.0 - smoothstep(0.055, 0.15, down);
    let shade = mix(vec3f(0.42, 0.56, 0.37), vec3f(1.55, 1.53, 1.34), horizon);
    sky *= mix(vec3f(1.0), shade, distant * veil) * (1.0 - 0.52 * hidden) * (1.0 - 0.32 * bank_view);
    if (lit > 0.0) {
      let sunward = dot(look.xz, sun.to_sun.xz) * inverseSqrt(max(0.0001, dot(look.xz, look.xz) * dot(sun.to_sun.xz, sun.to_sun.xz)));
      let halo = 0.06 + 0.38 * smoothstep(0.64, 0.98, sunward);
      let cloud = ambient_from(vec3f(0.0, 1.0, 0.0)) * vec3f(1.65, 2.08, 3.16);
      let visible = smoothstep(0.02, 0.36, r.y);
      sky = mix(sky, cloud, lit * halo * (0.71 + 0.54 * visible));
    }
  }
  let uneven = sqrt(0.5 * along) * (1.0 - 0.40 * bank_view);
  let margin = smoothstep(1.2, 14.0, p.bed);
  let sea = mix(water.paint.w * 0.82, 1.0 - pow(1.0 - water.paint.w, 1.54), margin);
  let strength = mix(sea, 1.0 - pow(1.0 - water.paint.w, 3.7), fresh);
  let mirror = (0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * uneven)) / (1.0 + 22.7 * pow(uneven, 1.5))) * strength;

  // the sun in it
  let half_way = normalize(view + sun.to_sun.xyz + vec3f(0.0, 0.00001, 0.0));
  let a2 = rough * rough;
  let nh = saturate(dot(n, half_way));
  let nl = saturate(dot(n, sun.to_sun.xyz));
  let spread = nh * nh * (a2 - 1.0) + 1.0;
  let vis = 0.5 / max(nl * sqrt(facing * facing * (1.0 - a2) + a2) + facing * sqrt(nl * nl * (1.0 - a2) + a2), 0.001);
  // Stretch the sun path by the unresolved slopes along the view.
  let tangent = normalize(cross(n, view) + vec3f(0.00001, 0.0, 0.0));
  // A veil of high cloud leaves no sharp image of the sun to mirror, only
  // a halo some ten degrees wide with a small part of its light.
  let axes = clamp(vec2f(across, along) + floor2 + 0.0076 * veil, vec2f(0.00015), vec2f(0.5625));
  let h = vec2f(dot(half_way, tangent), dot(half_way, cross(n, tangent)));
  let norm = nh * nh + dot(h * h, 1.0 / axes);
  let lobe = select(a2 / (spread * spread), 1.0 / max(0.00001, sqrt(axes.x * axes.y) * norm * norm), sea_water);
  // That halo has the pale colour of the cloud and not the sun's.
  let halo = mix(sunny, dot(sunny, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.90, 0.99, 1.10), veil);
  let glint = halo * mix(1.0, select(0.11, 0.03, sea_water), veil) * min(lobe / PI * vis * nl * (0.02 + 0.98 * pow(1.0 - saturate(dot(view, half_way)), 5.0)), mix(400.0, 9.0, veil));
  // In the shallows a dark bank takes the place of part of the sky. Keep the direct sun and white caps.
  let bank = (1.0 - smoothstep(0.20, 1.35, p.bed)) * water.banks.x;
  let shaded = mix(vec3f(1.0), stones, bank);
  var color = mix(inside * mix(shaded, vec3f(1.0), max(fresh, shelf)), sky * shaded, mirror) + glint;

  // Fresh crests and last turn's lace have the same substance as a river.
  let fresh_foam = max(much, local.foam * local.share);
  let old_foam = max(p.old, local.old * local.share);
  // Measure the current on both sides of a pixel, even at the edge of a
  // raft. A tight turn must not fold the raft over itself.
  var drift = mix(water.wind.xy * 0.02, local.flow, local.share);
  let gx = dpdx(drift);
  let gy = dpdy(drift);
  shear = vec4f(gx, gy);
  let strain = max(length(gx) / max(length(dpdx(p.web.xy)), 0.00001),
                   length(gy) / max(length(dpdy(p.web.xy)), 0.00001));
  drift *= min(1.0, 0.4 / max(strain, 0.001));
  if (fresh_foam + old_foam > 0.01) {
    let width = max(p.web.z, 0.0001);
    let froth = foam_at(p.web.xy, drift, fresh_foam, old_foam, far, vec2f(width, 0.0), vec2f(0.0, width));
    let top = normalize(n - vec3f(froth.lean.x, 0.0, froth.lean.y));
    let air = max(local.air * local.share, froth.air * froth.cover);
    // Small waves leave no air. The rest lies under the torn lip,
    // with the colour of the water above it.
    let broken = smoothstep(0.15, 0.30, water.rest.y) * froth.cover;
    let bubbles = select(air, min(air, broken), sea_water);
    let milk = milky(vec3f(0.0), bubbles * bubbles);
    let tint = select(day, scatter * exp(-water.absorbs.rgb * 1.6), sea_water);
    color = mix(color, tint * milk / (milk + 1.0), bubbles * 0.26);
    let lit = sunny / PI * saturate(dot(top, sun.to_sun.xyz)) + ambient_from(top);
    color = mix(color, water.paint.rgb * lit * froth.colour, froth.cover);
  }
  // it goes out at the shore without an edge
  if (sea_water && (risen < 0.28 || frame.more.x > 0.0)) {
    let night = smoothstep(0.0, 0.25, frame.more.x);
    let twilight = max(night, 1.0 - smoothstep(0.10, 0.28, risen));
    // Where warm and blue sky meet, let the red end fade first.
    color.r -= twilight * max(min(color.r, color.b) - color.g, 0.0);
    // Leave room for glints above diffuse white. Scale the whole
    // reflection and foam together so the brightest crests keep their hue.
    let peak = max(color.r, max(color.g, color.b));
    let limit = 2.0 * luminance;
    color *= mix(1.0, min(1.0, limit / max(peak, 0.000001)), night);
  }
  return vec4f(min(through_air(color, p.place), vec3f(20000.0)), smoothstep(0.0, water.absorbs.w, deep));
}
