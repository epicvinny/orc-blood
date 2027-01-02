// Depth and momenta per metre, then bed height. Each invocation owns
// the east and south faces. Its neighbours use the very same flux.
@group(0) @binding(1) var<storage, read_write> state: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> trial: array<vec4f>;
@group(0) @binding(3) var<storage, read> rim: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> clock_: TideClock;
struct Stage { part: u32, finish: u32, roughness: f32, speed: f32 }
@group(0) @binding(5) var<uniform> stage: Stage;
@group(0) @binding(6) var<storage, read> floor_: array<Floor>;
@group(0) @binding(7) var<storage, read_write> balance: array<vec4f>;
const G = 9.81;
const DRY = 0.004;

fn column(p: vec2i) -> vec4f {
  let at = within(p);
  var q: vec4f;
  if (stage.finish == 2u) { q = charted(floor_[at]); }
  else if (stage.finish == 0u) { q = state[at]; } else { q = trial[at]; }
  // Near the wet front a drop with a little momentum must not run
  // arbitrarily fast. Taper below the dry depth only. Tapering
  // earlier traps several millimetres of water on a draining slope.
  let hh = q.x*q.x;
  let u = q.yz * (q.x * inverseSqrt(max(hh*hh, DRY*DRY*DRY*DRY)*0.5 + hh*hh*0.5));
  return vec4f(q.x, q.x + q.w, u);
}

fn half_slope(a: vec4f, b: vec4f, c: vec4f) -> vec4f {
  let l = 0.7*(b-a);
  let r = 0.7*(c-b);
  let m = 0.25*(c-a);
  var d = max(vec4f(0.0), min(m, min(l,r))) + min(vec4f(0.0), max(m, max(l,r)));
  if (min(a.x,min(b.x,c.x)) < DRY) { d.x = 0.0; d.y = 0.0; }
  return d;
}

// HLLC for shallow water. The sign of the contact speed is also
// the sign of the mass flux, so it chooses the transverse velocity.
fn flux(h: vec2f, u: vec2f, v: vec2f) -> vec3f {
  let c = sqrt(G*h);
  let middle = 0.5*(u.x + u.y) + c.x - c.y;
  let spread = 0.5*(c.x + c.y) + 0.25*(u.x - u.y);
  let l = min(0.0, select(min(u.x - c.x, middle - spread), u.y - 2.0*c.y, h.x < 1e-5));
  let r = max(0.0, select(max(u.y + c.y, middle + spread), u.x + 2.0*c.x, h.y < 1e-5));
  let hu = h*u;
  let f = hu*u + (0.5*G)*h*h;
  let q = (r*vec2f(hu.x,f.x) - l*vec2f(hu.y,f.y) + (l*r)*vec2f(h.y-h.x, hu.y-hu.x)) / max(1e-7,r-l);
  return vec3f(q, q.x*select(v.x, v.y, q.x < 0.0));
}

// Second order hydrostatic reconstruction (SIAM J. Sci. Comput.
// 25, 2050–2065). Subtract the cell's own pressure from BOTH faces.
// This leaves a difference of levels, exactly zero on a rough lake.
struct Face { before: vec3f, after: vec3f }
fn face(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> Face {
  if (max(b.x,c.x) < DRY) { return Face(vec3f(0.0), vec3f(0.0)); }
  let left = b + half_slope(a,b,c);
  let right = c - half_slope(b,c,d);
  let top = max(left.y-left.x, right.y-right.x);
  let e = vec2f(left.y, right.y);
  let h = max(e - top, vec2f(0.0));
  let f = flux(h, vec2f(left.z,right.z), vec2f(left.w,right.w));
  let pressure = 0.5*G*((vec2f(b.x,c.x) + vec2f(left.x,right.x))*(e-vec2f(b.y,c.y)) - h*h);
  return Face(f + vec3f(0.0,pressure.x,0.0), f + vec3f(0.0,pressure.y,0.0));
}

var<workgroup> east: array<vec3f,256>;
var<workgroup> south: array<vec3f,256>;
var<workgroup> parts: u32;

@compute @workgroup_size(16,16)
fn cs(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u,
      @builtin(local_invocation_index) i: u32) {
  if (stage.finish == 2u) {
    let lo = vec2i(group.xy*15u);
    let hi = lo + 14;
    // Old and new clamped edges each affect two columns.
    if (all(min(lo,lo+grid.shift) >= vec2i(2)) &&
        all(max(hi,hi+grid.shift) < vec2i(grid.side-2))) { return; }
  }
  if (i == 0u) { parts = select(clock_.parts,1u,stage.finish == 2u); }
  let count = workgroupUniformLoad(&parts);
  if (stage.part >= count) { return; }
  let p = vec2i(group.xy*15u + local.xy) - 1;
  let x = vec2i(1,0);
  let y = vec2i(0,1);
  let b = column(p);
  let fx = face(column(p-x),b,column(p+x),column(p+2*x));
  let fy = face(column(p-y).xywz,b.xywz,column(p+y).xywz,column(p+2*y).xywz);
  east[i] = fx.after;
  south[i] = fy.after.xzy;
  workgroupBarrier();
  if (any(local.xy == vec2u(0)) || any(p >= vec2i(grid.side))) { return; }
  let j = home(p);
  let b0 = floor_[j];
  let across = (fx.before-east[i-1u]) + (fy.before.xzy-south[i-16u]);
  if (stage.finish == 2u) {
    // Net face fluxes and white already accounted for by the chart.
    // Rebuild the two-cell stencil only where the window changed.
    var source = 0.0;
    let q = charted(b0);
    if (b0.sea < 1.0 && q.x >= 0.006) {
      let u = q.yz/q.x;
      let dx = (speed_of(charted(floor_[within(p+x)]),u)-speed_of(charted(floor_[within(p-x)]),u))*(0.5/grid.cell);
      let dz = (speed_of(charted(floor_[within(p+y)]),u)-speed_of(charted(floor_[within(p-y)]),u))*(0.5/grid.cell);
      source = foam_source(q,dx,dz);
    }
    balance[j] = vec4f(across,source)*(1.0-b0.sea);
    return;
  }
  let dt = 1.0 / (60.0*f32(count));
  let delta = (dt/grid.cell)*(across-balance[j].xyz);
  let old = state[j];
  var q = old.xyz - delta;
  if (stage.finish != 0u) {
    q = 0.5*(old.xyz + trial[j].xyz - delta);
    let wanted = rim[j];
    let error = wanted.x - q.x;
    let relax = select(0.0, max(0.0,abs(error)-0.05)*sign(error), q.x > 0.15);
    if (wanted.w >= 0.0) {
      q.x += dt * 2.5 * relax;
      q += (vec3f(max(0.0,wanted.x),wanted.yz) - q)*min(1.0,dt*wanted.w);
    }
  }
  q.x = max(0.0, q.x);
  var momentum = vec2f(0.0);
  if (q.x >= DRY) {
    let speed = length(q.yz)/q.x;
    // Semi-implicit Manning drag, half of it in the predictor.
    let rough = G * stage.roughness * stage.roughness;
    let drag = 1.0 + dt*select(0.5, 0.75, stage.finish != 0u)*rough*speed / pow(q.x, 1.3333333);
    // Bed drag dissipates the perturbation. The head driving the
    // chart already pays for the drag on its undisturbed current.
    let current = charted(b0).yz*(1.0-b0.sea);
    momentum = current + (q.yz-current) / max(drag,speed/stage.speed);
  }
  let next = checked_column(vec4f(q.x,momentum,old.w),b0);
  if (stage.finish == 0u) { trial[j] = next; } else { state[j] = next; }
}
