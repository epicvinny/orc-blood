// Metres over the chart, slope, metres per second, fresh foam, lace
// and entrained air. A zero share leaves the ordinary water untouched.
struct Live { rise: f32, lean: vec2f, flow: vec2f, foam: f32, old: f32, air: f32, share: f32 }

struct LiveMap {
  start: vec2f,
  n: i32,
  cell: f32,
  field: array<vec4u>,
}
@group(2) @binding(13) var<storage,read> live: LiveMap;

fn live_row(i: i32, f: f32) -> Live {
  let a = live.field[i];
  let b = live.field[i+1];
  let h = mix(bitcast<vec2f>(a.xw),bitcast<vec2f>(b.xw),f);
  let slope = mix(unpack2x16float(a.y),unpack2x16float(b.y),f);
  let flow = mix(unpack2x16float(a.z),unpack2x16float(b.z),f);
  return Live(h.x,slope,flow,0.0,0.0,0.0,h.y);
}

fn live_at(world: vec2f) -> Live {
  let p = (world-live.start)/live.cell;
  let edge = min(p,vec2f(f32(live.n-1))-p);
  let left = min(edge.x,edge.y)*live.cell;
  if (left <= 0.0) { return Live(); }
  let i = i32(p.y)*live.n+i32(p.x);
  let f = fract(p);
  let a = live_row(i,f.x);
  let b = live_row(i+live.n,f.x);
  let share = smoothstep(0.0,4.0,left)*mix(a.share,b.share,f.y);
  return Live(mix(a.rise,b.rise,f.y),mix(a.lean,b.lean,f.y),mix(a.flow,b.flow,f.y),0.0,0.0,0.0,share);
}
