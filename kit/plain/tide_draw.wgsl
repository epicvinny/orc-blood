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
// five centimetres even just after an impact.
fn rise(j: u32) -> f32 {
  let q = state[j];
  let h = mix(last[j].w,q.x,grid.blend);
  let wet = smoothstep(0.0,0.004,max(q.x,rim[j].x));
  let d = mix(last[j].x,(q.x-rim[j].x)*wet,grid.blend);
  // Only a shallow film can overtake the contour in the chart. Never
  // compress a few millimetres of run-up back into the ground.
  let deep = smoothstep(0.045,0.15,h);
  let bounded = d*inverseSqrt(1.0+400.0*d*d);
  return mix(clamp(d,-0.4,0.4),bounded,deep);
}

@compute @workgroup_size(8,8)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let j = home(p);
  if (all(p == vec2i(0))) {
    drawn.start = world_at(p);
    drawn.n = grid.side;
    drawn.cell = grid.cell;
  }
  let x = vec2i(1,0);
  let y = vec2i(0,1);
  let slope = vec2f(rise(within(p+x))-rise(within(p-x)),rise(within(p+y))-rise(within(p-y)))/(2.0*grid.cell);
  let flow = mix(last[j].yz,extra_flow(state[j],floor_[j]),grid.blend);
  // A camera can move between two steps. Do not show the column
  // that used this address at the opposite edge in the meantime.
  let known = floor_[j].known * (1.0-floor_[j].fresh);
  drawn.field[p.y*grid.side+p.x] = vec4u(bitcast<u32>(rise(j)),pack2x16float(slope),pack2x16float(flow),bitcast<u32>(known));
  // Put the interpolated tracer beside the heights. One binding for
  // both, including on devices with few vertex storage slots.
  let span = 4u*u32(grid.side*grid.side);
  let layer = span*clock_.layer;
  var white: vec4u;
  for (var k = 0u; k < 4u; k++) {
    let now = froth(trail[4u*j + k + layer]);
    let then = froth(trail[4u*j + k + span-layer]);
    let amount = select(mix(then,now,grid.blend),now,clock_.tick == 1u && new_ground(p));
    white[k] = pack4x8unorm(vec4f(amount/1.5,pour[j].y));
  }
  drawn.field[(grid.side+p.y)*grid.side+p.x] = white;
}
