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

// Two trains on each line drift past one another even in a steady flow.
fn two_scales(p: vec2f, seed: vec2f, run: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let step_ = vec2f(0.5257, 0.8507) * (water.rest.w * run);
  let big = textureSampleGrad(ripple_tile, repeated, (p + step_ * 0.16) / 2.3 + seed, dx / 2.3, dy / 2.3);
  let small = textureSampleGrad(ripple_tile, repeated, (p - step_ * 0.12) / 1.31 + seed.yx, dx / 1.31, dy / 1.31);
  return (big.xy + small.xy - 1.0) * 2.0;
}

fn stream_axes(p: vec2f, go: vec2f) -> vec2f {
  return go * p.y + vec2f(-go.y, go.x) * p.x;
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
  var lines = vec4f(r.down.z, r.down.w, r.down.z, r.down.w);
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
  let beat = select(r.down.z * 0.06, r.runs.x * 0.5, mapped);
  let wa = smoothstep(0.10, 0.90, 1.0 - abs(fract(beat) * 2.0 - 1.0));
  let gain = inverseSqrt(wa * wa + (1.0 - wa) * (1.0 - wa));
  let runs = select(vec2f(speed), vec2f(r.runs.w, -r.trail), mapped);
  let a = across_tile(vec2f(lines.y, (lines.x - time) * runs.x));
  let b = across_tile(vec2f(lines.w, (lines.z - time) * runs.y));
  let seed = vec2f(0.618, 0.755);
  let first = two_scales(a, fract(floor(beat) * seed), runs.x, dpdx(a), dpdy(a));
  let second = two_scales(b, fract(floor(beat + 0.5) * seed + 0.37), runs.y, dpdx(b), dpdy(b));
  var ripples = stream_axes(from_tile(mix(second, first, wa)), go) * (0.55 * gain);

  // The standing pillows move much less than the water passing over them.
  var still = vec2f(dot(r.lies.xy, way), dot(r.lies.xy, across));
  var rest = r.runs.w;
  var deep = r.lies.w;
  let sx = dpdx(r.down.zw);
  let sy = dpdy(r.down.zw);
  if (mapped) {
    let wobble = eddies(r.down.wz * vec2f(0.11, 0.09) + time * vec2f(0.021, -0.33)) * 1.2;
    let shift = (ux * sx + uy * sy) / max(sx * sx + sy * sy, vec2f(0.0000001));
    let relief = textureSampleGrad(current, soft_, uv + shift * wobble * vec2f(0.34, 0.20) * saturate(speed), 1, ux, uy);
    let slope = relief.xy * 2.0 - 1.0;
    still = slope * abs(slope) * 2.5 * (1.0 + wobble.y * 1.1 * saturate(speed * 0.7));
    rest = relief.z * relief.z * 0.40;
    deep = relief.w * 2.5;
  }
  ripples *= (mix(0.12, 1.35, smoothstep(0.2, 2.4, speed)) + rest * 4.0) * saturate(deep * 9.0) * water.banks.w;

  // Stretch the rafts along the run. Count the vertical drop as well as
  // the distance downstream so a steep face does not smear into a curtain.
  let grade = min(abs(dot(r.lies.xy, way)), 1.7);
  let falling = smoothstep(0.22, 0.94, grade);
  drawn_out = 0.24;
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
  white = max(white * mix(1.0, 0.56, falling), 0.30 * falling);
  let torn = smoothstep(0.28, 0.73, white) * falling;
  let boiled = smoothstep(0.66, 1.20, air) * smoothstep(0.68, 1.08, white);
  let rafts = white * mix(0.82, 0.96, smoothstep(0.10, 0.62, white));
  let fresh = max((rafts + torn * 0.32 + boiled * 0.14) * water.banks.z, wake_foam(ring.w)) + live.foam * live.share;
  // Once it falls, the water flies straight on.
  let goes = mix(flow, vec2f(max(r.runs.w, 1.0), flow.y * 0.15), falling * select(0.0, 1.0, mapped));
  let carries = goes.yx * vec2f(1.0, drawn_out * (1.0 + grade));
  shear = vec4f(dpdx(carries), dpdy(carries));
  let foam = foam_at(p, carries, fresh, live.old * live.share, far, dx, dy);
  let distance = saturate(far / 260.0);
  var slope = still + ripples * (1.0 - 0.7 * foam.rough) + stream_axes(foam.lean, go);
  slope *= mix(1.0, 0.55, distance);
  slope /= 1.0 + 0.12 * length(slope);
  let lean = slope.x * way + slope.y * across + ring.xy + live.lean * live.share;
  var n = normalize(vec3f(-lean.x, 1.0, -lean.y));
  var ray = reflect(-view, n);
  if (ray.y < 0.012) {
    ray.y = max(abs(ray.y), 0.012);
    ray = normalize(ray);
    n = normalize(view + ray);
  }
  // Small waves turn the mirrored ray further from one pixel to the next than the far bank is wide.
  // Ask the water alone. The rim of a raft would make four pixels flash at once.
  let bare = (still + ripples) * mix(1.0, 0.55, distance);
  let swell = bare.x * way + bare.y * across;
  let turn_x = dpdx(swell);
  let turn_y = dpdy(swell);
  let turn = select(turn_x, turn_y, dot(turn_y, turn_y) > dot(turn_x, turn_x));
  let turns = vec3f(turn.x, 0.0, turn.y) * (-2.0 * min(1.0, 0.12 / max(length(turn), 0.0001))) * (1.0 - foam.rough);
  let churn = smoothstep(0.55, 2.3, speed) * saturate(deep * 9.0);
  let lost = smoothstep(0.03, 0.45, max(length(dx), length(dy))) * saturate(length(ripples) * 1.6);
  let rough = mix(min(mix(0.045, 0.16, distance) + rest * 0.25 + churn * 0.13 + lost * 0.12, 0.42), 0.55, foam.rough);
  let bubbles = saturate(max(air, live.air * live.share) * select(0.85, foam.air, foam.air > 0.0));
  let colour = river_light(r, view, n, ray, rough, bubbles * bubbles * bubbles, foam, far, down, turns);
  // Where a fall runs thin it tears into threads over the wet rock.
  let sheet = r.lies.w + falling * (0.02 + 0.16 * foam.cover);
  return vec4f(colour.rgb, colour.a * covers(r, sheet) * step(-1.0, ring.w));
}

