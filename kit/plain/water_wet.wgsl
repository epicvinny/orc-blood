// The wet ground at the shore, as high as the water has just run up: darker, and smooth where it is still covered by a film. Drawn before the water, over the
// finished picture. Behind frame.wgsl, the sun's functions, air.wgsl and waves.wgsl. After a change: node kit/plain/make-shader.mjs

@group(2) @binding(1) var depth_picture: texture_depth_2d;
@group(2) @binding(5) var lace: texture_2d<f32>;
@group(2) @binding(6) var around: texture_2d<f32>;
@group(2) @binding(7) var soft_: sampler;
@group(2) @binding(8) var repeated: sampler;
@group(2) @binding(9) var bed: texture_2d<f32>;

struct Film {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  @location(1) shore: f32,
}
// The same rows as the water's, lifted to where it runs up at most. Only those at the shore: the others are folded into nothing.
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) strip: u32) -> Film {
  let row = water.rows[strip + (v & 1u)];
  let angle = water.sheet.x + water.sheet.y * f32(v >> 1u);
  let rest = vec2f(cos(angle), sin(angle)) * row.x;
  let under = textureSampleLevel(bed, soft_, water.bed.xy + rest * water.bed.zw, 0.0);
  let place = vec3f(rest.x, water.rest.x + water.surf.y + FILM, rest.y);
  // a triangle that is folded at one corner only is bent out of its place, so they fold well outside of where anything is to be seen
  if (under.y > 9.0 || under.y < -14.0 || row.x > 300.0) { return Film(vec4f(0.0, 0.0, -1.0, 1.0), place, 99.0); }
  return Film(frame.matrix * vec4f(place, 1.0), place, under.y);
}
// So much higher than the highest run the ground is wet by what soaks up.
const FILM = 0.07;

@fragment fn fs(f: Film) -> @location(0) vec4f {
  let here = dot(f.place, frame.ahead.xyz);
  let there = frame.matrix[3].z / max(textureLoad(depth_picture, vec2i(f.at.xy), 0), 0.0000001);
  let ground = f.place * (there / here);
  let n = normalize(cross(dpdy(ground), dpdx(ground)));
  // how far under the highest run it lies, 0 to 1, with an uneven edge
  let uneven = textureSampleLevel(lace, repeated, (ground.xz + sun.eye.xz) / 9.0, 0.0).b;
  let under = f.place.y - ground.y;
  let wet = smoothstep(0.0, 0.5, under / (water.surf.y + FILM) - uneven * 0.35) * smoothstep(4.0, 1.5, f.shore) * smoothstep(-8.0, -5.0, f.shore) * smoothstep(300.0, 220.0, here) * smoothstep(0.5, 0.75, abs(n.y)) * step(under, 2.5);
  let look = normalize(ground);
  let r = reflect(look, n * sign(n.y));
  let q = r.xz / (abs(r.x) + abs(r.y) + abs(r.z));
  let sky = textureSampleLevel(around, soft_, q * 0.5 + 0.5, 2.5).rgb;
  let shine = (0.02 + 0.98 * pow(1.0 - saturate(dot(-look, n * sign(n.y))), 5.0)) * 0.55;
  let cover = wet * 0.48;
  return vec4f(in_haze(sky * shine / 0.48, ground), cover);
}
