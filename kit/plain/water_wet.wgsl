// The wet ground at the shore, as high as the water has just run up: darker, and smooth where it is still covered by a film. Drawn before the water, over the
// finished picture. Behind frame.wgsl, the sun's functions, air.wgsl and waves.wgsl. After a change: node kit/plain/make-shader.mjs

@group(2) @binding(1) var depth_picture: texture_depth_2d;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(7) var soft_: sampler;
@group(2) @binding(8) var repeated: sampler;
@group(2) @binding(9) var bed: texture_2d<f32>;

struct Film {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  @location(1) shore: f32,
  @location(2) run: f32,
}
// The same rows as the water's, lifted to where it runs up at most. Only those at the shore: the others are folded into nothing.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Film {
  let row = water.rows[min(strip * 4u + v % 5u, u32(water.sheet.w))];
  let angle = water.sheet.x + water.sheet.y * min(f32(v / 5u), water.sheet.z);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let under = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let place = vec3f(rest.x, water.rest.x + water.surf.y + water.stones.w, rest.y);
  // a triangle that is folded at one corner only is bent out of its place, so they fold well outside of where anything is to be seen
  if (under.y > 9.0 || under.y < -14.0 || row.x > 300.0) { return Film(vec4f(0.0, 0.0, -1.0, 1.0), place, 99.0, 0.0); }
  return Film(frame.matrix * vec4f(place, 1.0), place, under.y, surf_at(under.y, rest + sun.eye.xz).x);
}

@fragment fn fs(f: Film) -> @location(0) vec4f {
  let here = dot(f.place, frame.ahead.xyz);
  let there = frame.matrix[3].z / max(textureLoad(depth_picture, vec2i(f.at.xy), 0), 0.0000001);
  let ground = f.place * (there / here);
  let n = normalize(cross(dpdy(ground), dpdx(ground)));
  // how far under the highest run it lies, 0 to 1, with an uneven edge
  let uneven = textureSampleLevel(lace, repeated, (ground.xz + sun.eye.xz) / 9.0, 0.0).b;
  let under = f.place.y - ground.y;
  // Sand stays dark up to the highest run. Boots and posts get a shorter
  // wet band which follows the breaker where it is now.
  let sand = smoothstep(0.0, 0.5, under / max(water.surf.y + water.stones.w, 0.001) - uneven * 0.35);
  let height = ground.y - water.rest.x - f.run;
  let line = min(water.stones.w, 0.16) * (1.0 - 0.3 * uneven);
  let boot = (1.0 - smoothstep(line * 0.30, max(0.001, line), height)) * smoothstep(-0.22, -0.04, height) * step(0.001, line);
  let wet = mix(boot, sand, smoothstep(0.5, 0.75, abs(n.y))) * smoothstep(4.0, 1.5, f.shore) * smoothstep(-8.0, -5.0, f.shore) * smoothstep(300.0, 220.0, here) * step(under, 2.5);
  // Wet grains scatter less light. A grazing look gives back a little of their own light.
  // Mirroring the open sky here would paint a bright line even along a bank in shadow.
  let across = 1.0 - abs(dot(normalize(ground), n));
  let cover = wet * (0.55 - 0.15 * across * across);
  return vec4f(0.0, 0.0, 0.0, cover);
}
