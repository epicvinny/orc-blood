// The strip follows the cuts. Each layer and each tile contains linear numbers.
@group(3) @binding(0) var current: texture_2d_array<f32>;
@group(3) @binding(1) var drift_lines: texture_2d<f32>;
@group(3) @binding(2) var ripple_tile: texture_2d<f32>;

struct Ribbon {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  // Downstream along x and z, metres along and aside.
  @location(1) down: vec4f,
  // A chart gives beat, UV and first speed. Otherwise current, foam and height.
  @location(2) runs: vec4f,
  // Slope along x and z, share of sea, depth.
  @location(3) lies: vec4f,
  @location(4) old: vec4f,
  @location(5) trail: f32,
}

// The same standing wave as kit/river.blood for a river made of cells.
fn heave(far: f32, side: f32) -> f32 {
  let t = water.rest.w;
  return sin(far * 1.9 + 1.3 * sin(side * 0.9) + 0.5 * sin(t * 1.1)) * 0.45
       + sin(far * 3.7 - side * 1.7 + t * 2.3) * 0.3 + sin(far * 0.83 + side * 2.3 - t * 1.7) * 0.25;
}

@vertex fn vs(@location(0) at: vec4f, @location(1) down: vec4f, @location(2) runs: vec4f, @location(3) lies: vec4f) -> Ribbon {
  let mapped = runs.w < 0.0;
  var place = at.xyz - sun.eye.xyz;
  if (!mapped) { place.y += heave(at.w, down.z) * runs.z; }
  if (lies.z > 0.0) {
    let under = textureSampleLevel(bed, soft_, water.bed.xy + place.xz * water.bed.zw, 0.0);
    let part = 1.0 - exp(-max(water.foam.z - under.x, 0.0) * water.foam.w);
    let sea = lifted(place.xz, u32(water.rest.z), 0.3).by * part;
    place = mix(place, vec3f(place.x + sea.x, water.rest.x + sea.y + surf_at(under.y, at.xz).x, place.z + sea.z), lies.z);
  }
  place.y += stirred(place.xz).z;
  let local = live_at(at.xz);
  place.y += local.rise * local.share;
  let goes = select(vec2f(down.x * down.w - down.y * runs.x, down.y * down.w + down.x * runs.x), down.xy * runs.z, mapped);
  let old = then_at(place - vec3f(goes.x, dot(goes, lies.xy), goes.y) * water.past.w);
  return Ribbon(frame.matrix * vec4f(place, 1.0), place, vec4f(down.xy, at.w, down.z), vec4f(down.w, runs.xyz), lies, old, runs.w);
}

fn covers(r: Ribbon, deep: f32) -> f32 {
  return smoothstep(0.0, min(0.10, water.absorbs.w), deep) * (1.0 - smoothstep(0.55, 1.0, r.lies.z));
}
fn coverage(r: Ribbon) -> f32 { return covers(r, r.lies.w); }

fn crossing(r: Ribbon, view: vec3f) -> f32 {
  return abs(dot(view, normalize(vec3f(-r.lies.x, 1.0, -r.lies.y))));
}

// Each line changes while it has no weight. Keep the sum of the
// squared weights at one or the water goes flat twice per turn.
fn wave_weights(beat: f32) -> vec2f {
  // The speed changes over the whole interval between two cuts.
  // Leave a quarter of a beat clear on either side of the change.
  let a = smoothstep(0.28, 0.72, 1.0 - abs(fract(beat) * 2.0 - 1.0));
  return normalize(vec2f(a, 1.0 - a));
}

// Only a surveyed line has one speed along its whole length. In a
// changing current carry a patch for at most a quarter of a second.
fn wave_age(beat: f32) -> vec2f {
  return (fract(vec2f(beat, beat + 0.5)) - 0.5) * 0.5;
}

