// Metres over the chart, slope, extra metres per second, fresh foam, lace
// and entrained air. A zero share leaves the ordinary water untouched.
struct Live { rise: f32, lean: vec2f, flow: vec2f, foam: f32, old: f32, air: f32, share: f32 }

struct LiveMap {
  start: vec2f,
  n: i32,
  cell: f32,
  field: array<vec4u>,
}
@group(2) @binding(15) var<storage,read> live: LiveMap;

const WASH_TOP = 0.9;

fn live_row(i: i32, f: f32) -> Live {
  let a = live.field[i];
  let b = live.field[i+1];
  let h = mix(bitcast<vec2f>(a.xw),bitcast<vec2f>(b.xw),f);
  let slope = mix(unpack2x16float(a.y),unpack2x16float(b.y),f);
  let flow = mix(unpack2x16float(a.z),unpack2x16float(b.z),f);
  return Live(h.x,slope,flow,0.0,0.0,0.0,h.y);
}

fn live_white(p: vec2i) -> vec4f {
  let q = clamp(p,vec2i(0),vec2i(live.n*2-1));
  let i = (live.n+q.y/2)*live.n + q.x/2;
  return unpack4x8unorm(live.field[i][(q.x&1) + 2*(q.y&1)])*vec4f(1.5,1.5,1.5,1.0);
}

fn live_trail(p: vec2f) -> vec4f {
  let q = 2.0*p + 0.5;
  let c = vec2i(floor(q));
  let f = fract(q);
  return mix(mix(live_white(c),live_white(c+vec2i(1,0)),f.x),
             mix(live_white(c+vec2i(0,1)),live_white(c+vec2i(1)),f.x),f.y);
}

// A receding tongue leaves a wet stain and foam on the ground. This
// sample is for the exposed bed only, never a second layer on the sea.
fn live_damp(world: vec2f) -> vec4f {
  let p = (world-live.start)/live.cell;
  let edge = min(p,vec2f(f32(live.n-1))-p);
  let left = min(edge.x,edge.y)*live.cell;
  if (left <= 0.0) { return vec4f(0.0); }
  let i = i32(p.y)*live.n+i32(p.x);
  let f = fract(p);
  let known = mix(live_row(i,f.x).share,live_row(i+live.n,f.x).share,f.y);
  let film = live_trail(p);
  return vec4f(film.w,film.xy,known*smoothstep(0.0,4.0,left));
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
  let stuff = live_trail(p);
  return Live(mix(a.rise,b.rise,f.y),mix(a.lean,b.lean,f.y),mix(a.flow,b.flow,f.y),stuff.x,stuff.y,stuff.z,share);
}
