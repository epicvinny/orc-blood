@group(0) @binding(1) var<storage,read> state: array<vec4f>;
@group(0) @binding(2) var<storage,read> rim: array<vec4f>;
@group(0) @binding(3) var<storage,read> last: array<vec4f>;
@group(0) @binding(4) var<storage,read> floor_: array<Floor>;
@group(0) @binding(5) var<storage,read_write> drawn: LiveMap;

// The field is a correction to what the rules say. Give the thin
// sheet washing up the beach room to run. Keep deeper water within
// five centimetres even just after an impact.
fn rise(j: u32) -> f32 {
  let q = state[j];
  let h = mix(last[j].w,q.x,grid.blend);
  let limit = mix(0.24,0.05,smoothstep(0.04,0.15,max(h,rim[j].x)));
  let d = mix(last[j].x,(q.x-rim[j].x)*smoothstep(0.0,0.004,max(q.x,rim[j].x)),grid.blend);
  return d*inverseSqrt(1.0+(d/limit)*(d/limit));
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
  let flow = mix(last[j].yz,state[j].yz/max(0.004,state[j].x),grid.blend);
  drawn.field[p.y*grid.side+p.x] = vec4u(bitcast<u32>(rise(j)),pack2x16float(slope),pack2x16float(flow),bitcast<u32>(floor_[j].known));
}
