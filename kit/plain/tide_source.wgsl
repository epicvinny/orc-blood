// Velocities near a dry face follow their wet neighbour. Use exactly
// the same compression, shear and fall for the chart and the wake.
fn speed_of(q: vec4f, fallback: vec2f) -> vec2f {
  return select(fallback,q.yz/max(q.x,0.01),q.x > 0.01);
}

fn foam_source(q: vec4f, dx: vec2f, dz: vec2f) -> f32 {
  if (q.x < 0.006) { return 0.0; }
  let u = q.yz/q.x;
  let speed = length(u);
  let froude = speed*inverseSqrt(9.81*q.x);
  let press = max(0.0,-dx.x-dz.y-1.1);
  let jump = press*min(2.0,0.9*speed)*saturate((froude-0.45)*2.0);
  let fall = saturate((froude-1.7)*0.9)*saturate((speed-1.6)*0.7);
  let shear = max(abs(dz.x+dx.y)-4.0,0.0)*min(2.0,speed);
  return min(5.0,0.85*jump + 0.9*fall + 0.05*shear);
}
