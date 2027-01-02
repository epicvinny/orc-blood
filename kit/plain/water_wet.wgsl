// The wet ground at the shore, as high as the water has just run up: darker, and smooth where it is still covered by a film. Drawn before the water, over the
// finished picture. Behind frame.wgsl, the sun's functions, air.wgsl and waves.wgsl. After a change: node kit/plain/make-shader.mjs

@group(2) @binding(1) var depth_picture: texture_depth_2d;
@group(2) @binding(3) var maps: texture_2d_array<f32>;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(7) var soft_: sampler;
@group(2) @binding(8) var repeated: sampler;
@group(2) @binding(9) var bed: texture_2d<f32>;
@group(2) @binding(10) var stream: texture_2d<f32>;
@group(2) @binding(11) var stirs: texture_2d_array<f32>;

// A deck can overhang the waterline. On deep water the wash on
// the bottom cannot reach it, even outside the open part of a hull.
fn wash_share(above: f32, depth: f32, ring: f32) -> f32 {
  return select(1.0, 0.0, ring < -1.0 || (depth > 0.0 && above + depth > 0.4));
}

fn hull_at(place: vec2f) -> f32 {
  for (var i = 0u; i < 2u; i++) {
    let map = water.stirs[i];
    let uv = (place - map.xy) * map.z;
    // The last number is set only for a map that holds boats.
    if (map.w > 0.0 && max(abs(uv.x), abs(uv.y)) < 0.49) {
      return textureSampleLevel(stirs, soft_, uv + 0.5, i, 0.0).w;
    }
  }
  return 0.0;
}

struct Film {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
}
// The same rows as the water's, lifted to where it runs up at most. Only those at the shore: the others are folded into nothing.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Film {
  let row = water.rows[min(strip * 4u + v % 5u, u32(water.sheet.w))];
  let angle = water.sheet.x + water.sheet.y * min(f32(v / 5u), water.sheet.z);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let under = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let place = vec3f(rest.x, water.rest.x + max(WASH_TOP,water.surf.y + water.stones.w), rest.y);
  // a triangle that is folded at one corner only is bent out of its place, so they fold well outside of where anything is to be seen
  // A post may stand well away from the nearest beach.
  if ((under.y > 9.0 && row.x > 24.0) || under.y < -14.0 || row.x > 300.0) { return Film(vec4f(0.0, 0.0, -1.0, 1.0), place); }
  return Film(frame.matrix * vec4f(place, 1.0), place);
}

