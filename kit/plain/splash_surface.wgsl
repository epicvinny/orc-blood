// Resolve the two scales into the near layer of the ordinary wake map.
// Its consumers already lift vertices and perturb reflected light.
struct Field { count: u32, cells: array<vec4f> }
@group(0) @binding(0) var<storage, read> state: Field;
@group(0) @binding(1) var<storage, read> info: array<vec4f>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

fn surface(i: i32, side: i32, cell: f32) -> vec4f {
  let c = state.cells[i];
  let x = state.cells[i + 1] - state.cells[i - 1];
  let z = state.cells[i + side] - state.cells[i - side];
  let t = info[0].y;
  return vec4f(mix(vec2f(x.w, z.w), vec2f(x.x, z.x), t) * (0.5 / cell), mix(c.w, c.x, t), c.z);
}

@fragment fn fs(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = vec2i(pixel.xy) - 256;
  let d = max(abs(p.x), abs(p.y));
  let at = info[0].zw + (vec2f(p) + 0.5) * 0.025;
  let dx = dpdx(at);
  let dy = dpdy(at);
  if (d >= 250) { return vec4f(0.0); }
  var v = surface(256 * 512 + 256 + p.x + p.y * 512, 512, 0.025);
  if (d < 63) {
    let i = 262144 + 128 * 256 + 128 + 2 * (p.x + p.y * 256);
    let small = 0.5 * (surface(i, 256, 0.0125) + surface(i + 257, 256, 0.0125));
    v = mix(small, v, smoothstep(40.0, 62.0, f32(d)));
  }
  // Break the disc at the scale of air pockets, in the moving frame.
  let q = floor(at * 34.0);
  let seed = fract(vec3f(q.xyx) * vec3f(0.1031, 0.11369, 0.13787));
  let grain = fract(dot(seed, seed.yzx + 19.19));
  let white = foam_at(at, info[1].xy, v.w * (0.44 + 1.25 * grain), 0.0, info[1].z, dx, dy);
  return vec4f(v.xy + white.lean, v.z, white.cover * 2.2) * (1.0 - smoothstep(224.0, 250.0, f32(d)));
}
