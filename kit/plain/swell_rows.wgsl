@group(0) @binding(1) var<storage, read> seeds: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> rows: array<Fields>;

fn read_wave(p: vec3u) -> Fields {
  let a = seeds[index_of(p)];
  if (a.w == 0.0) { return Fields(); }
  let b = seeds[index_of(vec3u((N - p.xy) % N, p.z))];
  let t = circle(-TAU * fract(a.z * sea.wave.w));
  let parts = product(vec4f(a.xy, b.xy), t);
  let h = parts.xy + vec2f(parts.z, -parts.w);
  let slope = vec2f(-h.y, h.x);
  let u = normalize(mode(p));
  let change = -a.w * h;
  let shape = vec4f(pair(h, change * u.x * u.x), pair(slope * u.x, slope * u.y));
  let tilt = vec4f(shape.zw * a.w, pair(change * u.y * u.y, change * u.x * u.y));
  return Fields(shape, tilt);
}

fn write_wave(p: vec3u, f: Fields) { rows[index_of(p)] = f; }
