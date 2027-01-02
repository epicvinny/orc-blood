// Near the surface use the same net of light on overhanging faces.
// When the eye goes under, trace to the bed or to the window into the air.
// Behind water_light.wgsl. Only for a camera close to or below the water.
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  // Above water, reject the sky and distant ground by depth before
  // reading them. Include the diagonal up to the highest overhang.
  let river = abs(water.gravel.w - water.rest.x) > max(0.45, water.rest.y);
  let far = select(18.0, 6.5, river);
  let depth = select(frame.matrix[3].z / far, 1.0, water.gravel.w > 0.0);
  return vec4f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u), depth, 1.0);
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy * frame.size.zw;
  let ray = frame.ahead.xyz + frame.right.xyz * (2.0 * uv.x - 1.0) + frame.up.xyz * (1.0 - 2.0 * uv.y);
  let distance = min(metres_ahead(uv), 200.0);
  let end = ray * distance;
  let level = water.gravel.w;
  let river = abs(level - water.rest.x) > max(0.45, water.rest.y);
  let height = end.y - level;
  let span = length(end.xz);
  let normal = cross(dpdy(end), dpdx(end));
  let fine = distance * length(frame.up.xyz) * 2.0 * frame.size.w;
  let noon = saturate(sun.to_sun.y);
  if (level <= 0.0) {
    // An upright face by the sea also catches light from the water,
    // but only low down. A river has no chart of the bed beside it.
    if (height <= 0.02 || height > 4.5 || span > select(17.0, 4.5, river) || noon == 0.0 || (river && normal.y >= 0.0)) { discard; }
    let face = normal / max(length(normal), 0.000001);
    if (face.y >= 0.32) { discard; }
    let ground = textureSampleLevel(bed, soft_, water.bed.xy + end.xz * water.bed.zw, 0.0).x;
    if (!river && ground >= water.foam.z) { discard; }
    let below = saturate(-face.y);
    let side = (1.0 - smoothstep(0.08, 0.32, abs(face.y))) * (1.0 - smoothstep(0.22, 1.02, height));
    let across = select(side, 0.0, river);
    let facing = below + across * (0.36 + 0.64 * saturate(dot(face.xz, sun.to_sun.xz)));
    // Project up the side as well as across it. Otherwise a strand
    // just below the post would run straight to its top.
    let foot = end.xz + face.xz * (height * across * 0.86);
    let focus = net_of_light(foot + sun.eye.xz, height + across * 0.17, fine);
    let strength = facing * (1.0 - smoothstep(0.3, 4.5, height)) * (1.0 - smoothstep(0.6, 1.0, span / select(17.0, 4.5, river)));
    let colour = vec3f(0.29, 0.41, 0.44) * sun.sun_light.rgb * (noon / PI);
    return vec4f(colour, saturate(strength * max(focus - 0.88, 0.0) * (0.11 + 0.045 * across)));
  }

  let air = level / max(ray.y, 0.0001);
  let through = min(air, distance);
  let view = normalize(ray);
  let path = through * length(ray);
  let day = ambient_from(vec3f(0.0, 1.0, 0.0)) + sun.sun_light.rgb * (noon / PI);
  let green = vec3f(0.69, 1.47, 0.92);
  let body = water.deep.rgb * green * day * exp(-level * 0.16);
  let kept = exp(-water.absorbs.rgb * path * 0.61);
  var seen = body;
  if (air < distance && ray.y > 0.0) {
    // Ripples tip the critical angle for total internal reflection.
    let world = ray.xz * through + sun.eye.xz;
    let t = water.rest.w;
    let a = textureSampleLevel(stream, repeated, world / 3.9 - vec2f(0.042, 0.021) * t, 0.0).xy;
    let b = textureSampleLevel(stream, repeated, world.yx / 1.19 + vec2f(0.033, 0.062) * t, 0.0).yx;
    let lean = (a - 0.5) + (b - 0.5) * 0.46;
    let up = normalize(vec3f(-lean.x, 1.0, -lean.y));
    let window = smoothstep(0.643, 0.68, dot(view, up));
    let bent = clamp(uv + lean * 0.13, vec2f(0.002), vec2f(0.998));
    let outside = textureSampleLevel(scene, soft_, bent, 0.0).rgb;
    let inside = textureSampleLevel(scene, soft_, vec2f(bent.x, 1.0 - bent.y), 1.0).rgb;
    let reflection = mix(body, min(inside * green, day * 0.09), 0.36);
    seen = mix(reflection, outside * vec3f(0.63, 0.91, 0.91), window);
  } else if (path < 50.0) {
    let light = net_of_light(end.xz + sun.eye.xz, max(-height, 0.0), fine);
    let shade = sun_on(end, at.xy);
    let share = saturate(shade.g * noon / max(day.g * PI, 0.0001));
    seen = textureSampleLevel(scene, soft_, uv, 0.0).rgb * mix(1.0, light, share) * vec3f(0.68, 1.0, 0.81);
  }
  return vec4f(mix(body, seen, kept), 1.0);
}