fn wave_steepness(speed: f32, depth: f32, grade: f32, unrest: f32) -> f32 {
  let shoal = 1.0 - smoothstep(0.18, 1.2, depth);
  let rush = smoothstep(0.20, 2.35, speed);
  let broken = smoothstep(0.02, 0.28, grade + unrest * 1.5);
  return (0.05 + rush * (0.15 + 0.05 * shoal) + 0.09 * broken) * smoothstep(0.0, 0.09, depth);
}

// A pixel crossing a crest sees the mean tilt. Keep the missing
// variance for the reflection, including where a chart folds back.
fn wave_share(pixel: f32, length_: f32) -> f32 {
  return 1.0 - smoothstep(0.10, 0.55, pixel / length_);
}

fn wave_pair(a: vec2f, b: vec2f, beat: f32, span: f32, pixel: f32) -> vec2f {
  let scale = f32(textureDimensions(ripple_tile).x) / span;
  let level = log2(max(1.0, pixel * scale));
  let seed = vec2f(0.618, 0.755);
  let x = textureSampleLevel(ripple_tile, repeated, a / span + fract(floor(beat) * seed), level).xy;
  let y = textureSampleLevel(ripple_tile, repeated, b / span + fract(floor(beat + 0.5) * seed + 0.37), level).xy;
  let w = wave_weights(beat);
  return (x - 0.5) * w.x + (y - 0.5) * w.y;
}

fn wave_pixel(a: vec2f, b: vec2f, w: vec2f) -> f32 {
  let x = max(length(dpdx(a)), length(dpdy(a)));
  let y = max(length(dpdx(b)), length(dpdy(b)));
  return length(vec2f(x, y) * w);
}

fn stream_axes(p: vec2f, go: vec2f) -> vec2f {
  return go * p.y + vec2f(-go.y, go.x) * p.x;
}

// Find the slope in metres even at a grazing angle. A film can end
// within one pixel. Limit that normal before it can turn upside down.
fn film_slope(x: vec2f, y: vec2f) -> vec2f {
  let d = x.x * y.y - x.y * y.x;
  let rise = vec2f(dpdx(film_height), dpdy(film_height));
  let slope = vec2f(y.y * rise.x - x.y * rise.y, x.x * rise.y - y.x * rise.x);
  return slope * sign(d) / max(abs(d) + 1.6 * length(slope), 0.00000001);
}

// Small whirls that bend the strands. The straight blend between texels
// would crease every strand at the same few centimetres, like a seam.
fn eddies(uv: vec2f) -> vec2f {
  let size = vec2f(textureDimensions(lace, 4));
  let p = uv * size - 0.5;
  let f = fract(p);
  return textureSampleLevel(lace, repeated, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / size, 4.0).ba - 0.5;
}

