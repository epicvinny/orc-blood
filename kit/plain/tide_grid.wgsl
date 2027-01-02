// The square moves one cell at a time. Keep old samples at their world
// addresses, but clamp the stencil at the edge before wrapping it.
struct TideGrid {
  corner: vec2i,
  shift: vec2i,
  side: i32,
  cell: f32,
  sea: f32,
  blend: f32,
  eye: vec2f,
  first: f32,
  bodies: u32,
}

// The chart stores velocities. Recover the same momenta in every pass,
// even at a stone where a positive velocity meets zero depth.
fn charted(b: Floor) -> vec4f {
  let h = max(0.0,b.level-b.bottom);
  return vec4f(h,select(vec2f(0.0),b.runs*h,h >= 0.004),b.bottom);
}

fn extra_flow(q: vec4f,b: Floor) -> vec2f {
  let chart = charted(b);
  let u = chart.yz/max(0.004,chart.x);
  return q.yz/max(0.004,q.x) - u*(1.0-b.sea);
}
@group(0) @binding(0) var<uniform> grid: TideGrid;

fn home(p: vec2i) -> u32 {
  let n = grid.side;
  let xy = (p + grid.corner % n + n) % n;
  return u32(xy.y * n + xy.x);
}
fn within(p: vec2i) -> u32 {
  return home(clamp(p, vec2i(0), vec2i(grid.side-1)));
}
fn new_ground(p: vec2i) -> bool {
  let q = p + grid.shift;
  return any(q < vec2i(0)) || any(q >= vec2i(grid.side));
}
fn world_at(p: vec2i) -> vec2f {
  return (vec2f(p + grid.corner) + 0.5) * grid.cell;
}
fn overhead(world: vec2f) -> vec4f {
  let uv = (world / grid.cell - vec2f(grid.corner)) / f32(grid.side);
  return vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.5, 1.0);
}

struct Floor {
  bottom: f32,
  level: f32,
  sea: f32,
  shore: f32,
  runs: vec2f,
  known: f32,
  fresh: f32,
}
struct TideClock {
  fastest: atomic<u32>,
  tick: u32,
  parts: u32,
  layer: u32,
}
