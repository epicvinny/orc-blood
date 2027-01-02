// Position and flow share axes and metres. The caller lights the foam.
struct Foam { cover: f32, colour: vec3f, lean: vec2f, rough: f32, air: f32 }

fn milky(scatter: vec3f, air: f32) -> vec3f {
    return scatter + vec3f(3.30, 3.70, 3.45) * saturate(air);
}

// Turn a repeating pattern away from the current so that it rarely repeats.
// A bubble has a shaded hollow and a thin raised edge. Keep both
// inside the same small cell. Millimetre detail leaves with its contrast
// when the projected footprint grows larger than the hollow.
fn hollow(at: vec2f, pixel: f32) -> vec2f {
  let centre = floor(at);
  let seed = fract(centre.xyx * vec3f(0.1031, 0.1137, 0.0973));
  let noise = seed + dot(seed, seed.yzx + 19.19);
  let jitter = fract((noise.xxy + noise.yzz) * noise.zyx);
  let offset = fract(at) - 0.5 - (jitter.xy - 0.5) * 0.34;
  let radius = mix(0.06, 0.25, jitter.z * jitter.z);
  let edge = length(offset) - radius;
  let width = max(pixel, 0.035);
  let shadow = 1.0 - smoothstep(-width, width, edge);
  let rim = 1.0 - smoothstep(0.0, width + 0.035, abs(edge));
  return vec2f(shadow, rim) * smoothstep(0.04, 0.15, radius);
}

fn across_tile(p: vec2f) -> vec2f {
    return vec2f(dot(p, vec2f(0.8507, 0.5257)), dot(p, vec2f(-0.5257, 0.8507)));
}

fn from_tile(p: vec2f) -> vec2f {
    return vec2f(dot(p, vec2f(0.8507, -0.5257)), dot(p, vec2f(0.5257, 0.8507)));
}

struct Rafts {
    a: vec2f, b: vec2f, ja: vec2f, jb: vec2f,
    ax: vec2f, ay: vec2f, bx: vec2f, by: vec2f, weight: f32,
}

fn carried(tex: texture_2d<f32>, r: Rafts, scale: f32, swap: bool, sharp: f32) -> vec4f {
    let k = sharp / scale * 1.35;
    let a = textureSampleGrad(tex, repeated, r.a / scale + select(r.ja, r.ja.yx, swap), r.ax * k, r.ay * k);
    let b = textureSampleGrad(tex, repeated, r.b / scale + select(r.jb, r.jb.yx, swap), r.bx * k, r.by * k);
    return mix(a, b, r.weight);
}

// For broad shapes alone: one plain look for each patch, at the size that the shutter gathers anyway.
fn carried_far(tex: texture_2d<f32>, r: Rafts, scale: f32, swap: bool) -> vec4f {
    let texels = f32(textureDimensions(tex).x) / scale;
    let wide = vec2f(max(length(r.ax), length(r.ay)), max(length(r.bx), length(r.by))) * texels;
    let size = log2(max(wide, vec2f(1.0)));
    let a = textureSampleLevel(tex, repeated, r.a / scale + select(r.ja, r.ja.yx, swap), size.x);
    let b = textureSampleLevel(tex, repeated, r.b / scale + select(r.jb, r.jb.yx, swap), size.y);
    return mix(a, b, r.weight);
}

// A current draws its foam out into strands. The caller shrinks p.y by this
// much. Bubbles stay round.
var<private> drawn_out: f32 = 1.0;
// By how much the flow differs from one pixel to the next, to the right and
// down. Where a current shears, it squeezes the foam it carries.
var<private> shear: vec4f = vec4f(0.0);
// How steeply the water falls, 0 to 1. It hangs in long threads then, which grow softer with the distance.
var<private> falls: f32 = 0.0;
// Only a few compact rafts remain on the surface in returning water.
var<private> scattered: f32 = 0.0;
// Metres above the water. A river uses the slope of the film to shade its rim.
var<private> film_height: f32 = 0.0;