@fragment fn fs(r: Ribbon) -> @location(0) vec4f {
  let far = max(length(r.place), 0.0001);
  let view = -r.place / far;
  let down = crossing(r, view);
  let world = r.place + sun.eye.xyz;
  let time = water.rest.w;
  let way = normalize(r.down.xy);
  let across = vec2f(-way.y, way.x);
  let mapped = r.trail < 0.0;
  let uv = r.runs.yz;
  let ux = dpdx(uv);
  let uy = dpdy(uv);
  var flow = r.runs.xy;
  var white = mix(r.trail, r.runs.z, 0.32);
  var air = white;
  var lines = vec4f(0.0);
  if (mapped) {
    let chart = textureSampleGrad(current, soft_, uv, 0, ux, uy);
    flow = chart.xy * vec2f(10.0, 8.0) - vec2f(2.0, 4.0);
    white = chart.z * 1.5;
    air = chart.w * 1.5;
    lines = textureSampleLevel(drift_lines, soft_, uv, 0.0);
  }
  let live = live_at(world.xz);
  flow += vec2f(dot(live.flow, way), dot(live.flow, across)) * live.share;
  let speed = length(flow);
  let direction = mix(vec2f(1.0, 0.0), flow / max(speed, 0.05), saturate(speed * 3.0));
  let go = direction / max(length(direction), 0.0001);
  let gx = dpdx(r.place.xz);
  let gy = dpdy(r.place.xz);
  let pixel = max(length(gx), length(gy));
  let beat = time * 2.0;
  let age = wave_age(beat);
  let a = r.down.wz - flow.yx * age.x;
  let b = r.down.wz - flow.yx * age.y;
  // A chart gives seconds from each line and one constant speed on
  // that line. A stream without a chart uses the two short rides too.
  let drift = select(beat, r.runs.x * 0.5, mapped);
  let first = select(a, vec2f(lines.y, (lines.x - time) * r.runs.w), mapped);
  let second = select(b, vec2f(lines.w, (lines.z - time) * -r.trail), mapped);
  let large = wave_pixel(first, second, wave_weights(drift));
  let small = wave_pixel(a, b, wave_weights(beat));
  let stretch = smoothstep(1.3, 2.4, large / max(pixel, 0.00001));

  // The standing pillows move much less than the water passing over them.
  var still = vec2f(dot(r.lies.xy, way), dot(r.lies.xy, across));
  var lip = 0.0;
  var threads = 0.0;
  var rest = r.runs.w;
  var deep = r.lies.w;
  let sx = dpdx(r.down.zw);
  let sy = dpdy(r.down.zw);
  if (mapped) {
    let wobble = eddies(r.down.wz * vec2f(0.11, 0.09) + time * vec2f(0.021, -0.33)) * 1.2;
    let shift = (ux * sx + uy * sy) / max(sx * sx + sy * sy, vec2f(0.0000001));
    let relief = textureSampleGrad(current, soft_, uv + shift * wobble * vec2f(0.34, 0.20) * saturate(speed), 1, ux, uy);
    let slope = relief.xy * 2.0 - 1.0;
    // The ribbon follows the standing waves over the bed. Its slopes
    // carry their crests even where the current map was smoothed flat.
    let surveyed = slope * abs(slope) * 2.5 * (1.0 + wobble.y * 1.1 * saturate(speed * 0.7));
    still = mix(surveyed, still, 0.84 * (1.0 - smoothstep(0.18, 0.50, abs(still.x))));
    rest = relief.z * relief.z * 0.40;
    deep = relief.w * 2.5;
    // Before a short drop the sheet bends while the water just
    // upstream still lies flat. The first bubbles trail below that lip.
    let drop = smoothstep(0.28, 0.70, -dot(r.lies.xy, way)) * (1.0 - smoothstep(2.2, 3.4, speed));
    if (drop > 0.0) {
      let back = vec2f(3.0 / f32(textureDimensions(current).x), 0.0);
      let before = textureSampleLevel(current, soft_, uv - back, 1, 0.0).x * 2.0 - 1.0;
      let bent = smoothstep(0.04, 0.34, -before * abs(before) * 2.5);
      lip = drop * (1.0 - bent) * (1.0 - smoothstep(0.10, 0.34, air)) * (1.0 - smoothstep(0.25, 0.70, white));
      threads = drop * bent;
    }
  }
  // Stretch the rafts along the run. Count the vertical drop as well as
  // the distance downstream so a steep face does not smear into a curtain.
  let grade = min(abs(dot(r.lies.xy, way)), 1.7);
  // A standing crest faces upstream on one side. Only the downhill
  // face carries a thin sheet, and only a fast one breaks into streaks.
  let falling = smoothstep(0.18, 0.78, -dot(r.lies.xy, way));
  let pool = (1.0 - smoothstep(0.045, 0.20, grade)) * (1.0 - smoothstep(1.0, 2.1, speed));
  drawn_out = 0.24;
  scattered = pool * (1.0 - smoothstep(0.37, 0.64, white));
  let broken = smoothstep(1.4, 3.6, speed);
  let near = (1.0 - smoothstep(5.0, 15.0, far)) * (1.0 - falling);
  // Long crests lie across the stream. In the shallows, water
  // pouring round a stone sets up a second train pinned to the bed.
  let steepness = wave_steepness(speed, deep, grade, rest);
  let strength = steepness * water.banks.w * (1.0 - 0.74 * lip);
  let chop = mix(0.44, 1.12, smoothstep(0.05, 0.24, steepness));
  let pinned = max(stretch, 0.65 * smoothstep(0.03, 0.25, grade + abs(still.y) + rest));
  // The short crests carry most of the tilt. Led by the long ones the
  // mirrored sky stands in broad flat patches.
  let amplitudes = normalize(vec3f(1.0 - pinned, chop * 2.0, pinned));
  let sweep = speed / 120.0;
  let broad = max(large, 0.75 * pixel);
  let fine = max(small, 0.75 * pixel);
  let visible = amplitudes * vec3f(wave_share(max(broad, sweep), 0.20),
    wave_share(max(fine, sweep), 0.08), wave_share(pixel, 0.16));
  let long_crest = wave_pair(first, second, drift, 2.0, broad);
  let short_crest = from_tile(wave_pair(across_tile(a), across_tile(b), beat + 2.0, 0.80, fine));
  let level = log2(max(1.0, pixel * f32(textureDimensions(ripple_tile).x) / 1.6));
  let standing = textureSampleLevel(ripple_tile, repeated, r.down.wz / 1.6, level).xy - 0.5;
  // The tile stores tilts about half. Convert its typical spread of
  // 0.18 to unit slope before applying the strength of the current.
  let waves = visible.x * long_crest + visible.y * short_crest + visible.z * standing;
  let ripples = stream_axes(waves, go) * (5.5 * strength);
  let variance = strength * strength * saturate(1.0 - dot(visible, visible));
  // Bends much longer than they are deep: the strands swing and never fold.
  let sway = eddies(r.down.wz * vec2f(0.047, 0.026) + time * vec2f(0.006, -0.040)) * 0.62;
  falls = falling;
  let p = vec2f(r.down.w + sway.x * 0.85 * saturate(speed) * (1.0 - 0.9 * falling), (r.down.z - world.y) * drawn_out);
  let dx = dpdx(p);
  let dy = dpdy(p);
  let ring = stirred(r.place.xz);
  // At the lip the water is still clear. A broken sheet picks up air
  // as it drops, then the air remains in the returning water at its foot.
  // Behind a stone a fall has fewer threads, never none.
  let beside = 1.0 - smoothstep(9.0, 17.0, far);
  white = max(white * mix(1.0, mix(0.49, 0.75, beside), falling), falling * (0.10 + 0.14 * broken));
  let torn = smoothstep(0.22, 0.72, white) * falling * broken;
  let boiled = smoothstep(0.66, 1.20, air) * smoothstep(0.68, 1.08, white) * (1.0 - falling);
  // Air leaves the returning water before the last rafts disappear.
  // Follow the measured trail through the pool, including its bends.
  let tail = pool * smoothstep(0.27, 0.61, deep) * smoothstep(0.035, 0.19, white)
    * (1.0 - smoothstep(0.10, 0.38, air)) * mix(0.087, 0.275, smoothstep(0.22, 0.80, speed));
  // The same trail of bubbles is spread through less water over a shelf.
  let plume = mix(1.25, 1.0, smoothstep(0.75, 1.08, deep));
  let gathered = pool * smoothstep(0.35, 0.76, deep) * plume;
  let supply = white * mix(0.82, 0.96, smoothstep(0.10, 0.62, white)) * (1.0 + 0.20 * gathered);
  let rafts = max(supply * (1.0 - 0.82 * lip), threads * 0.45);
  let fresh = max((rafts + torn * 0.21 + boiled * 0.18 + tail) * water.banks.z, wake_foam(ring.w)) + live.foam * live.share;
  // Once it falls, the water flies straight on.
  let goes = mix(flow, vec2f(max(r.runs.w, 1.0), flow.y * 0.15), falling * select(0.0, 1.0, mapped));
  let carries = goes.yx * vec2f(1.0, drawn_out * (1.0 + grade));
  shear = vec4f(dpdx(carries), dpdy(carries));
  var foam = foam_at(p, carries, fresh, live.old * live.share, far, dx, dy);
  let rim = film_slope(gx, gy) * near;
  // The steep side away from the sun lies in the shadow of the heap.
  let shade = max(dot(rim, sun.to_sun.xz), 0.0);
  foam.colour *= 1.0 - shade * 0.65;
  let distance = saturate(far / 260.0);
  let slope = still + stream_axes(foam.lean, go);
  let base = slope * (mix(1.0, 0.55, distance) / (1.0 + 0.12 * length(slope)));
  let lean = base.x * way + base.y * across + ring.xy + live.lean * live.share + rim;
  let tilt = (ripples.x * way + ripples.y * across) * (1.0 - 0.42 * foam.rough);
  let n = normalize(vec3f(-lean.x - tilt.x, 1.0, -lean.y - tilt.y));
  let ray = reflect(-view, normalize(vec3f(-lean.x, 1.0, -lean.y)));
  // The slow surface keeps the bank in place. Only slopes smaller than
  // a pixel widen a facet's reflection. A grazing view narrows it across.
  let spread = sqrt(variance);
  let cone = spread * vec2f(down, 1.0);
  let churn = smoothstep(0.55, 2.3, speed) * saturate(deep * 9.0);
  let rough = mix(min(0.075 + 0.12 * distance + 0.34 * spread + 0.04 * churn, 0.42), 0.55, foam.rough);
  // The same strands feed the bubbles just below the surface. A long
  // trail of old air in the chart cannot cloud a clear gap between them.
  let supply_below = max(air * (1.0 - 0.80 * lip), live.air * live.share);
  let bubbles = air_below(supply_below, foam.cover, foam.air);
  let bed_lean = r.lies.xy + tilt + ring.xy + live.lean * live.share;
  let facets = smoothstep(0.0, 0.062, strength * length(visible)) * (1.0 - foam.rough);
  let reach = Reach(lip, facets);
  let colour = river_light(r, view, n, ray, rough, bubbles, foam, far, down, cone, reach, bed_lean, churn);
  // Where a fall runs thin it tears into threads over the wet rock.
  let sheet = r.lies.w + falling * (0.01 + 0.08 * foam.cover);
  return vec4f(colour.rgb, colour.a * covers(r, sheet) * step(-1.0, ring.w));
}

