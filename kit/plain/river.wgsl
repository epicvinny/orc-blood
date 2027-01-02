// Rivers: ribbons that lie over their beds (kit/river.blood). Behind water_light.wgsl. After a change: node kit/plain/make-shader.mjs

struct Ribbon {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  // downstream along x and z; metres from the first cut, and to the right of the middle
  @location(1) down: vec4f,
  // metres a second along and aside, how white, how uneven
  @location(2) runs: vec4f,
  // how its height at rest grows along x and z; how much of it is the sea; metres to its bed
  @location(3) lies: vec4f,
  // where it was in the last picture
  @location(4) old: vec4f,
  // Bubbles arriving from upstream, including where the bed levels out.
  @location(5) trail: f32,
}

// How it goes up and down by itself. The same as in kit/river.blood.
fn heave(far: f32, side: f32) -> f32 {
  let t = water.rest.w;
  return sin(far * 1.9 + 1.3 * sin(side * 0.9) + 0.5 * sin(t * 1.1)) * 0.45 + sin(far * 3.7 - side * 1.7 + t * 2.3) * 0.3 + sin(far * 0.83 + side * 2.3 - t * 1.7) * 0.25;
}

@vertex fn vs(@location(0) at: vec4f, @location(1) down: vec4f, @location(2) runs: vec4f, @location(3) lies: vec4f) -> Ribbon {
  var place = at.xyz - sun.eye.xyz;
  place.y += heave(at.w, down.z) * runs.z;
  if (lies.z > 0.0) {
    // where it meets the sea it takes more and more of its waves, so that there is no step between them
    let under = textureSampleLevel(bed, soft_, water.bed.xy + place.xz * water.bed.zw, 0.0);
    let part = 1.0 - exp(-max(water.foam.z - under.x, 0.0) * water.foam.w);
    let sea = lifted(place.xz, u32(water.rest.z), 0.3).by * part;
    place = mix(place, vec3f(place.x + sea.x, water.rest.x + sea.y + surf_at(under.y, at.xz).x, place.z + sea.z), lies.z);
  }
  place.y += stirred(place.xz).z;
  let local = live_at(at.xz);
  place.y += local.rise * local.share;
  let goes = vec2f(down.x * down.w - down.y * runs.x, down.y * down.w + down.x * runs.x);
  let old = then_at(place - vec3f(goes.x, dot(goes, lies.xy), goes.y) * water.past.w);
  return Ribbon(frame.matrix * vec4f(place, 1.0), place, vec4f(down.xy, at.w, down.z), vec4f(down.w, runs.xyz), lies, old, runs.w);
}

