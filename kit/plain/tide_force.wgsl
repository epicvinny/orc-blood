// The waves in the drawing are at the requested instant. Wind the
// same phases back to each fixed step, including during a cold start.
@group(0) @binding(2) var<storage,read_write> floor_: array<Floor>;
@group(0) @binding(3) var<storage,read_write> state: array<vec4f>;
@group(0) @binding(4) var<storage,read_write> rim: array<vec4f>;
@group(0) @binding(5) var<storage,read_write> clock_: TideClock;
@group(0) @binding(6) var<storage,read_write> last: array<vec4f>;
struct Push { at: vec4f, by: vec4f, hull: vec4f }
@group(0) @binding(7) var<storage,read> pushes: array<Push>;
@group(0) @binding(8) var<storage,read_write> pour: array<vec2f>;
const DRY = 0.004;

fn offshore(world: vec2f, bed_: Floor, ago: f32) -> vec3f {
  let depth = max(bed_.level - bed_.bottom,0.0);
  let part = 1.0-exp(-depth*water.foam.w);
  var wave = vec3f(0.0);
  for (var i = 0u; i < min(u32(water.rest.z),16u); i++) {
    let w = water.waves[i];
    if (w.by.w < 1.5) { break; }
    let angle = TURN*(dot(w.at.xy,world-grid.eye)+w.at.z) - w.by.z*ago;
    wave += vec3f(w.at.w,w.by.xy*w.by.z)*cos(angle);
  }
  // The centre is free to run past the chart where the film is thin.
  wave_age = ago;
  let surf = surf_at(bed_.shore,world).x;
  return vec3f(wave.x*part + surf, wave.yz*part);
}

var<workgroup> quickest: atomic<u32>;
@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let p = vec2i(id.xy);
  let j = home(p);
  let b = floor_[j];
  let world = world_at(p);
  let now = grid.first + f32(clock_.tick)/60.0;
  let ago = now-water.rest.w;
  var aim = vec3f(b.level,b.runs);
  if (b.sea > 0.0 && b.known > 0.0) { aim = mix(aim,offshore(world,b,ago),b.sea); }
  let h = max(0.0,aim.x-b.bottom);
  let wanted = vec3f(h,h*aim.yz);
  let edge = min(p,vec2i(grid.side-1)-p);
  let metres = f32(min(edge.x,edge.y))*grid.cell;
  // Open reaches lose a wake to the unresolved turbulent drag around
  // rocks. Otherwise a small disturbance can feed on a standing jump.
  let rate = 60.0*(1.0-smoothstep(0.0,5.0,metres)) + 0.65*(1.0-b.sea);
  var q = state[j];
  if (b.fresh != 0.0) {
    q = select(vec4f(wanted,b.bottom),charted(b),b.sea == 0.0);
    floor_[j].fresh = 0.0;
    last[j] = vec4f(0.0,extra_flow(q,b),h);
  } else {
    let before = rim[j];
    last[j] = vec4f((q.x-before.x)*smoothstep(0.0,DRY,max(q.x,before.x)),extra_flow(q,b),q.x);
  }
  rim[j] = vec4f(aim.x-b.bottom,wanted.yz,rate);
  // The surface chart resolves the incoming breaker but the two
  // horizontal momenta do not include the plunging part of the crest.
  // Release its lost head into a shoreward jet. Only momentum enters:
  // the rising tongue takes its water from the shallows behind it.
  var breaker = 0.0;
  if (b.sea > 0.0 && water.surf.x > 0.0 && q.x > DRY && q.x < 0.85 && b.shore < 3.5) {
    let x = vec2i(1,0);
    let z = vec2i(0,1);
    let into = vec2f(floor_[within(p-x)].shore - floor_[within(p+x)].shore,
                     floor_[within(p-z)].shore - floor_[within(p+z)].shore);
    let shoreward = into/max(0.01,length(into));
    let phase = fract(surf_turn(b.shore,world) + 0.12) - 0.12;
    let falls = exp(-phase*phase*69.0)*(1.0-smoothstep(1.3,3.5,b.shore));
    let head = min(0.46,water.surf.x+water.surf.y);
    let jet = sqrt(19.62*head);
    let present = dot(q.yz,shoreward)/q.x;
    let plunge = falls*b.sea*(1.0-smoothstep(0.45,0.85,q.x));
    let impulse = max(0.0,jet-present)*plunge;
    q = vec4f(q.x,q.yz + shoreward*(q.x*(6.0/60.0)*impulse),q.w);
    // The thin leading edge rolls air under as it climbs a bank.
    // In still water neither this nor the lost head can make foam.
    let front = (1.0-smoothstep(0.02,0.14,q.x))*smoothstep(0.3,1.2,present);
    // A crest spilling into water deeper than its breaking depth
    // still carries momentum, but entrains very little air.
    let breaking = smoothstep(0.58,1.12,water.surf.x/max(0.04,q.x));
    breaker = impulse*breaking*min(0.85,head*3.6) + 1.9*b.sea*front;
  }
  // A newly uncovered column retains a damp stain, even when the
  // water is already below the threshold for a moving sheet.
  let damp = select(pour[j].y,0.0,b.fresh != 0.0);
  let wet = smoothstep(0.003,0.019,q.x)*b.sea;
  let stain = max(wet,max(0.0,damp-1.0/210.0));
  var spray = 0.0;
  if (q.x > DRY) {
    for (var i = 0u; i < grid.bodies; i++) {
      let body = pushes[i];
      let age = now - body.at.z;
      if (body.hull.w > 0.0) {
        let dir = body.hull.xy;
        let delta = world - body.at.xy - age*body.by.xy;
        let along = dot(dir,delta);
        let across = delta-dir*along;
        let width = max(grid.cell,body.at.w*0.5);
        let half_ = max(grid.cell,body.hull.z*0.5);
        let normal = across/(width*width) + dir*(along/(half_*half_));
        let inside = saturate(1.0-dot(normal,delta));
        let relative = body.by.xy - q.yz/q.x;
        let push = max(0.0,dot(relative,normal))/max(0.01,dot(normal,normal));
        // Accelerate water at the bow and drag a slower layer aft.
        let carried = relative*0.065 + normal*(push*0.31);
        q = vec4f(q.x,q.yz + carried*(inside*min(q.x,width)),q.w);
        continue;
      }
      if (age < -0.0001 || age > 0.225) { continue; }
      let radius = max(grid.cell,body.at.w*0.5);
      let d = (world-body.at.xy-body.by.xy*age)/radius;
      let r2 = dot(d,d);
      if (r2 < 6.0) {
        // A radial impulse moves the displaced volume into adjacent
        // columns. Drag entrains the water without adding mass.
        let k = exp(-r2 - age*16.0)*min(1.0,abs(body.by.z)/0.04);
        // A foot tears air into the sheet even below critical speed.
        spray += k*max(0.0,body.by.w)*8.0;
        let drag = (body.by.xy*q.x - q.yz)*0.12;
        let push = d*min(0.6,abs(body.by.z)*6.0)*min(q.x,radius);
        q = vec4f(q.x,q.yz + (drag+push)*k,q.w);
      }
    }
  }
  pour[j] = vec2f(min(5.0,spray+breaker),stain);
  state[j] = q;
  let speed = max(abs(q.y),abs(q.z))/max(q.x,DRY) + sqrt(9.81*q.x);
  atomicMax(&quickest,bitcast<u32>(speed));
  workgroupBarrier();
  if (lane == 0u) { atomicMax(&clock_.fastest,atomicLoad(&quickest)); }
}