fn sky_gap(rise: f32, elevation: f32, spread: f32) -> f32 {
  // A wide opening. A narrow one gives each ripple a single flat tone.
  return smoothstep(0.04, 0.26, elevation) * smoothstep(0.0, 0.34 + spread, rise);
}

// Only a crest tilted above the mean ray can open a gap above a
// dark bank. Outside the picture the sky still has its own colour.
fn facet_light(uv: vec2f, start: f32, ray: vec3f, blur: f32, gap: f32, bank: vec3f) -> vec3f {
  // The bank hides the low sky. What a facet finds above the bank is the
  // higher, bluer part, also when the horizon glows at dusk.
  let above = normalize(vec3f(ray.x, max(ray.y, 0.50), ray.z));
  let dome = sky_along(above, blur);
  let sky = mix(frame.horizon.rgb, frame.sky.rgb, smoothstep(0.0, 0.74, above.y));
  let opening = max(dome, sky) * (1.35 + 2.0 * gap);
  let outside = mix(bank, opening, gap);
  let front = dot(ray, frame.ahead.xyz);
  if (front <= 0.01 || water.more.w <= 0.0) { return outside; }
  let right = frame.right.xyz;
  let up = frame.up.xyz;
  let p = vec2f(dot(ray, right) / dot(right, right), -dot(ray, up) / dot(up, up));
  let end = 0.5 + 0.5 * p / front;
  let depth = metres_ahead(mix(uv, end, front / (front + 0.5)));
  let at = mix(uv, end, saturate(1.0 - start / depth));
  let edge = abs(at * 2.0 - 1.0);
  let in_view = 1.0 - smoothstep(0.84, 1.04, max(edge.x, edge.y));
  let behind = smoothstep(0.0, 0.15 * start, depth - start);
  let level = log2(1.0 + blur * blur * f32(textureDimensions(scene).y));
  let hit = textureSampleLevel(scene, soft_, saturate(at), level).rgb;
  return mix(outside, hit, water.more.w * in_view * behind * smoothstep(0.01, 0.15, front));
}

