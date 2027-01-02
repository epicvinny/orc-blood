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

fn ripples_by(p: vec2f, seed: vec2f, run: f32, at: vec2f, gx: vec2f, gy: vec2f, dx: vec2f, dy: vec2f) -> vec2f {
  let squeezed = sqrt(max(dot(dx, dx), dot(dy, dy)) / max(max(dot(gx, gx), dot(gy, gy)), 0.0000001));
  let off = smoothstep(1.3, 2.2, squeezed);
  var sum = vec2f(0.0);
  if (off < 1.0) {
    let most = sqrt(max(dot(dx, dx), dot(dy, dy)));
    sum = two_scales(p, seed, run, vec2f(most, 0.0), vec2f(0.0, most)) * (1.0 - off);
  }
  if (off > 0.0) { sum += two_scales(at, seed, 0.9, gx, gy) * off; }
  return sum;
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
  // Where the current fans out or shears, the chart's own axes are squeezed and would draw the ripples into hatching.
  // There they stand in the world instead, as boils do.
  let gx = dpdx(world.xz);
  let gy = dpdy(world.xz);
  let first = ripples_by(a, fract(floor(beat) * seed), runs.x, world.xz, gx, gy, dpdx(a), dpdy(a));
  let second = ripples_by(b, fract(floor(beat + 0.5) * seed + 0.37), runs.y, world.xz, gx, gy, dpdx(b), dpdy(b));
  var ripples = stream_axes(from_tile(mix(second, first, wa)), go) * (0.55 * gain);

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
  ripples *= (mix(0.12, 1.35, smoothstep(0.2, 2.4, speed)) + rest * 4.0) * saturate(deep * 9.0) * water.banks.w;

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
  // Short, steep faces turn the sky in and out of view at the eye.
  let near = (1.0 - smoothstep(5.0, 15.0, far)) * (1.0 - falling);
  ripples *= 1.0 + near * 0.85;
  // A texel spanning 7.5 cm leaves at least two samples per 15 cm wave.
  let level = log2(f32(textureDimensions(ripple_tile).x) * (0.075 / 2.3));
  // The long waves stand over the bed. Moving a world tile in one
  // direction would carry the reflection upstream beyond a bend.
  let long = textureSampleLevel(ripple_tile, repeated, world.xz / 2.3, level).xy - 0.5;
  // In quiet water a dark bank reflected among the glints also breaks
  // into lines. Gather the shortest waves in the width of the reflection.
  let calm = near * (1.0 - smoothstep(0.45, 1.35, speed));
  ripples = mix(ripples, vec2f(dot(long, way), dot(long, across)) * (0.65 * water.banks.w), 0.80 * calm);
  ripples *= 1.0 - falling * 0.60 * (1.0 - broken);
  ripples *= 1.0 - 0.74 * lip;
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
  var slope = still + ripples * (1.0 - 0.7 * foam.rough) + stream_axes(foam.lean, go);
  slope *= mix(1.0, 0.55, distance);
  slope /= 1.0 + 0.12 * length(slope);
  let lean = slope.x * way + slope.y * across + ring.xy + live.lean * live.share + rim;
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
  let tilt = turn * (min(1.0, 0.12 / max(length(turn), 0.0001)) * (1.0 - foam.rough));
  // A facet leaning along the view sends the ray up and down the bank. Across a grazing view it hardly turns it.
  let heading = view.xz / max(length(view.xz), 0.0001);
  let along = dot(tilt, heading);
  let cone = vec2f(length(tilt - heading * along) * saturate(dot(n, view)), abs(along)) * 1.6;
  let churn = smoothstep(0.55, 2.3, speed) * saturate(deep * 9.0);
  let lost = smoothstep(0.03, 0.45, max(length(dx), length(dy))) * saturate(length(ripples) * 1.6);
  let rough = mix(min(mix(0.045, 0.16, distance) + rest * 0.25 + churn * 0.13 + lost * 0.12 + calm * 0.085, 0.42), 0.55, foam.rough);
  let settled = air * (1.0 - 0.80 * lip) * (1.0 - falling * 0.33 - 0.44 * pool * (1.0 - smoothstep(0.08, 0.32, air)));
  let bubbles = saturate(max(settled, live.air * live.share) * select(0.85, foam.air, foam.air > 0.0));
  // A quiet shallow
  // reach sees the sky between the banks and shows the stones below.
  let shelf = pool * (1.0 - smoothstep(0.38, 0.83, speed)) * (1.0 - smoothstep(0.51, 0.73, deep));
  let clear_run = pool * mix(0.50, 1.0, smoothstep(0.22, 0.58, speed)) * (1.0 - 0.65 * shelf);
  // The chart carries the broad plume beyond the last breaking wave.
  // Its rim billows with the eddies. The lace on the surface does not show in it.
  let settled_out = mix(0.205, 0.055, smoothstep(0.42, 0.85, speed));
  let cloud = eddies(r.down.wz * vec2f(0.19, 0.085) + time * vec2f(0.012, -0.17));
  let billowed = white * (1.0 + 1.5 * sway.y) + 0.34 * cloud.x;
  let milk = 0.66 * plume * tail * smoothstep(settled_out * 0.6, 0.55, billowed) * (1.0 + 1.3 * cloud.y);
  // Running water stays pale between its strands. In a pool only the plume does.
  let bed_lean = r.lies.xy + long * (0.32 * water.banks.w) + live.lean * live.share;
  let silver = shelf * clamp(0.85 + 3.6 * dot(long, view.xz), 0.0, 1.7);
  let reach = Reach(clear_run, milk, silver, lip);
  let colour = river_light(r, view, n, ray, rough, pow(bubbles, 1.5 + 1.5 * pool), foam, far, down, cone, reach, bed_lean, churn);
  // Where a fall runs thin it tears into threads over the wet rock.
  let sheet = r.lies.w + falling * (0.01 + 0.08 * foam.cover);
  return vec4f(colour.rgb, colour.a * covers(r, sheet) * step(-1.0, ring.w));
}

