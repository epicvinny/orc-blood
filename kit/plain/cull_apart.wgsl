// A planted shape near the eye comes apart into its pieces. Behind frame.wgsl, wind.wgsl and cull.wgsl, in games with assemblies.
// The foot of each piece goes along with the whole in the wind here, so a corner needs to know nothing but its own piece.
// A list has two rows: its first piece, their number, how near and the offset of the lists for the first square of the sun alone; then
// how near a whole has to stand for the finest shapes of its pieces, and for the second ones. A piece has six: its place and size, its turn, its bend with its
// share of the sky, how near and its sway in millimetres, a ball round it, its three meshes and whether it casts, and their errors.
fn turned_by(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

// No corner goes further: the largest that each part of swayed (wind.wgsl) can be.
fn sway_reach(sway: f32) -> f32 {
  let blow = min(frame.wind.z, 4.0);
  let swing = 0.25 + 0.75 * blow;
  let leans = sway * (blow * 0.62 + swing * 0.41);
  return leans + leans * leans * 1.67 + sway * swing * 0.96 + 0.044 * (0.12 + 0.88 * blow);
}

fn apart(list: u32, whole: Copy, metres: f32, seen: bool, casts: bool) {
  let head = offsets[list];
  let reach = bitcast<vec4f>(offsets[list + 1u]);
  let foot = vec3f(whole.x.w, whole.y.w, whole.z.w);
  let tall = max(length(vec3f(whole.x.y, whole.y.y, whole.z.y)), length(vec3f(whole.x.x, whole.y.x, whole.z.x)));
  let sway = sway_of(whole.surface.w);
  for (var k = 0u; k < head.y; k++) {
    let row = head.x + k * 6u;
    let place = bitcast<vec4f>(offsets[row]);
    let how = bitcast<vec4f>(offsets[row + 2u]);
    let ball = bitcast<vec4f>(offsets[row + 3u]);
    let mesh = offsets[row + 4u];
    let error = bitcast<vec4f>(offsets[row + 5u]);
    let p = vec4f(place.xyz, 1.0);
    let still = vec3f(dot(whole.x, p), dot(whole.y, p), dot(whole.z, p));
    // the same step of the mark as a corner of the whole at this height
    let go = swayed(place.xyz, foot, still.y - foot.y, WIND_MARK - floor(how.x * 127.0 + 0.5), sway).xyz;
    let c = vec4f(ball.xyz, 1.0);
    let at = vec3f(dot(whole.x, c), dot(whole.y, c), dot(whole.z, c)) + go;
    let z = dot(at, frame.ahead.xyz);
    let own = how.w * 0.001 * tall;
    let r = ball.w * tall + 0.002 + abs(z) * 0.0001 + select(0.0, sway_reach(own), own > 0.0);
    let near = max(z - r, 0.0) / tall;
    var shown = seen && (how.z == 0.0 || near < how.z);
    for (var j = 0u; j < 5u; j++) {
      if (dot(view.sides[j], vec4f(at, 1.0)) < -r) { shown = false; break; }
    }
    let shades = casts && mesh.w != 0u;
    if (!shown && !shades) { continue; }
    let q = bitcast<vec4f>(offsets[row + 1u]);
    let a = turned_by(q, vec3f(place.w, 0.0, 0.0));
    let b = turned_by(q, vec3f(0.0, place.w, 0.0));
    let d = turned_by(q, vec3f(0.0, 0.0, place.w));
    var item = whole;
    item.x = vec4f(dot(whole.x.xyz, a), dot(whole.x.xyz, b), dot(whole.x.xyz, d), still.x + go.x);
    item.y = vec4f(dot(whole.y.xyz, a), dot(whole.y.xyz, b), dot(whole.y.xyz, d), still.y + go.y);
    item.z = vec4f(dot(whole.z.xyz, a), dot(whole.z.xyz, b), dot(whole.z.xyz, d), still.z + go.z);
    // below zero no light of its own, but how much of the sky is shut out
    item.tint.a = how.y - 1.0;
    item.surface.w = f32((u32(own * 1000.0) << 7u) | (u32(whole.surface.w) & 127u));
    if (shown) {
      let pixel = near / view.full.x;
      // a full list of a finer shape leaves the piece to the next one
      var took = pixel < error.x && metres < reach.x && emit(mesh.x, 0u, item);
      took = took || (pixel < error.y && metres < reach.y && mesh.y != mesh.z && emit(mesh.y, 0u, item));
      if (!took) { emit(mesh.z, 0u, item); }
    }
    if (!shades) { continue; }
    // Only the first square of the sun is sharp enough to show pieces, and even there the cheapest shape of them will do. Into the
    // others the whole throws its own shadow.
    let away = max(abs(dot(view.sun_right.xyz, at)), abs(dot(view.sun_up.xyz, at)));
    if (head.w == 0u || away <= view.sun_right.w + view.sun_up.w + r) { emit(mesh.z + 1u + head.w, 0u, item); }
  }
}
