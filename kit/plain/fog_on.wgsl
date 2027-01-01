// Never filter across sheets. Reconstruct the exact end of the ray from
// reverse depth. The water plane is drawn without writing depth.
@group(1) @binding(0) var summed: texture_2d<f32>;
@group(1) @binding(1) var soft_fog: sampler;
@group(3) @binding(0) var floor_depth: texture_depth_2d;
fn fog_at(uv: vec2f, k: f32) -> vec4f {
  if (k < 1.0) { return vec4f(0.0); }
  let p = vec2f(uv.x, (uv.y + min(k, fog.grid.z) - 1.0) / fog.grid.z);
  return textureSampleLevel(summed, soft_fog, p, 0.0);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy * frame.size.zw;
  let ray = fog_ray(uv);
  let depth = textureLoad(floor_depth, vec2i(pos.xy), 0);
  var end = frame.matrix[3].z / max(depth, 1e-7);
  if (frame.sea_at.y > 0.0 && frame.sea_at.x < 0.0 && ray.y < -1e-5) {
    end = min(end, frame.sea_at.x / ray.y);
  }
  let z = min(end * length(ray) / fog.grid.w, 1.0) * fog.grid.z * fog.grid.z;
  let k = floor(sqrt(z));
  let fraction = (z - k * k) / (2.0 * k + 1.0);
  let edge = 0.5 / fog.grid.xy;
  let sample_at = clamp(uv, edge, 1.0 - edge);
  let f = mix(fog_at(sample_at, k), fog_at(sample_at, k + 1.0), fraction);
  return vec4f(f.rgb / max(f.a, 1e-6), f.a);
}