// The game may have dry cells beside a bend. Fade according to the river's bed as well as the visible ground.
fn coverage(r: Ribbon) -> f32 {
  return smoothstep(0.0, min(0.06, water.absorbs.w), r.lies.w) * (1.0 - smoothstep(0.55, 1.0, r.lies.z));
}
// Looking up at a fall can be square to its surface. Measure across the water, not straight up.
fn crossing(r: Ribbon, view: vec3f) -> f32 {
  return abs(dot(view, normalize(vec3f(-r.lies.x, 1.0, -r.lies.y))));
}
@fragment fn fs(r: Ribbon) -> @location(0) vec4f {
  let far = max(length(r.place), 0.0001);
  let view = -r.place / far;
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w;
  let down = crossing(r, view);
  let along = pixel / max(down, 0.05);
  let speed = length(r.runs.xy);
  // The water carries its pattern with it. Because it runs faster in one place than in the other, the pattern would be drawn out for ever: so there are
  // two of it, each begins anew when the other is at its height (Vlachos, "Water Flow in Portal 2", 2010)
  // Keep one period across the stream. A period that varies with the current folds the pattern more
  // each second, and a back eddy can make it infinite. The signed flow still carries both pictures.
  let round_ = 1.34;
  let here = water.rest.w / round_ + 0.13 * sin(r.down.z * 0.21 + r.down.w * 0.47);
  let a = fract(here); let b = fract(here + 0.5);
  let second = smoothstep(0.0, 1.0, abs(2.0 * a - 1.0));
  // The survey measures distance on the map. On a steep fall the foam
  // travels down the face too, even where the map barely advances.
  let station = vec2f(r.down.z - (r.place.y + sun.eye.y) * 0.72, r.down.w);
  // Long folds hold their place over the bed while the smaller ones
  // travel through them. Shear pulls a thread round the nose of a rock.
  let bar = textureSample(lace, repeated, station / vec2f(21.7, 9.3) + vec2f(0.08, 0.21)).ba - 0.5;
  let spot = station + bar * vec2f(1.75, 0.96) - r.runs.yx * vec2f(0.23, 0.056);
  let gone = r.runs.xy * round_;
  let first_at = spot - gone * (a - 0.5);
  let second_at = spot - gone * (b - 0.5);
  // Move to another part of the tile only after stretching it. Otherwise
  // a change of speed multiplies all the turns since the river began.
  let first_tile = fract(floor(here) * vec2f(0.37, 0.13));
  let second_tile = fract(floor(here + 0.5) * vec2f(0.29, 0.41) + 0.7);
  // Keep the length of a tile constant along the river. Changing the
  // scale with speed would stretch every metre from the head of the
  // river again across a single eddy. Only the local drift varies.
  let size = vec2f(1.0 / 3.65, 1.0 / 1.83);
  // Filter the actual footprint of each fold. At a turn of the tile
  // the other picture has all the weight.
  let m = mix(textureSample(stream, repeated, first_at * size + first_tile),
              textureSample(stream, repeated, second_at * size + second_tile), second);
  let fine = mix(textureSample(stream, repeated, first_at.yx * 1.3 + first_tile.yx),
                 textureSample(stream, repeated, second_at.yx * 1.3 + second_tile.yx), second);
  // a pool is smooth, and the faster it runs the more it is torn
  let current = smoothstep(0.34, 2.21, speed);
  let fast = smoothstep(0.48, 1.39, speed);
  let slack = 1.0 - smoothstep(0.23, 1.03, speed);
  let breaking = smoothstep(0.09, 0.55, -dot(r.down.xy, r.lies.xy)) * current;
  let wild = (0.146 + 0.26 * current + 0.12 * r.trail * (1.0 - slack)) * water.banks.w;
  let crests = textureSample(stream, repeated, spot / vec2f(7.1, 8.6) + (m.xy - 0.5) * 0.028);
  let lean = ((m.xy - 0.5) * 2.32 + (fine.yx - 0.5) * 1.12
      + (crests.xy - 0.5) * vec2f(2.3, 1.74) * (0.4 + current)) * wild;
  let way = normalize(r.down.xy + vec2f(0.00001, 0.0));
  var slope = way * lean.x + vec2f(-way.y, way.x) * lean.y + r.lies.xy;
  let local = live_at(r.place.xz + sun.eye.xz);
  slope += local.lean * local.share;
  // the waves that it makes by itself
  // Differentiate all three waves at the same point. A forward
  // difference both shifted the crest and evaluated each wave thrice.
  let t = water.rest.w;
  let bend = r.down.w * 0.9;
  let h = vec3f(0.45 * cos(r.down.z * 1.9 + 1.3 * sin(bend) + 0.5 * sin(t * 1.1)),
                0.3 * cos(r.down.z * 3.7 - r.down.w * 1.7 + t * 2.3),
                0.25 * cos(r.down.z * 0.83 + r.down.w * 2.3 - t * 1.7));
  let tilt = vec2f(dot(h, vec3f(1.9, 3.7, 0.83)), dot(h, vec3f(1.17 * cos(bend), -1.7, 2.3)));
  slope += (way * tilt.x + vec2f(-way.y, way.x) * tilt.y) * r.runs.w;
  // The fine slopes ride on the folds, with little of either in slack water.
  // Only their unresolved part goes into the width of the reflected lobe.
  let ripple = mix(textureSampleBias(stream, repeated, first_at * vec2f(3.4, 1.94) + first_tile, -0.42),
                   textureSampleBias(stream, repeated, second_at * vec2f(3.4, 1.94) + second_tile, -0.42), second);
  let small = smoothstep(0.068, 0.009, along);
  let energy = (0.050 + 0.054 * current) * water.banks.w;
  let short = (ripple.xy - 0.5) * (16.5 * energy * small);
  slope = mix(r.lies.xy, slope, 1.0 - 0.43 * slack);
  slope += way * short.x + vec2f(-way.y, way.x) * short.y;
  let ring = stirred(r.place.xz);
  slope += ring.xy;
  // what a pixel can't show any more
  let lost = (0.004 + 0.070 * wild * wild) * smoothstep(0.018, 0.38, along) + energy * energy * (1.0 - small);
  let toward = -normalize(r.place.xz + vec2f(0.0001, 0.0));
  slope -= toward * sqrt(lost) * 0.5 * smoothstep(0.35, 0.02, down);

  // white where it breaks, in threads that the water carries along
  // Clumps of bubbles have a body as well as a fine edge. Bend the edge
  // with the large folds so a long rapid doesn't leave straight streaks.
  let scale = vec2f(2.28, 1.74);
  let fold = 0.58 * (m.xy - 0.5) + 0.17 * (fine.xy - 0.5) + 0.38 * (crests.yx - 0.5);
  let first_web = textureSample(lace, repeated, (first_at + fold) / scale + first_tile);
  let second_web = textureSample(lace, repeated, (second_at + fold) / scale + second_tile);
  let bubbles = mix(first_web, second_web, second);
  // White tongues under a drop and a thin line at a shallow sill.
  // A line of bubbles travels with the local current, including the
  // sideways motion round a stone. Calm water keeps its clear surface.
  // Let a standing fold split the tongue before it thins out. Use the
  // threads of that very current so its edges turn with the ripples.
  let supply = mix(r.trail, r.runs.z, 0.32);
  let head = max(breaking, smoothstep(0.41, 0.86, supply) * current);
  let eddy = bar.y * 0.42 + (crests.z - 0.41) * 0.46 + (m.z - 0.4) * 0.28;
  let sill = smoothstep(0.53, 0.08, r.lies.w - 0.54 * eddy) * smoothstep(0.32, 1.32, speed);
  let jet = smoothstep(0.04, 0.62, supply + eddy * min(1.0, supply * 5.0)) * fast;
  let churn = max(max(head * 0.70, jet * 0.66), 0.60 * sill + 0.17 * r.trail * current);
  let world = r.place.xz + sun.eye.xz;
  let froth = foam_at(world,local.flow,local.foam,local.old,far,dpdx(world),dpdy(world));
  let white = max(local.share * water.banks.z * froth.cover, max(saturate(churn * (0.91 + 0.42 * bar.x + 0.56 * eddy) * water.banks.z), wake_foam(ring.w)));
  let seams = mix(0.48 * m.w + 0.26 * bubbles.r + 0.13 * fine.w + 0.13 * bubbles.b,
                  0.18 * m.w + 0.47 * bubbles.r + 0.14 * fine.w + 0.21 * bubbles.b, head);
  let web = saturate(mix(0.39 + 1.87 * (seams - 0.51) + 0.068 * head, 0.43, smoothstep(0.068, 0.38, along)));
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  var light = water_light(Point(r.place, n, lost, white, vec4f(bubbles.g, mix(m.z, ripple.z, 0.38), 1.0 - r.lies.z, web), 0.25 * m.z, r.lies.w, saturate(water.banks.z * smoothstep(0.35, 1.8, speed)) * 0.51), r.at.xy, down, sun_on(r.place, r.at.xy));
  // and the sea lies under its end
  light.a *= coverage(r) * step(-1.0, ring.w);
  return light;
}
