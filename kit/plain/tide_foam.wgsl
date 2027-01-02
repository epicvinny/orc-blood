// Each solved column carries four samples of froth. The outer ring
// refreshes from clear water, so a cut cannot bring an old wake back.
@group(0) @binding(1) var<storage,read> state: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> clock_: TideClock;
@group(0) @binding(3) var<storage,read_write> trail: array<u32>;

fn velocity(p: vec2i, fallback: vec2f) -> vec2f {
  let q = state[within(p)];
  return select(fallback,q.yz/max(q.x,0.01),q.x > 0.01);
}

fn previous(p: vec2i, layer: u32, first: bool) -> vec3f {
  if (any(p < vec2i(0)) || any(p >= vec2i(2*grid.side))) { return vec3f(0.0); }
  let c = p/2;
  if (first && new_ground(c)) { return vec3f(0.0); }
  let offset = u32((p.x&1) + 2*(p.y&1));
  return froth(trail[4u*home(c)+offset+layer]);
}

fn carried(foot: vec2f, layer: u32, first: bool) -> vec3f {
  let p = vec2i(floor(foot));
  let f = fract(foot);
  let a = mix(previous(p,layer,first),previous(p+vec2i(1,0),layer,first),f.x);
  let b = mix(previous(p+vec2i(0,1),layer,first),previous(p+vec2i(1),layer,first),f.x);
  return mix(a,b,f.y);
}

@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let j = home(p);
  let span = 4u*u32(grid.side*grid.side);
  let layer = span*clock_.layer;
  let q = state[j];
  if (q.x < 0.006) {
    for (var k = 0u; k < 4u; k++) { trail[layer+4u*j+k] = 0u; }
    return;
  }
  let u = q.yz/q.x;
  let x = vec2i(1,0);
  let z = vec2i(0,1);
  let dx = (velocity(p+x,u)-velocity(p-x,u))*(0.5/grid.cell);
  let dz = (velocity(p+z,u)-velocity(p-z,u))*(0.5/grid.cell);
  let speed = length(u);
  let froude = speed*inverseSqrt(9.81*q.x);
  let press = max(0.0,-dx.x-dz.y-1.1);
  let jump = press*min(2.0,0.9*speed)*saturate((froude-0.45)*2.0);
  let fall = saturate((froude-1.7)*0.9)*saturate((speed-1.6)*0.7);
  let shear = max(abs(dz.x+dx.y)-4.0,0.0)*min(2.0,speed);
  let source = min(5.0,0.85*jump + 0.9*fall + 0.05*shear);
  let first = clock_.tick == 1u;
  let curl = clamp(dx.y-dz.x,-4.0,4.0);
  for (var k = 0u; k < 4u; k++) {
    let sub = vec2f(f32(k&1u),f32(k>>1u));
    let arm = (sub-0.5)*(grid.cell*0.5);
    let drift = u + (arm.x*dx + arm.y*dz)*0.7 + vec2f(-arm.y,arm.x)*(0.17*curl);
    let foot = vec2f(2*p) + sub - drift/(30.0*grid.cell);
    let was = carried(foot,span-layer,first);
    // Fresh foam opens up into lace. Entrained air clears sooner.
    let born = source*(1.5-was.x);
    let fresh = was.x + (born-was.x*1.1)/60.0;
    let old = was.y + (was.x*0.79-was.y*0.42)/60.0;
    let air = was.z + (source*0.9*(1.5-was.z)-was.z/1.5)/60.0;
    let scale = vec3f(2047.0,2047.0,1023.0);
    let amount = vec3u(saturate(vec3f(fresh,old,air)/1.5)*scale);
    trail[layer+4u*j+k] = amount.x | (amount.y<<11u) | (amount.z<<22u);
  }
}
