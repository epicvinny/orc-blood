// Where the waves break, and the foam that is left of it. Foam has to be remembered; but where the water was a second ago is known as well as where it
// is now. So each point looks back at the last seconds, and the same moment always has the same foam, in a film as in a single picture.
// It breaks where the water is pushed together most (Tessendorf 2001), and as much of it as was seen from ships at that wind (Monahan and
// O'Muircheartaigh 1980). Behind water_terms.wgsl. After a change: node kit/plain/make-shader.mjs

fn whitened(layer: u32, uv: vec2f) -> f32 {
  let map = terms.maps[layer];
  let p = map.xy + (uv - 0.5) * map.z;
  // how much it is pushed together now and at the moments before, four at a time
  var a = vec4f(0.0); var b = vec4f(0.0); var c = vec4f(0.0); var d = vec4f(0.0);
  for (var i = 0u; i < u32(map.w); i++) {
    let w = terms.waves[i];
    let much = w.breaks[layer];
    if (much <= 0.0) { continue; }
    let t = of_turn(dot(w.at.xy, p) + w.at.z);
    // from one moment to the one before, every wave turns back by the same angle
    let one = w.lean.zw;
    let two = vec2f(one.x * one.x - one.y * one.y, 2.0 * one.x * one.y);
    let four = vec2f(two.x * two.x - two.y * two.y, 2.0 * two.x * two.y);
    let next = vec2f(t.y * one.x - t.x * one.y, t.x * one.x + t.y * one.y);
    var along = vec4f(t.y, next.x, t.y * two.x - t.x * two.y, next.x * two.x - next.y * two.y) * much;
    var beside = vec4f(t.x, next.y, t.x * two.x + t.y * two.y, next.y * two.x + next.x * two.y) * much;
    a += along;
    var turned = along * four.x - beside * four.y; beside = beside * four.x + along * four.y; along = turned;
    b += along;
    turned = along * four.x - beside * four.y; beside = beside * four.x + along * four.y; along = turned;
    c += along;
    d += along * four.x - beside * four.y;
  }
  let low = vec4f(terms.breaks[layer].x);
  let high = vec4f(terms.breaks[layer].y);
  let old = vec4f(1.0, terms.foam.x, terms.foam.x * terms.foam.x, terms.foam.x * terms.foam.x * terms.foam.x);
  let later = old.w * terms.foam.x;
  let left = dot(smoothstep(low, high, a) + later * (smoothstep(low, high, b) + later * (smoothstep(low, high, c) + later * smoothstep(low, high, d))), old);
  return 1.0 - exp(-left * terms.foam.y);
}
struct Maps {
  @location(0) a: vec4f,
  @location(1) b: vec4f,
  @location(2) c: vec4f,
}
@fragment fn fs(s: Spot) -> Maps { return Maps(vec4f(whitened(0u, s.uv)), vec4f(whitened(1u, s.uv)), vec4f(whitened(2u, s.uv))); }
