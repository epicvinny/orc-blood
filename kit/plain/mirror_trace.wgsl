// Screen-space ray tracing after McGuire and Mara (2014). A point on the reflected ray projects
// back into the same view as the depth. Do not let an off-screen point wrap to the far edge.
fn project_eye(point: vec3f) -> vec2f {
  let clip = frame.matrix * vec4f(point, 1.0);
  return (clip.xy / max(clip.w, 0.0001)) * vec2f(0.5, -0.5) + 0.5;
}
fn inside_eye(uv: vec2f) -> bool {
  return all(uv >= vec2f(0.0)) && all(uv < vec2f(1.0));
}

// Colour and confidence. A miss keeps the reflection of the sky or the room already in the surface.
// The cone grows with squared roughness. Four deterministic taps keep a still floor still.
fn reflected(place: vec3f, n: vec3f, view: vec3f, rough: f32, far: f32) -> vec4f {
  let way = reflect(-view, n);
  let origin = place + n * (0.016 + far * 0.0008);
  let slope = dot(way, frame.ahead.xyz);
  let count = u32(local.work.y) * 4u;
  let reach = min(22.0, (far - frame.matrix[3].z) / max(0.0001, -slope));
  let start = dot(origin, frame.ahead.xyz);
  var last = 0.0;
  var before = true;
  for (var i = 1u; i <= count; i++) {
    let part = f32(i) / f32(count);
    let step_m = (0.14 + 0.007 * far) + part * part * reach;
    let point = origin + step_m * way;
    let uv = project_eye(point);
    if (!inside_eye(uv) || start + slope * step_m <= frame.matrix[3].z) { break; }
    let behind = start + slope * step_m - metres(vec2i(uv * frame.size.xy));
    if (before && behind >= 0.0) {
      var lo = last;
      var hi = step_m;
      for (var j = 0; j < 4; j++) {
        let mid = 0.5 * (lo + hi);
        let p = vec2i(project_eye(origin + mid * way) * frame.size.xy);
        if (start + slope * mid < metres(p)) { lo = mid; } else { hi = mid; }
      }
      let hit = project_eye(origin + hi * way);
      let pixel = vec2i(hit * frame.size.xy);
      let error = abs(start + slope * hi - metres(pixel));
      let edge = min(hit, 1.0 - hit);
      let facing = -dot(way, unpack_normal(textureLoad(form, pixel, 0).zw));
      let thick = 0.045 + 0.012 * far + 0.034 * (step_m - last);
      let confidence = smoothstep(0.0, 0.08, min(edge.x, edge.y)) * smoothstep(0.04, 0.30, facing)
          * (1.0 - smoothstep(0.3 * thick, thick, error)) * smoothstep(0.09, 0.30, hi);
      if (confidence > 0.0) {
        let w = clamp(rough * rough * hi / max(far, 0.2) * frame.size.y * 0.11, 0.0, 8.0);
        let delta = w * frame.size.zw;
        var colour = vec3f(0.0);
        for (var k = 0; k < 4; k++) {
          let offset = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0;
          colour += textureSampleLevel(lit, soft_, hit + offset * delta, 0.0).rgb;
        }
        return vec4f(min(colour * 0.25, vec3f(3.0)), confidence);
      }
    }
    before = behind < 0.0;
    last = step_m;
  }
  return vec4f(0.0);
}

fn mirror_light(place: vec3f, normal: vec3f, surface: vec4f, far: f32, world: vec4f) -> vec4f {
  let rough = surface.x;
  // Zero marks forms without a material, such as distant crowds.
  if (rough <= 0.0 || rough >= 0.72 || surface.y > 0.5 || local.amount.z <= 0.0) { return vec4f(0.0); }
  let view = normalize(-place);
  let facing = saturate(dot(normal, view));
  if (facing < 0.02) { return vec4f(0.0); }
  let reflected_light = reflected(place, normal, view, rough, far);
  let fresnel = 0.055 + 0.945 * pow(1.0 - facing, 5.0);
  let amount = min(0.7, fresnel * local.amount.z) * (1.0 - smoothstep(0.08, 0.72, rough));
  let fallback = world.rgb * (1.0 - reflected_light.a);
  return vec4f(reflected_light.rgb * reflected_light.a + fallback, reflected_light.a) * amount;
}
