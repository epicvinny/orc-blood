@group(0) @binding(1) var<storage, read> rows: array<Fields>;
@group(0) @binding(2) var skin: texture_storage_2d_array<rgba16float, write>;

fn read_wave(p: vec3u) -> Fields { return rows[index_of(p)]; }

fn write_wave(p: vec3u, f: Fields) {
  // The shift crowds crests and spreads troughs. Transform the slope by
  // the inverse horizontal Jacobian and keep its determinant for breakers.
  let chop = sea.wave.y;
  let xx = 1.0 + chop * f.shape.y;
  let zz = 1.0 + chop * f.lean.z;
  let xz = chop * f.lean.w;
  let j = xx * zz - xz * xz;
  let lean = (vec2f(zz, xx) * f.lean.xy - xz * f.lean.yx) / max(j, 0.18);
  // The smaller copies average both slope and squared slope. Their
  // difference tells the light how much a patch ripples even on a flat mean.
  textureStore(skin, p.xy, p.z, vec4f(lean, j, dot(lean, lean)));
  textureStore(skin, p.xy, p.z + 4u, vec4f(chop * f.shape.z, f.shape.x, chop * f.shape.w, j));
}