@fragment fn fs(f: Film) -> @location(0) vec4f {
  let here = dot(f.place, frame.ahead.xyz);
  let there = frame.matrix[3].z / max(textureLoad(depth_picture, vec2i(f.at.xy), 0), 0.0000001);
  let ground = f.place * (there / here);
  let n = normalize(cross(dpdy(ground), dpdx(ground)));
  let above = ground.y - water.rest.x;
  if (above < -0.35 || above > max(WASH_TOP,water.surf.y + water.stones.w)) { discard; }
  // At a grazing angle the point on the ground can be many metres
  // behind the one on the raised sheet. Look up the shore there.
  let bed_at = textureSampleLevel(bed, soft_, water.bed.xy + ground.xz * water.bed.zw, 0.0);
  // The sides of posts still take spray, even on deep water.
  let depth = select(0.0, water.foam.z - bed_at.x, abs(n.y) > 0.45);
  if (wash_share(above, depth, hull_at(ground.xz)) == 0.0) { discard; }
  let world = ground.xz + sun.eye.xz;
  let grain = textureSampleLevel(lace, repeated, world / 6.3, 0.0).ba;
  let run = surf_at(bed_at.y, world).x;
  let age = fract(surf_turn(bed_at.y, world) - 0.25);
  // The run peaks a quarter of a turn after the crest. Sand drains
  // slowly on the way back, then darkens quickly on the next advance.
  let film = 1.0 - smoothstep(0.0, 0.77, age) + smoothstep(0.76, 1.0, age);
  let reach = water.stones.w + water.surf.y * (0.36 + 0.64 * film);
  let sand = smoothstep(0.0, 0.51, 1.0 - above / max(reach, 0.001) - dot(grain, vec2f(0.18, 0.13)))
           * mix(1.0, 0.54 + 0.46 * film, saturate(water.surf.y * 18.0)) * smoothstep(4.0, 1.5, bed_at.y);

  // The same long waves that move the surface also wet upright faces.
  let map = water.maps[0];
  let heave = textureSampleLevel(maps, soft_, (ground.xz - map.xy) / map.z + 0.5, 0, 0.0).z;
  let waves = 1.0 - exp(-max(water.foam.z - bed_at.x, 0.0) * water.foam.w);
  let height = above - run - heave * waves;
  let line = min(water.stones.w, 0.18) * (1.0 - 0.37 * grain.y);
  let boot = (1.0 - smoothstep(line * 0.38, max(0.001, line), height)) * smoothstep(-0.22, -0.04, height) * step(0.001, line);
  let wet = mix(boot * smoothstep(23.0, 17.0, length(ground.xz)), sand * smoothstep(-0.20, -0.02, above), smoothstep(0.5, 0.75, abs(n.y)))
          * smoothstep(-8.0, -5.0, bed_at.y) * smoothstep(300.0, 220.0, there);
  // Wet grains scatter less light. A grazing look gives back a little of their own light.
  // Mirroring the open sky here would paint a bright line even along a bank in shadow.
  let across = 1.0 - abs(dot(normalize(ground), n));
  let mark = live_damp(world);
  let near = mark.w*smoothstep(0.45,0.82,abs(n.y));
  // Break the edge up at the grain scale. Fade before the top of
  // the wet pass, including where a sloping bar cuts its triangles.
  let top = max(water.surf.y + water.stones.w,max(WASH_TOP,0.001));
  let rim = 1.0-smoothstep(0.62,1.0,above/top+0.18*(grain.y-0.5));
  let stain = smoothstep(0.05,0.92,mark.x-0.17*grain.x) * rim;
  let cover = mix(wet,stain,near) * (0.68 - 0.22 * across * across);
  // Stranded foam stays with the stones. Use fixed patches of lace
  // with neutral light and leave the wet rock clear between them.
  let torn = grain.x*0.58 + grain.y*0.42;
  let pieces = smoothstep(0.53,0.65,torn+0.18*min(1.0,mark.y+mark.z));
  // Small ripples move the ends of the lace without breaking.
  // Leave only the bits caught on the last few wet stones.
  let waterline = 1.0-smoothstep(0.045,0.17,abs(above));
  let fresh = smoothstep(0.05,0.19,mark.x)*smoothstep(0.001,0.016,water.surf.x);
  var left = 0.0;
  if (near > 0.0 && mark.x > 0.0) {
    let detail = textureSampleLevel(lace,repeated,world/0.73+grain*0.08,0.0).ba;
    let bits = smoothstep(0.43,0.57,detail.x*0.65+detail.y*0.35);
    let caught = waterline*fresh*smoothstep(0.37,0.50,torn);
    left = bits*near*max(caught,stain*smoothstep(0.055,0.23,mark.y+mark.z*0.75)*pieces);
  }
  let light = dot(ambient_from(vec3f(0.0,1.0,0.0)),vec3f(0.21,0.72,0.07));
  // Loose grains ride back down a wet slope. Use the same return
  // interval as the bore and settle them before the next crest.
  var gravel = vec2f(0.0);
  if (water.surf.x > 0.15 && near > 0.0 && above > 0.0 && mark.x > 0.0 && there < 14.0) {
    let phase = fract(surf_turn(0.0,world));
    let back = smoothstep(0.36,0.96,phase);
    let slope = bed_at.zw/max(0.01,length(bed_at.zw));
    let at = world - slope*(0.72*back);
    let cell = floor(at*6.0);
    let drift = textureSampleLevel(lace,repeated,cell*0.063,0.0).ba;
    let offset = fract(at*6.0) - 0.5 - 0.56*(drift-0.5);
    let dust = 4.0*back*(1.0-back)*stain*near*smoothstep(0.15,0.3,water.surf.x);
    let pebble = 1.0-smoothstep(0.07,0.15,length(offset*vec2f(0.83,1.24)));
    gravel = vec2f(dust*pebble*smoothstep(0.42,0.62,drift.x),0.13+0.12*drift.y-0.48*offset.y);
  }
  let alpha = mix(cover,1.0,max(left,gravel.x));
  // A film reflects a little sky at a grazing angle. Let the last
  // few flecks stay bright as the stone dries underneath.
  let sheen = near*stain*across*across*0.16;
  let bright = left + (sheen+gravel.x*gravel.y)*(1.0-left);
  return vec4f(vec3f(light)*bright/max(0.001,alpha),alpha);
}
