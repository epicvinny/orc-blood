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

// A current draws its foam out into strands. The caller shrinks p.y by this
// much. Bubbles stay round.
var<private> drawn_out: f32 = 1.0;
// By how much the flow differs from one pixel to the next, to the right and
// down. Where a current shears, it squeezes the foam it carries.
var<private> shear: vec4f = vec4f(0.0);
// How steeply the water falls, 0 to 1. Its threads are then softer.
var<private> falls: f32 = 0.0;

fn foam_at(p: vec2f, flow: vec2f, fresh: f32, old: f32, far: f32, dx: vec2f, dy: vec2f) -> Foam {
    let supply = max(fresh, 0.0) + 0.68 * max(old, 0.0);
    if (supply < 0.047) { return Foam(0.0, vec3f(0.0), vec2f(0.0), 0.0, 0.0); }

    // A patch resets only while hidden. Centre its age to bound shear.
    let cycle = water.rest.w * 1.6 + vec2f(0.0, 0.5);
    let age = fract(cycle) - 0.5;
    var w = abs(age.x) * 2.0;
    w += w * (1.0 - w) * (0.5 - w);
    let gain = inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
    let reach = 0.625 / (1.0 + length(flow) * 0.095);
    let step_ = flow * reach;
    let ax = dx - shear.xy * (reach * age.x);
    let ay = dy - shear.zw * (reach * age.x);
    let bx = dx - shear.xy * (reach * age.y);
    let by = dy - shear.zw * (reach * age.y);
    let long = vec2f(1.0, drawn_out);
    let seed = vec2f(0.618, 0.755);
    let r = Rafts(across_tile(p - step_ * age.x), across_tile(p - step_ * age.y),
        fract(floor(cycle.x) * seed), fract(floor(cycle.y) * seed + 0.37),
        across_tile(ax), across_tile(ay), across_tile(bx), across_tile(by), w);
    let round_ = Rafts(across_tile((p - step_ * age.x) / long), across_tile((p - step_ * age.y) / long), r.ja, r.jb,
        across_tile(ax / long), across_tile(ay / long), across_tile(bx / long), across_tile(by / long), w);
    let seen = mix(max(length(ax), length(ay)), max(length(bx), length(by)), w);
    let blur = smoothstep(0.012, 0.15, seen);
    let large = carried(lace, r, 2.9, false, 1.0);
    let fine = carried(lace, r, 1.05, true, 1.0);
    // Thin foam lies in strands. Where it heaps up it tumbles and its lumps are nearly round.
    let half_ = vec2f(1.0, mix(1.0, drawn_out, 0.72));
    let lumps = Rafts(across_tile((p - step_ * age.x) / half_), across_tile((p - step_ * age.y) / half_), r.ja, r.jb,
        across_tile(ax / half_), across_tile(ay / half_), across_tile(bx / half_), across_tile(by / half_), w);
    let heap = carried(stream, lumps, 2.4, true, 1.0);
    let lump = (large.b - 0.5) * gain + 0.5;
    let grain = fine.g;
    var web = (mix(large.r, fine.r, 0.42) - 0.5) * gain * 1.30 + 0.5;
    var flecks = (mix(large.b, fine.b, 0.55) - 0.5) * gain * 1.75 + 0.5;
    let close = saturate(1.35 - far / 9.0) * (1.0 - smoothstep(7.0, 9.0, far));
    if (close > 0.01) {
        let bubbles = carried(lace, round_, 0.41, false, 0.7);
        let rim = close * (bubbles.r * 0.6 + bubbles.g * 0.7 - 0.64) * 0.42;
        web += rim;
        flecks += rim;
    }

    // As the film thins its holes widen. Only the rim is translucent.
    let white = max(supply * (0.56 + 0.70 * lump) - 0.06, 0.0);
    let cover = saturate(white);
    let edge = 1.02 * (1.0 - cover);
    let pattern = mix(flecks, web, smoothstep(0.20, 0.62, cover));
    // The thinner the film, the softer: a few bright peaks would look like grit.
    let width = mix(mix(0.62, select(0.26, 0.44, drawn_out < 0.9), smoothstep(0.10, 0.55, cover)) + 0.34 * falls, 1.0, blur);
    var dense = smoothstep(edge - width * 0.2, edge + width * 0.8, pattern) * smoothstep(0.0, 0.24, cover);
    let thin = smoothstep(edge - 0.42, edge + 0.16, pattern) * smoothstep(0.0, 0.30, cover);
    let body = saturate(0.22 + 1.5 * (pattern - edge) + 0.9 * (grain - 0.5) + 0.5 * (lump - 0.5));
    var opacity = saturate(dense * mix(0.40, 0.84, body) + thin * 0.18 * (1.0 - dense));
    var colour = mix(vec3f(0.48, 0.56, 0.52), vec3f(1.0), saturate(dense * (0.35 + 0.75 * body))) * (0.70 + 0.36 * grain);

    // The large heaps set the thickness. Small ones determine how much
    // sky the slopes see, so a thick raft can still have dark hollows.
    let core = smoothstep(0.55, 1.10, white);
    var slope = from_tile((heap.xy * 2.0 - 1.0) * gain * 1.6);
    if (core > 0.01) {
        let high = carried(stream, lumps, 5.3, false, 1.0);
        let low = carried(stream, lumps, 0.83, true, 1.0);
        let h = saturate((vec3f(high.b, heap.b, low.b) - 0.5) * gain * vec3f(1.35, 1.3, 1.25) + 0.5);
        let mass = dot(h, vec3f(0.58, 0.32, 0.10));
        let skin = dot(h, vec3f(0.14, 0.42, 0.44));
        var thick = saturate((mass + min(white, 1.35) * 0.62 - 0.80) * 2.0);
        thick = saturate(thick + ((h.z - 0.5) * (h.y + 0.25) * 3.0 + (grain - 0.5) * 0.7 * close) * thick * (1.0 - thick));
        slope = from_tile(((high.xy * 2.0 - 1.0) * 1.5 + (heap.xy * 2.0 - 1.0) * 1.1 + (low.xy * 2.0 - 1.0) * 0.6) * gain);
        let light = smoothstep(0.24, 0.80, skin) / (1.0 + 0.22 * dot(slope, slope));
        let torn = mix(vec3f(0.29, 0.355, 0.335), vec3f(1.17), light) * mix(vec3f(0.62, 0.78, 0.72), vec3f(1.0), smoothstep(0.10, 0.75, thick));
        let full = smoothstep(0.0, 0.72, thick) * 0.88;
        colour = mix(colour, torn, core);
        opacity = mix(opacity, full, core);
        dense = mix(dense, full, core);
    }
    // The bubbles lie in metres, not in the strands' shrunk axis.
    let pixel = mix(max(length(ax / long), length(ay / long)), max(length(bx / long), length(by / long)), w) * 68.0;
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
    return Foam(opacity, colour, lean, dense, 0.35 + large.b);
}
