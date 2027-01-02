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
  let surf = breaker_at(bed_.shore,world,water.surf.w + ago*water.surf.z).x;
  return vec3f(wave.x*part + surf, wave.yz*part);
}

var<workgroup> quickest: atomic<u32>;
@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let p = vec2i(id.xy);
  let j = home(p);
  let b = floor_[j];
  let world = world_at(p);
  let elapsed = clock_.tick-grid.done;
  let now = grid.first + f32(elapsed)/60.0;
  let ago = now-water.rest.w;
  var aim = vec3f(b.level,b.runs);
  if (b.sea > 0.0 && b.known > 0.0) { aim = mix(aim,offshore(world,b,ago),b.sea); }
  let h = max(0.0,aim.x-b.bottom);
  let wanted = vec3f(h,h*aim.yz);
  let edge = min(p,vec2i(grid.side-1)-p);
  let metres = f32(min(edge.x,edge.y))*grid.cell;
  // Open reaches lose a wake to the unresolved turbulent drag around
  // rocks. Otherwise a small disturbance can feed on a standing jump.
  let rate = 60.0*(1.0-smoothstep(0.0,5.0,metres)) + 0.9*(1.0-b.sea);
  var q = checked_column(state[j],b);
  if (b.fresh != 0.0) {
    q = checked_column(select(vec4f(wanted,b.bottom),charted(b),b.sea == 0.0),b);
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
  // The crest is 30 percent of the incident wave height. A ripple
  // can wet a stone without rolling over or driving a jet up the bank.
  let incident = water.surf.x/0.30;
  let breaks = smoothstep(0.15,0.85,incident);
  var breaker = 0.0;
  if (b.sea > 0.0 && breaks > 0.0 && q.x > DRY && q.x < 0.85 && b.shore < 3.5) {
    let x = vec2i(1,0);
    let z = vec2i(0,1);
    let into = vec2f(floor_[within(p-x)].shore - floor_[within(p+x)].shore,
                     floor_[within(p-z)].shore - floor_[within(p+z)].shore);
    let shoreward = into/max(0.01,length(into));
    let phase = fract(breaker_turn(b.shore,world,water.surf.w + ago*water.surf.z) + 0.12) - 0.12;
    // The breaker gives up its momentum before the waterline. A push
    // on land would keep the last centimetre climbing against gravity.
    let falls = exp(-phase*phase*90.0)*(1.0-smoothstep(1.3,3.5,b.shore));
    let head = min(0.46,water.surf.x+water.surf.y);
    let jet = 2.0*sqrt(9.81*head)*breaks;
    let present = dot(q.yz,shoreward)/q.x;
    let plunge = falls*b.sea*smoothstep(0.0,0.55,b.shore)*(1.0-smoothstep(0.45,0.85,q.x));
    let impulse = max(0.0,jet-present)*plunge;
    q = vec4f(q.x,q.yz + shoreward*(q.x*(6.0/60.0)*impulse),q.w);
    // The thin leading edge rolls air under as it climbs a bank.
    // In still water neither this nor the lost head can make foam.
    let front = (1.0-smoothstep(0.02,0.14,q.x))*smoothstep(0.3,1.2,present);
    // A crest spilling into water deeper than its breaking depth
    // still carries momentum, but entrains very little air.
    let breaking = smoothstep(0.58,1.12,water.surf.x/max(0.04,q.x));
    breaker = 0.5*impulse*breaking*min(0.85,head*3.6) + 1.9*b.sea*front*breaks;
  }
  // The last low crest catches in the gaps between shallow stones.
  // Air enters at the front only. Carry it through the drawdown.
  if (b.sea > 0.0 && incident > 0.0 && incident < 0.55 && q.x > DRY && q.x < 0.20 && b.shore < 1.6) {
    let pulse = smoothstep(0.025,0.27,(aim.x-b.level)/incident);
    let lip = 1.0-smoothstep(0.055,0.20,q.x);
    breaker += 0.95*b.sea*pulse*lip*smoothstep(0.01,0.06,incident)*(1.0-smoothstep(0.28,0.55,incident));
  }
  // A bore runs up a slope much faster than the return flow. The
  // chart gives the landward distance in seconds at 1.6 m/s.
  // Limit the run by both the incident head and the time to turn.
  let rise = b.bottom-b.level;
  if (incident > 0.55 && b.sea > 0.0 && b.known > 0.0 && rise > 0.0 && rise < min(0.9,1.2*incident) && b.shore > -3.75) {
    let phase = fract(breaker_turn(0.0,world,water.surf.w + ago*water.surf.z));
    let distance = max(0.0,-1.6*b.shore);
    let run = min(6.0,4.8*incident);
    let outward = min(1.0,phase/0.36);
    let inward = smoothstep(0.36,0.96,phase);
    let edge = run*(outward*(2.0-outward)-inward);
    let sheet = smoothstep(0.0,0.32,edge-distance)*smoothstep(0.55,0.9,incident)*b.sea;
    if (sheet > 0.0) {
      let x = vec2i(1,0);
      let z = vec2i(0,1);
      let into = vec2f(floor_[within(p-x)].shore-floor_[within(p+x)].shore,
                       floor_[within(p-z)].shore-floor_[within(p+z)].shore);
      let way = into/max(0.01,length(into));
      let speed = run*water.surf.z*(2.0*(1.0-outward)/0.36 - 2.4*sqrt(inward*(1.0-inward)));
      let depth = max(q.x,0.029*sheet*(1.0-0.55*inward));
      q = vec4f(depth,mix(q.yz,way*speed*depth,0.42*sheet),q.w);
      breaker += 4.5*sheet*(1.0-smoothstep(0.15,0.85,edge-distance))*(1.0-inward);
    }
  }
  // Only a thin sheet runs beyond still water. Lose the excess
  // momentum with the water so that the front cannot accelerate.
  // On a gentle slope a ripple can run across more than one dry
  // cell without ever breaking. Follow its advancing contour there,
  // keeping only a film. The retreat must drain on its own.
  let above = b.bottom-b.level;
  if (b.sea > 0.0 && b.known > 0.0 && above > 0.0 && b.shore > -1.6 && incident > 0.0) {
    let climb = min(1.2*incident,2.2*max(0.0,aim.x-b.level));
    let front = smoothstep(0.0,0.025,climb-above);
    let film = min(0.012,incident*0.16)*front*b.sea*(1.0-breaks);
    q.x = max(q.x,film);
  }
  if (b.sea > 0.0 && b.bottom > b.level && q.x > 0.0) {
    let reach = min(0.9,1.2*incident);
    let film = min(mix(0.01,0.03,breaks),max(0.0,reach-above));
    let left = min(q.x,mix(q.x,film,b.sea*smoothstep(0.0,0.035,above)));
    q = vec4f(left,q.yz*(left/q.x),q.w);
  }
  // Land absorbs the stranded film. Take its momentum with it.
  // Without this last loss the wet front can stick at the dry cutoff.
  if (b.sea > 0.0 && b.bottom > b.level && q.x < 0.04) {
    let left = max(0.0,q.x - b.sea*(0.024/60.0)*(1.0-smoothstep(0.01,0.04,q.x)));
    q = vec4f(left,q.yz*(left/max(q.x,DRY)),q.w);
  }
  // A newly uncovered column retains a damp stain, even when the
  // water is already below the threshold for a moving sheet.
  let damp = select(pour[j].y,0.0,b.fresh != 0.0);
  // The upper edge sheds its film first. Lower pores stay dark
  // through most of the next wave period.
  let wet = smoothstep(0.002,0.010,q.x)*b.sea;
  let drying = mix(4.0,1.6,smoothstep(0.0,max(0.03,incident),above));
  let stain = max(wet,max(0.0,damp-1.0/(60.0*drying)));
  var spray = 0.0;
  if (q.x > DRY) {
    if (grid.walking > 0u && elapsed+1u >= grid.walking) {
      let first = grid.bodies + 2u*(elapsed+1u-grid.walking);
      for (var k = 0u; k < 2u; k++) {
        let body = pushes[first+k];
        let r = body.at.z;
        let arm = world-body.at.xy;
        let width = max(1.25*grid.cell,1.45*r);
        let d = arm/width;
        let rr = dot(d,d);
        if (r <= 0.0 || rr > 5.0) { continue; }
        // Stop the approaching flow at the bow. Leave the sides
        // free to close behind it. A blow sends water out all round.
        let relative = body.by.xy - q.yz/q.x;
        let speed = min(8.0,length(relative));
        let through = relative * (speed/max(0.01,length(relative)));
        let face = max(0.0,dot(through,d))/max(0.18,rr);
        let impact = body.at.w;
        let weight = exp(-rr)*min(1.0,1.6*r/width);
        let pull = through*0.14 + d*(face*0.63 + 3.6*impact);
        q = vec4f(q.x,q.yz + pull*(weight*min(q.x,2.5*r)),q.w);
        // Air is torn in at the shoulders, even on a submerged stride.
        spray += weight*(min(12.0,speed*3.6)*(0.62+rr) + 28.0*impact);
      }
    }
    for (var i = 0u; i < grid.bodies; i++) {
      let body = pushes[i];
      let age = now - body.at.z;
      if (body.hull.w < 0.0) {
        // Reconstruct the last few steps in the frame of the stream.
        // Once shed, the foam is transported by the solved velocity.
        let velocity = body.by.xy;
        let arm = world-body.at.xy-age*(velocity+b.runs);
        let radius = 0.62*body.at.w;
        let rr = dot(arm,arm)/(radius*radius);
        if (rr < 6.0) { spray += 112.0*body.by.z*exp(-rr); }
        // A cut lacks several seconds of drift. Start with the wake
        // of this course, then let it advect and break up as usual.
        if (elapsed == 0u && all(grid.shift == vec2i(grid.side))) {
          let speed = max(0.2,length(velocity));
          let way = velocity/speed;
          let behind = -dot(arm,way);
          let across = dot(arm,vec2f(-way.y,way.x));
          let spread = radius+0.055*max(0.0,behind);
          let seconds = max(0.0,behind)/speed;
          if (behind > 0.0 && behind < 8.0) {
            spray += 210.0*body.by.z*exp(-0.72*seconds-across*across/(spread*spread));
          }
        }
        continue;
      }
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
  pour[j] = vec2f(min(32.0,spray+min(16.0,breaker)),stain);
  q = checked_column(q,b);
  state[j] = q;
  let speed = max(abs(q.y),abs(q.z))/max(q.x,DRY) + sqrt(9.81*q.x);
  atomicMax(&quickest,bitcast<u32>(speed));
  workgroupBarrier();
  if (lane == 0u) { atomicMax(&clock_.fastest,atomicLoad(&quickest)); }
}