fn above(ray: vec3f) -> vec3f { return normalize(vec3f(ray.x, max(ray.y, 0.012), ray.z)); }

// Coefficients per metre. The same light illuminates the milk and the raft.
fn river_light(r: Ribbon, view: vec3f, n: vec3f, ray: vec3f, rough: f32, air: f32, foam: Foam, far: f32, down: f32, turns: vec3f) -> vec4f {
  let uv = r.at.xy * frame.size.zw;
  let here = max(dot(r.place, frame.ahead.xyz), 0.0001);
  let path = max((metres_ahead(uv) / here - 1.0) * far, 0.0);
  let depth = path * max(down, 0.15);
  let bend = vec2f(dot(n, frame.right.xyz), -dot(n, frame.up.xyz));
  let offset = bend * min(path, 2.0) * 0.064 / max(here, 0.5);
  var under = uv - offset * smoothstep(vec2f(0.0), abs(offset) + 0.001, min(uv, 1.0 - uv));
  if (metres_ahead(under) < here) { under = uv; }
  let bed = textureSampleLevel(scene, soft_, under, 0.0).rgb * water.gravel.rgb;
  // Lose the dry sheen and some of the bottom colour beneath the surface.
  let stone = mix(bed, vec3f(dot(bed, vec3f(0.22, 0.68, 0.10))), 0.28) * vec3f(0.68, 0.63, 0.77);
  let day = sun_on(r.place, r.at.xy);
  let nl = saturate(dot(n, sun.to_sun.xyz));
  let sky = ambient_from(vec3f(0.0, 1.0, 0.0));
  let lit = day * (max(sun.to_sun.y, 0.0) / PI) + sky;
  let scatter = milky(vec3f(0.0042, 0.0070, 0.0056), air);
  let absorb = vec3f(0.80, 0.45, 0.57) * mix(1.0, 0.40, air);
  let extinction = scatter + absorb;
  let travel = min(path, min(depth, max(r.lies.w, 0.0)) * inverseSqrt(0.4375 + 0.5625 * down * down));
  let kept = exp(-extinction * travel);
  let inside = stone * kept * exp(-extinction * clamp(r.lies.w, 0.0, depth)) + lit * scatter / extinction * (1.0 - kept);
  let facing = saturate(dot(view, n));
  let spec = 0.255 * (1.0 - 0.75 * foam.rough);
  let fresnel = mix(0.08 * spec, 1.0, pow(1.0 - facing, 5.0));
  // Waves narrower than a pixel cut what it mirrors into slivers. Look from three places of the pixel.
  let bluntness = max(rough * rough, min(length(turns), 0.5) * 0.35);
  var mirror = mirrored(uv, here, ray, bluntness);
  if (dot(turns, turns) > 0.00002) {
    mirror += mirrored(uv, here, above(ray + turns * 0.33), bluntness) + mirrored(uv, here, above(ray - turns * 0.33), bluntness);
    mirror /= 3.0;
  }
  mirror *= 0.85;
  let half_way = normalize(view + sun.to_sun.xyz + vec3f(0.00001));
  let nh = saturate(dot(n, half_way));
  // A veil of high cloud leaves only a broad dim halo to mirror, as on the sea.
  let veil = smoothstep(0.35, 0.92, frame.tone.z);
  let a2 = max(rough * rough * rough * rough, 0.00004) + 0.015 * veil;
  let spread = nh * nh * (a2 - 1.0) + 1.0;
  let halo = mix(day, dot(day, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.90, 0.99, 1.10), veil);
  let glint = halo * mix(0.6, 0.11, veil) * min(a2 * fresnel * nl / (PI * spread * spread * max(4.0 * facing * nl, 0.04)), mix(32.0, 3.0, veil));
  let clear = mix(inside, mirror, fresnel * (1.0 - rough * 0.60) * saturate(3.0 * water.paint.w)) + glint;
  // Inside deep foam light also arrives through the adjacent crests.
  // Only scatter incident light, including under an overhang or after dark.
  let pile = smoothstep(0.25, 0.93, air) * foam.cover;
  let bounce = mix(ambient_from(n), sky, pile * 0.55) + sky * pile * 0.52;
  let white = vec3f(0.86, 0.92, 0.95) * mix(foam.colour, vec3f(0.94), pile * 0.36)
    * (day * (nl / PI) + bounce);
  let result = mix(clear, white, foam.cover);
  // A thin fall ends in threads at the rock and not in a shade.
  let steep = smoothstep(0.22, 0.94, length(r.lies.xy));
  return vec4f(min(through_air(result, r.place), vec3f(20000.0)), smoothstep(0.0, water.absorbs.w * mix(1.0, 0.15, steep), depth + steep * 0.05 * (foam.cover - 0.3)));
}
