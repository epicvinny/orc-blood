@group(0) @binding(1) var<storage,read> state: array<vec4f>;
@group(0) @binding(2) var<storage,read> rim: array<vec4f>;
@group(0) @binding(3) var<storage,read> last: array<vec4f>;
@group(0) @binding(4) var<storage,read> floor_: array<Floor>;
@group(0) @binding(5) var<storage,read_write> drawn: LiveMap;
@group(0) @binding(6) var<storage,read> trail: array<u32>;
@group(0) @binding(7) var<storage,read_write> clock_: TideClock;
@group(0) @binding(8) var<storage,read> pour: array<vec2f>;

// The field is a correction to what the rules say. Give the thin
// sheet washing up the beach room to run. Keep deeper water within
// five centimetres even just after an impact. At the sea the limit
// follows the depth of still water and widens towards the bank: in a
// storm the rules' own waterline runs over the beach, and a limit
// that hung on it left one column standing half a metre over the next.
fn rise(j: u32) -> f32 {
  let q = state[j];
  let h = mix(last[j].w,q.x,grid.blend);
  let wet = smoothstep(0.0,0.004,max(q.x,rim[j].x));
  let d = mix(last[j].x,(q.x-rim[j].x)*wet,grid.blend);
  // Only a shallow film can overtake the contour in the chart. Never
  // compress a few millimetres of run-up back into the ground.
  // On a bank the depth of the arriving sheet is not the depth of
  // the sea. Capping its lift would bury it at the peak of the run.
  let b = floor_[j];
  let still = b.level-b.bottom;
  let deep = mix(smoothstep(0.045,0.15,h),smoothstep(0.0,0.35,still),b.sea);
  let most = mix(0.05,mix(0.9,0.05,smoothstep(0.1,1.3,still)),b.sea);
  let bounded = d/sqrt(1.0+d*d/(most*most));
  let top = max(0.4,min(0.9,0.15-rim[j].x)*b.sea);
  return mix(clamp(d,-0.4,top),bounded,deep);
}

// Eight by eight columns and two more on each side, worked out once.
var<workgroup> near: array<f32,144>;

@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) group: vec3u,
      @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lane: u32) {
  let p = vec2i(id.xy);
  let corner = vec2i(group.xy*8u)-2;
  for (var k = lane; k < 144u; k += 64u) {
    near[k] = rise(within(corner+vec2i(i32(k%12u),i32(k/12u))));
  }
  workgroupBarrier();
  let j = home(p);
  if (all(p == vec2i(0))) {
    drawn.start = world_at(p);
    drawn.n = grid.side;
    drawn.cell = grid.cell;
  }
  // Soften the corners of a crest only for the picture. Use the
  // same five heights for the centred normal. No wave loses mass.
  let c = 12u*(local.y+2u)+local.x+2u;
  var slope = vec2f(near[c+1u]-near[c-1u],near[c+12u]-near[c-12u])/(2.0*grid.cell);
  var height = 0.5*near[c]+0.125*(near[c-1u]+near[c+1u]+near[c-12u]+near[c+12u]);
  // A front steeper than this stands in steps where it crosses the
  // square at an angle. Take it from five by five columns instead.
  let steep = smoothstep(0.22,0.55,length(slope))*floor_[j].sea;
  if (steep > 0.0) {
    let hill = array<f32,5>(0.0625,0.25,0.375,0.25,0.0625);
    let side = array<f32,5>(-0.125,-0.25,0.0,0.25,0.125);
    var wide = vec3f(0.0);
    for (var v = 0u; v < 5u; v++) {
      for (var u = 0u; u < 5u; u++) {
        wide += near[c+12u*v+u-26u]*vec3f(side[u]*hill[v],hill[u]*side[v],hill[u]*hill[v]);
      }
    }
    slope = mix(slope,wide.xy/grid.cell,steep);
    height = mix(height,wide.z,steep);
  }
  let flow = mix(last[j].yz,extra_flow(state[j],floor_[j]),grid.blend);
  // A camera can move between two steps. Do not show the column
  // that used this address at the opposite edge in the meantime.
  let known = floor_[j].known * (1.0-floor_[j].fresh);
  drawn.field[p.y*grid.side+p.x] = vec4u(bitcast<u32>(height),pack2x16float(slope),pack2x16float(flow),bitcast<u32>(known));
  // Put the interpolated tracer beside the heights. One binding for
  // both, including on devices with few vertex storage slots.
  let span = 4u*u32(grid.side*grid.side);
  let layer = span*clock_.layer;
  var white: vec4u;
  for (var k = 0u; k < 4u; k++) {
    let now = froth(trail[4u*j + k + layer]);
    let then = froth(trail[4u*j + k + span-layer]);
    let amount = select(mix(then,now,grid.blend),now,clock_.tick-grid.done == 1u && new_ground(p));
    white[k] = pack4x8unorm(vec4f(amount/1.5,pour[j].y));
  }
  drawn.field[(grid.side+p.y)*grid.side+p.x] = white;
}
