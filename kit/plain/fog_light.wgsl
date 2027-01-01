// Frostbite's volumetric lighting (Hillaire, 2015), with an atlas in place
// of a storage volume. The light at a point does not depend on the depth
// of the wall behind it, so the dark edge of a roof cannot bleed into sky.
@group(3) @binding(6) var lamp_maps: texture_depth_2d_array;
@group(3) @binding(7) var lamp_look: sampler_comparison;

fn fog_sun(at: vec3f) -> f32 {
  for (var i = 0u; i < u32(sun.maps.x); i++) {
    let k = sun.cascades[i];
    let p = vec4f(at, 1.0);
    let q = vec3f(dot(p, k.right), dot(p, k.up), dot(p, k.depth));
    if (q.z < 0.999 && max(abs(q.x), abs(q.y)) < 0.97) {
      return textureSampleCompareLevel(shadows, shadow_sampler, q.xy * vec2f(0.5, -0.5) + 0.5, u32(k.size.z), q.z);
    }
  }
  return 1.0;
}

// The lamp faces follow thing.wgsl. There is no surface to bias along.
fn fog_lamp(i: u32, p: vec3f) -> f32 {
  let how = frame.lamp_shades[i];
  if (how.x < 0.0) { return 1.0; }
  let a = abs(p);
  var q: vec3f;
  var side: i32;
  if (a.x >= a.y && a.x >= a.z) { q = vec3f(p.zy, a.x); side = select(0, 1, p.x < 0.0); }
  else if (a.y >= a.z) { q = vec3f(p.xz, a.y); side = select(2, 3, p.y < 0.0); }
  else { q = vec3f(p.xy, a.z); side = select(4, 5, p.z < 0.0); }
  let front = max(q.z, 0.001);
  let uv = q.xy / front * vec2f(0.485, -0.485) + 0.5;
  return textureSampleCompareLevel(lamp_maps, lamp_look, uv, i32(how.x) + side, how.y + how.z / front);
}
fn local_mist(p: vec3f) -> f32 {
  var bank = 0.0;
  for (var i = 0u; i < u32(fog.air.w); i++) {
    let centre = fog.banks[i * 2u];
    let q = (p - centre.xyz) * fog.banks[i * 2u + 1u].xyz;
    let f = max(1.0 - dot(q, q), 0.0);
    bank += centre.w * f * f;
  }
  if (bank <= 0.0) { return fog.air.x; }
  let world = p + frame.eye.xyz;
  let drift = frame.wind.xy * (frame.wind.z * frame.more.w);
  let q = world.xz - drift;
  let wisp = drift_even(q * 0.24 + world.y * 0.32);
  let curl = drift_even(q * 0.75 - world.y * 0.79);
  return fog.air.x + bank * (0.32 + wisp + 0.36 * curl);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let k = floor(pos.y / fog.grid.y);
  let uv = vec2f(pos.x, pos.y - k * fog.grid.y) / fog.grid.xy;
  let way = normalize(fog_ray(uv));
  let unit = fog.grid.w / (fog.grid.z * fog.grid.z);
  let p = way * ((k * k + k + 0.5) * unit);
  let thickness = local_mist(p) * (2.0 * k + 1.0) * unit;
  if (thickness < 0.000001) { return vec4f(0.0); }
  var light = frame.horizon.rgb * 0.20;
  if (fog.air.y > 0.0) {
    let c = dot(way, frame.sun.xyz);
    let phase = 0.0635 / pow(1.2025 - 0.9 * c, 1.5);
    light += sun.sun_light.rgb * (phase * fog.air.y * fog_sun(p) * cloud_shade(p));
  }
  if (fog.air.z > 0.0) {
    for (var i = 0u; i < u32(frame.nebula.w); i++) {
      let lamp = frame.lamps[2u * i];
      let delta = p - lamp.xyz;
      let d = dot(delta, delta);
      if (d >= lamp.w * lamp.w) { continue; }
      let power = frame.lamps[2u * i + 1u];
      let reach = 1.0 - d / (lamp.w * lamp.w);
      let spot = reach * reach / (0.12 + power.w * power.w + d);
      light += power.rgb * (spot * fog_lamp(i, delta) * fog.air.z * 0.16);
    }
  }
  let cover = 1.0 - exp(-thickness);
  return vec4f(light * cover, cover);
}
