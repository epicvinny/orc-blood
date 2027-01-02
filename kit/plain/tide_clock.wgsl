@group(0) @binding(1) var<storage,read_write> clock_: TideClock;

@compute @workgroup_size(1)
fn cs() {
  let speed = bitcast<f32>(atomicExchange(&clock_.fastest,0u));
  clock_.parts = u32(clamp(ceil(speed/(60.0*grid.cell*0.30)),1.0,4.0));
  clock_.tick += 1u;
  clock_.layer ^= 1u;
}
