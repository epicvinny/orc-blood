// The wet ground at the shore, as high as the water has just run up: darker, and smooth where it is still covered by a film. Drawn before the water, over the
// finished picture. Behind frame.wgsl, the sun's functions, air.wgsl and waves.wgsl. After a change: node kit/plain/make-shader.mjs

@group(2) @binding(1) var depth_picture: texture_depth_2d;
@group(2) @binding(3) var maps: texture_2d_array<f32>;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(7) var soft_: sampler;
@group(2) @binding(8) var repeated: sampler;
@group(2) @binding(9) var bed: texture_2d<f32>;
@group(2) @binding(10) var stream: texture_2d<f32>;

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
  let place = vec3f(rest.x, water.rest.x + water.surf.y + water.stones.w, rest.y);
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
  let dx = dpdx(ground.xz);
  let dy = dpdy(ground.xz);
  if (above < -0.35 || above > water.surf.y + water.stones.w) { discard; }
  // At a grazing angle the point on the ground can be many metres
  // behind the one on the raised sheet. Look up the shore there.
  let bed_at = textureSampleLevel(bed, soft_, water.bed.xy + ground.xz * water.bed.zw, 0.0);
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
  let top = max(water.surf.y + water.stones.w,0.001);
  let rim = 1.0-smoothstep(0.34,1.0,above/top+0.36*grain.y);
  let stain = smoothstep(0.05,0.97,mark.x-0.17*grain.x) * rim;
  let cover = mix(wet,stain,near) * (0.68 - 0.15 * across * across);
  let torn = smoothstep(0.2,0.59,grain.x*0.55+grain.y*0.45);
  let foam = foam_at(world,vec2f(0.0),mark.y,mark.z,there,dx,dy);
  let left = near*stain*saturate(foam.cover*1.7)*torn;
  let light = ambient_from(vec3f(0.0,1.0,0.0)) * water.paint.rgb;
  let alpha = cover + left*(1.0-cover);
  return vec4f(light*foam.colour*(left/max(0.001,alpha)),alpha);
}