fn air_below(supply: f32, cover: f32, grain: f32) -> f32 {
  return saturate(supply * smoothstep(0.03, 0.52, cover) * (0.20 + grain));
}

struct Reach { lip: f32, broken: f32 }

// Bubbles scatter light from a wide cone. A low sun can still glint
// in the surface when very little of the sky illuminates the foam.
fn foam_light(light: vec3f) -> vec3f {
  let sky = dot(frame.sky.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let dome = mix(frame.sky.rgb, frame.horizon.rgb, 0.35);
  return mix(min(light, dome), light, smoothstep(0.004, 0.13, sky));
}

// Coefficients per metre. The same light reaches the bubbles and the raft.
fn river_light(r: Ribbon, view: vec3f, n: vec3f, ray: vec3f, rough: f32, air: f32, foam: Foam, far: f32, down: f32, cone: vec2f, reach: Reach, bed_lean: vec2f, churn: f32) -> vec4f {
  let uv = r.at.xy * frame.size.zw;
  let here = max(dot(r.place, frame.ahead.xyz), 0.0001);
  let path = max((metres_ahead(uv) / here - 1.0) * far, 0.0);
  let depth = path * max(down, 0.15);
  // The bend grows with the thickness of the water. Ease it out at an
  // edge or in front of a post so a ripple never drags dry land under.
  let wet = min(depth, max(r.lies.w, 0.0));
  let shift = bed_lean * (0.24 * wet / (1.0 + length(bed_lean)));
  let right = frame.right.xyz;
  let up = frame.up.xyz;
  let bend = vec2f(dot(shift, right.xz) / dot(right, right), -dot(shift, up.xz) / dot(up, up));
  let offset = bend * (0.5 / max(here, 0.5));
  let into = uv + offset * smoothstep(vec2f(0.0), abs(offset) + 0.001, min(uv, 1.0 - uv));
  let under = mix(uv, into, smoothstep(0.0, 0.12, metres_ahead(into) - here));
  let footprint = wet * (0.002 + 0.004 * churn + 0.16 * cone.y) * frame.size.y / (max(here, 0.5) * length(up));
  let bed = textureSampleLevel(scene, soft_, under, min(log2(max(1.0, footprint)), 3.0)).rgb * water.gravel.rgb;
  let stone = bed * vec3f(0.74, 0.82, 0.78);
  let day = sun_on(r.place, r.at.xy);
  let nl = saturate(dot(n, sun.to_sun.xyz));
  let sky = ambient_from(vec3f(0.0, 1.0, 0.0));
  // Light reaches the bubbles from all sides. Direct sun alone would paint them lime.
  let pale = mix(day, vec3f(dot(day, vec3f(0.2126, 0.7152, 0.0722))) * vec3f(0.97, 1.0, 1.02), 0.7);
  let lit = foam_light(pale * (max(sun.to_sun.y, 0.0) / PI) + sky);
  // Light travels to the stones and back. Clear pools lose red first,
  // while air below a breaker returns more of the incident light.
  // Clear mountain water: the bed shows through two or three metres, and a deep
  // pool returns so little light that it goes dark teal instead of milky green.
  let scatter = milky(vec3f(0.0080, 0.0205, 0.0205), air);
  let absorb = vec3f(0.42, 0.135, 0.15) * (1.0 - 0.60 * air);
  let extinction = scatter + absorb;
  let travel = min(path, wet * inverseSqrt(0.4375 + 0.5625 * down * down));
  let kept = exp(-extinction * travel);
  let inside = stone * kept * exp(-extinction * wet) + lit * scatter / extinction * (1.0 - kept);
  let facing = saturate(dot(view, n));
  let spec = 0.255 * (1.0 - 0.75 * foam.rough);
  let fresnel = mix(0.08 * spec, 1.0, pow(1.0 - facing, 5.0));
  // Follow the long wave to the bank. The short crests carry their
  // own sky and bank detail, even on an overcast day.
  let blunt = max(rough * rough, cone.x);
  let wide = normalize(vec3f(ray.x, max(ray.y, 0.012), ray.z));
  var mirror = mirror_cone(uv, here, wide, max(blunt, 0.44 * cone.y), vec2f(blunt, blunt + cone.y));
  if (reach.broken > 0.0) {
    let reflected = reflect(-view, n);
    let fine = normalize(vec3f(reflected.x, max(reflected.y, 0.012), reflected.z));
    let gap = sky_gap(fine.y - wide.y, fine.y, cone.y);
    let facet = facet_light(uv, here, fine, max(rough, sqrt(cone.y)), gap, mirror);
    mirror = mix(mirror, facet, reach.broken);
  }
  let half_way = normalize(view + sun.to_sun.xyz + vec3f(0.00001));
  let nh = saturate(dot(n, half_way));
  // A veil of high cloud leaves only a broad dim halo to mirror, as on the sea.
  let veil = smoothstep(0.35, 0.92, frame.tone.z);
  let a2 = max(rough * rough * rough * rough, 0.00004) + cone.y * cone.y + 0.015 * veil;
  let spread = nh * nh * (a2 - 1.0) + 1.0;
  let halo = mix(day, dot(day, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.90, 0.99, 1.10), veil);
  let glint = halo * mix(0.6, 0.11, veil) * min(a2 * fresnel * nl / (PI * spread * spread * max(4.0 * facing * nl, 0.04)), mix(32.0, 3.0, veil));
  // Small smooth sheets transmit the colour of the water behind the
  // lip. A bright reflection on every narrow rib looks like white hair.
  let sheet = max(reach.lip, falls * (1.0 - smoothstep(0.005, 0.09, air)));
  let shine = 1.0 - 0.77 * sheet;
  let clear = mix(inside, mirror, fresnel * (1.0 - rough * 0.60) * saturate(3.0 * water.paint.w) * shine)
    + glint * shine + lit * vec3f(0.008, 0.023, 0.016) * sheet;
  // Inside deep foam light also arrives through the adjacent crests.
  // Only scatter incident light, including under an overhang or after dark.
  let pile = smoothstep(0.25, 0.93, air) * foam.cover;
  let bounce = mix(ambient_from(n), sky, pile * 0.55) + sky * pile * 0.52;
  let white = vec3f(0.86, 0.92, 0.95) * mix(foam.colour, vec3f(0.94), pile * 0.36)
    * foam_light(day * (nl / PI) + bounce);
  // Threads of air hang in the clear lip. Without them it is a sheet of green paint.
  let hanging = smoothstep(0.55, 1.15, foam.air);
  let glass = mix(clear, clear * vec3f(0.70, 0.90, 0.84)
    + lit * (vec3f(0.030, 0.045, 0.037) + vec3f(0.115, 0.125, 0.115) * hanging), reach.lip);
  // At a distance the spray and the falling sheet share a pixel.
  let spray = smoothstep(10.0, 22.0, far) * falls * (1.0 - reach.lip);
  let result = mix(glass, white * (1.0 - 0.15 * falls), foam.cover) + sky * (0.12 * spray);
  // A thin fall ends in threads at the rock and not in a shade.
  let steep = smoothstep(0.22, 0.94, length(r.lies.xy));
  return vec4f(min(through_air(result, r.place), vec3f(20000.0)), smoothstep(0.0, water.absorbs.w * mix(1.0, 0.15, steep), depth + steep * 0.05 * (foam.cover - 0.3)));
}