struct Reach { pool: f32, milk: f32, silver: f32, lip: f32 }

// Bubbles scatter light from a wide cone. A low sun can still glint
// in the surface when very little of the sky illuminates the foam.
fn foam_light(light: vec3f) -> vec3f {
  let sky = dot(frame.sky.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let dome = mix(frame.sky.rgb, frame.horizon.rgb, 0.35);
  return mix(min(light, dome), light, smoothstep(0.004, 0.13, sky));
}

// Coefficients per metre. The same light illuminates the milk and the raft.
fn river_light(r: Ribbon, view: vec3f, n: vec3f, ray: vec3f, rough: f32, air: f32, foam: Foam, far: f32, down: f32, cone: vec2f, reach: Reach, bed_lean: vec2f, churn: f32) -> vec4f {
  let uv = r.at.xy * frame.size.zw;
  let here = max(dot(r.place, frame.ahead.xyz), 0.0001);
  let path = max((metres_ahead(uv) / here - 1.0) * far, 0.0);
  let depth = path * max(down, 0.15);
  // The chart carries the long waves. Short ripples widen the cone
  // reaching the gravel. Using them to shift it would draw thin lines.
  let wet = min(depth, max(r.lies.w, 0.0));
  let shift = bed_lean * (0.25 * wet / max(1.0, length(bed_lean)));
  let right = frame.right.xyz;
  let up = frame.up.xyz;
  let bend = vec2f(dot(shift, right.xz) / dot(right, right), -dot(shift, up.xz) / dot(up, up));
  let offset = -bend * (0.5 / max(here, 0.5));
  var under = uv - offset * smoothstep(vec2f(0.0), abs(offset) + 0.001, min(uv, 1.0 - uv));
  if (metres_ahead(under) < here) { under = uv; }
  let footprint = wet * (0.008 + churn * 0.013) * frame.size.y / (max(here, 0.5) * length(up));
  let bed = textureSampleLevel(scene, soft_, under, clamp(log2(max(1.0, footprint)), 0.0, 2.5)).rgb * water.gravel.rgb;
  // Lose the dry sheen and some of the bottom colour beneath the surface.
  let stone = mix(bed, vec3f(dot(bed, vec3f(0.22, 0.68, 0.10))), 0.28) * vec3f(0.68, 0.63, 0.77);
  let day = sun_on(r.place, r.at.xy);
  let nl = saturate(dot(n, sun.to_sun.xyz));
  let sky = ambient_from(vec3f(0.0, 1.0, 0.0));
  // The sky lights the milk from all sides. Flecks of warm sun would paint it lime.
  let pale = mix(day, vec3f(dot(day, vec3f(0.2126, 0.7152, 0.0722))) * vec3f(0.97, 1.0, 1.02), 0.7);
  let lit = foam_light(pale * (max(sun.to_sun.y, 0.0) / PI) + sky);
  // Clear water returns little light of its own. The bed shows through
  // the shallows while the bank takes its place over deeper water.
  let still = reach.pool * smoothstep(0.12, 0.44, r.lies.w) * (1.0 - smoothstep(0.0, 0.16, air + reach.milk));
  let scatter = milky(vec3f(0.0042, 0.0070, 0.0056) * (1.0 - still * 0.91), air)
    + vec3f(3.30, 3.62, 3.20) * reach.milk;
  let absorb = vec3f(0.80, 0.45, 0.57) * mix(1.0 + mix(2.0, 9.0, smoothstep(0.4, 1.4, r.lies.w)) * still, 0.40, air);
  let extinction = scatter + absorb;
  let travel = min(path, wet * inverseSqrt(0.4375 + 0.5625 * down * down));
  let kept = exp(-extinction * travel);
  let inside = stone * kept * exp(-extinction * clamp(r.lies.w, 0.0, depth)) * (1.0 - 0.16 * still)
    + lit * (scatter / extinction * (1.0 - kept) + vec3f(0.0, 0.0008, 0.0) * still);
  let facing = saturate(dot(view, n));
  let spec = 0.255 * (1.0 - 0.75 * foam.rough);
  let fresnel = mix(0.08 * spec, 1.0, pow(1.0 - facing, 5.0));
  // Waves narrower than a pixel cut what it mirrors into slivers. Follow one ray to the bank
  // and gather there, up and down as far as those waves throw it.
  let blunt = max(rough * rough, cone.x);
  var mirror = mirror_cone(uv, here, ray, max(blunt, 0.44 * cone.y), vec2f(blunt, blunt + cone.y));
  // The bank shuts out the sky. Preserve its silhouette in the mirror
  // even where small ripples blur a dark bank into the bright sky.
  let open = smoothstep(0.04, 0.46, dot(mirror, vec3f(0.22, 0.68, 0.10)) / max(sky.g, 0.0001));
  mirror *= mix(0.85, mix(0.055, 1.14, open), still);
  let half_way = normalize(view + sun.to_sun.xyz + vec3f(0.00001));
  let nh = saturate(dot(n, half_way));
  // A veil of high cloud leaves only a broad dim halo to mirror, as on the sea.
  let veil = smoothstep(0.35, 0.92, frame.tone.z);
  let a2 = max(rough * rough * rough * rough, 0.00004) + 0.015 * veil;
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
  let reflected = sky * vec3f(0.088, 0.087, 0.094) * reach.silver;
  // At a distance the spray and the falling sheet share a pixel.
  let spray = smoothstep(10.0, 22.0, far) * falls * (1.0 - reach.lip);
  let result = mix(glass + reflected, white * (1.0 - 0.15 * falls), foam.cover) + sky * (0.12 * spray);
  // A thin fall ends in threads at the rock and not in a shade.
  let steep = smoothstep(0.22, 0.94, length(r.lies.xy));
  return vec4f(min(through_air(result, r.place), vec3f(20000.0)), smoothstep(0.0, water.absorbs.w * mix(1.0, 0.15, steep), depth + steep * 0.05 * (foam.cover - 0.3)));
}