// While the shutter is open the foam goes on: what one pixel gathers is its own footprint, longer by that way.
// Frozen, a strand of foam two metres from the eye looks like torn paper.
fn smeared(x: vec2f, y: vec2f, goes: vec2f) -> vec4f {
    let much = length(goes);
    if (much < 0.0001) { return vec4f(x, y); }
    let u = goes / much;
    let v = vec2f(-u.y, u.x);
    let long = sqrt(dot(x, u) * dot(x, u) + dot(y, u) * dot(y, u) + much * much);
    let wide = sqrt(dot(x, v) * dot(x, v) + dot(y, v) * dot(y, v));
    return vec4f(u * long, v * wide);
}

fn foam_at(p: vec2f, flow: vec2f, fresh: f32, old: f32, far: f32, dx: vec2f, dy: vec2f) -> Foam {
    film_height = 0.0;
    let supply = max(fresh, 0.0) + 0.68 * max(old, 0.0);
    if (supply < 0.047) { return Foam(0.0, vec3f(0.0), vec2f(0.0), 0.0, 0.0); }

    // A patch resets only while hidden. Centre its age to bound shear.
    let silky = drawn_out < 0.9;
    // Each stretch of a river turns its rafts over in its own time. All at once, the whole water would boil in a rhythm.
    let own = select(0.0, 0.8 * (sin(dot(p, vec2f(0.105, 0.034))) + sin(dot(p, vec2f(-0.031, 0.112)) + 1.7)), silky);
    let cycle = water.rest.w * 1.6 + own + vec2f(0.0, 0.5);
    let age = fract(cycle) - 0.5;
    var w = abs(age.x) * 2.0;
    // At the instant a raft resets, both its weight and the rate at
    // which it changes must be zero or a trail flashes for one frame.
    w = select(w + w * (1.0 - w) * (0.5 - w), smoothstep(0.0, 1.0, w), silky);
    let gain = inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
    let reach = 0.625 / (1.0 + length(flow) * 0.095);
    let step_ = flow * reach;
    // A river's film is soft and its strands are large. The sea's is laced finer.
    // Seen from close by, the shutter smears it no farther across the picture than from eight metres, or it turns to milk.
    // A fall stands upright before the eye, so its threads stay apart twice as far.
    let crisp = select(0.0, max(1.0 - smoothstep(3.5, 9.5, far), falls * (1.0 - smoothstep(9.0, 17.0, far))), silky);
    let most = min(1.0 / 60.0, 0.0052 * far * drawn_out / max(length(flow), 0.001));
    let goes = flow * select(0.0, most, silky);
    let wide_a = smeared(dx - shear.xy * (reach * age.x), dy - shear.zw * (reach * age.x), goes);
    let wide_b = smeared(dx - shear.xy * (reach * age.y), dy - shear.zw * (reach * age.y), goes);
    let ax = wide_a.xy;
    let ay = wide_a.zw;
    let bx = wide_b.xy;
    let by = wide_b.zw;
    let long = vec2f(1.0, drawn_out);
    let seed = vec2f(0.618, 0.755);
    let r = Rafts(across_tile(p - step_ * age.x), across_tile(p - step_ * age.y),
        fract(floor(cycle.x) * seed), fract(floor(cycle.y) * seed + 0.37),
        across_tile(ax), across_tile(ay), across_tile(bx), across_tile(by), w);
    let round_ = Rafts(across_tile((p - step_ * age.x) / long), across_tile((p - step_ * age.y) / long), r.ja, r.jb,
        across_tile(ax / long), across_tile(ay / long), across_tile(bx / long), across_tile(by / long), w);
    let seen = mix(max(length(ax), length(ay)), max(length(bx), length(by)), w);
    let blur = smoothstep(0.012, 0.15, seen);
    let size = select(2.9, 3.8, silky);
    let large = carried(lace, r, size, false, 1.0);
    let fine = carried(lace, r, size * 0.362, true, 1.0);
    // Thin foam lies in strands. Where it heaps up it tumbles and its lumps are nearly round.
    let half_ = vec2f(1.0, mix(1.0, drawn_out, 0.72));
    let lumps = Rafts(across_tile((p - step_ * age.x) / half_), across_tile((p - step_ * age.y) / half_), r.ja, r.jb,
        across_tile(ax / half_), across_tile(ay / half_), across_tile(bx / half_), across_tile(by / half_), w);
    let heap = carried(stream, lumps, 2.4, true, 1.0);
    let lump = (large.b - 0.5) * gain + 0.5;
    let grain = fine.g;
    let small = select(1.0, mix(0.6, 0.85, crisp), silky);
    var web = (mix(large.r, fine.r, 0.42 * small) - 0.5) * gain * 1.30 + 0.5;
    var flecks = (mix(large.b, fine.b, 0.55 * small) - 0.5) * gain * 1.75 + 0.5;
    let close = saturate(1.35 - far / 9.0) * (1.0 - smoothstep(7.0, 9.0, far));
    if (close > 0.01) {
        let bubbles = carried(lace, round_, 0.41, false, 0.7);
        let rim = close * (bubbles.r * 0.6 + bubbles.g * 0.7 - 0.64) * (0.42 + 1.1 * crisp);
        web += rim;
        flecks += rim;
    }

    // As the film thins its holes widen. Only the rim is translucent.
    var white = max(supply * (0.56 + 0.70 * lump) - 0.06, 0.0);
    // In returning water the film gathers into a few rafts that turn with the eddies: as wide as they are long,
    // with the torn lace of foam inside them and clear water between.
    if (scattered > 0.01) {
        let mass = (carried_far(lace, round_, 5.2, false).b - 0.5) * gain + 0.5;
        let raft = smoothstep(0.80, 1.35, mix(mass, lump, 0.20) + 0.73 * supply) * smoothstep(0.10, 0.34, supply);
        let torn = carried(lace, round_, 1.7, true, 1.2);
        let fray = carried(lace, round_, 0.62, false, 0.8);
        white = mix(white, raft * 1.15, scattered);
        web = mix(web, (mix(torn.r, fray.r, 0.42) - 0.5) * gain * 1.30 + 0.5, scattered);
        flecks = mix(flecks, (mix(torn.b, fray.b, 0.50) - 0.5) * gain * 1.75 + 0.5, scattered);
    }
    let cover = saturate(white);
    let edge = 1.02 * (1.0 - cover);
    var pattern = mix(flecks, web, smoothstep(0.20, 0.62, cover));
    // Falling water is pulled out further still, into threads a hand wide and as long as a man.
    if (silky && falls > 0.01) {
        let thin = vec2f(1.0, 0.30);
        let t = Rafts(across_tile((p - step_ * age.x) * thin), across_tile((p - step_ * age.y) * thin), r.ja, r.jb,
            across_tile(ax * thin), across_tile(ay * thin), across_tile(bx * thin), across_tile(by * thin), w);
        let strand = carried(lace, t, 1.2, false, 1.0);
        let thread = carried(lace, t, 0.5, true, 1.0);
        pattern = mix(pattern, (mix(strand.b, thread.r, 0.4) - 0.5) * gain * 1.6 + 0.5, falls);
    }
    // The thinner the film, the softer: a few bright peaks would look like grit.
    let soft = mix(mix(0.62, select(0.26, 1.10, silky), smoothstep(0.10, 0.55, cover)) + 0.34 * falls * (1.0 - crisp), 1.0, blur);
    // From far away the soft edge stands for the torn rims within a pixel. Close by they are seen themselves.
    let width = soft * mix(1.0, 0.36, crisp);
    let middle = edge + soft * 0.3 - 0.14 * crisp;
    var dense = smoothstep(middle - width * 0.5, middle + width * 0.5, pattern) * smoothstep(0.0, 0.24, cover);
    let thin = smoothstep(edge - 0.42, edge + 0.16, pattern) * smoothstep(0.0, 0.30, cover);
    let body = saturate(0.22 + 1.5 * (pattern - edge) + 0.9 * (grain - 0.5) + 0.5 * (lump - 0.5));
    var opacity = saturate(dense * mix(0.40, 0.84, body) + thin * 0.18 * (1.0 - dense));
    var colour = mix(vec3f(0.48, 0.56, 0.52), vec3f(1.0), saturate(dense * (0.35 + 0.75 * body))) * (0.70 + 0.36 * grain);

    // The large heaps set the thickness. Small ones determine how much
    // sky the slopes see, so a thick raft can still have dark hollows.
    let core = smoothstep(0.55, 1.10, white);
    let film = mix(0.002, 0.005, body);
    film_height = film * dense;
    var slope = from_tile((heap.xy * 2.0 - 1.0) * gain * 1.6);
    if (core > 0.01) {
        let high = carried(stream, lumps, 5.3, false, 1.0);
        let low = carried(stream, lumps, 0.83, true, 1.0);
        let h = saturate((vec3f(high.b, heap.b, low.b) - 0.5) * gain * vec3f(1.35, 1.3, 1.25) + 0.5);
        let mass = dot(h, vec3f(0.58, 0.32, 0.10));
        let skin = mix(dot(h, vec3f(0.14, 0.42, 0.44)), pattern, 0.7 * falls);
        // Close by, the strands cut through the heaps and dark water shows between.
        let cut = mix(mass, pattern, crisp * mix(0.5, 0.92, falls));
        var thick = saturate((cut + min(white, 1.35) * 0.62 - 1.05) * mix(2.0, 5.2, crisp) + 0.5 + 0.40 * crisp);
        thick = saturate(thick + ((h.z - 0.5) * (h.y + 0.25) * 3.0 + (grain - 0.5) * 0.7 * close) * thick * (1.0 - thick));
        slope = from_tile(((high.xy * 2.0 - 1.0) * 1.5 + (heap.xy * 2.0 - 1.0) * 1.1 + (low.xy * 2.0 - 1.0) * 0.6) * gain);
        let light = smoothstep(0.24, 0.80, skin) / (1.0 + 0.22 * dot(slope, slope));
        let torn = mix(vec3f(0.29, 0.355, 0.335), vec3f(1.17), light) * mix(vec3f(0.62, 0.78, 0.72), vec3f(1.0), smoothstep(0.10, 0.75, thick));
        let full = smoothstep(0.0, 0.72, thick) * mix(0.88, 0.97, crisp);
        film_height = mix(film_height, mix(0.010, 0.030, thick) * full, core);
        colour = mix(colour, torn, core);
        opacity = mix(opacity, full, core);
        dense = mix(dense, full, core);
    }
    // The bubbles lie in metres, not in the strands' shrunk axis.
    let pixel = mix(max(length(ax / long), length(ay / long)), max(length(bx / long), length(by / long)), w) * 68.0;
    // Where a strand runs out, a few bubbles still travel together. Lose
    // the rings once the shutter carries them farther than their radius.
    let chain = close * (1.0 - smoothstep(0.14, 0.72, pixel)) * smoothstep(0.04, 0.24, cover)
        * (1.0 - smoothstep(0.42, 0.78, cover)) * smoothstep(0.38, 0.64, flecks);
    if (silky && chain > 0.01) {
        let a = hollow(round_.a * 29.0 + r.ja * 17.0, pixel * 0.42);
        let b = hollow(round_.b * 29.0 + r.jb * 17.0, pixel * 0.42);
        let cups = mix(a, b, w) * chain;
        opacity = saturate(opacity * (1.0 - 0.45 * cups.x) + 0.48 * cups.y);
        colour += vec3f(0.28 * cups.y);
        film_height += 0.002 * cups.y;
    }
  let resolved = close * (1.0 - smoothstep(0.055, 0.21, pixel));
  if (resolved > 0.0 && opacity > 0.04) {
    // Advect the holes with the very same two rafts. They cluster
    // where thin films join, away from the solid centres of the heaps.
    let a = hollow(round_.a * 68.0 + r.ja * 57.0, pixel);
    let b = hollow(round_.b * 68.0 + r.jb * 57.0, pixel);
    let cups = mix(a, b, r.weight) * resolved * smoothstep(0.18, 0.62, grain);
    colour *= 1.0 - cups.x * 0.28 + cups.y * 0.19;
    opacity *= 1.0 - cups.x * (0.48 - 0.22 * core);
  }
  let lean = slope * (core * 0.95 + dense * (1.0 - core) * 0.18);
    // Bubbles hang below the foam that brings them. Between two strands one looks into darker water.
    let under = mix(0.35 + large.b, 0.10 + 1.3 * opacity * sqrt(opacity), 0.92 * crisp);
    return Foam(opacity, colour, lean, dense, under);
}
