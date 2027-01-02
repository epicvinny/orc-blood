// Look straight down through the river mesh. Keep the chart current in
// world axes, including its cross-stream component at a bend.
@group(1) @binding(0) var current: texture_2d_array<f32>;
struct Course {
  @builtin(position) at: vec4f,
  @location(0) chart: vec4f,
  @location(1) sea: f32,
  // Place in the map of a surveyed river, then one where there is a map.
  @location(2) map: vec3f,
  @location(3) down: vec2f,
}
@vertex fn vs(@location(0) at: vec4f, @location(1) down: vec4f,
              @location(2) runs: vec4f, @location(3) lies: vec4f) -> Course {
  // A river with a map keeps times and places where the others keep their
  // current. Read as metres a second they would tear the water apart.
  let mapped = runs.w < 0.0;
  let flow = select(down.xy*down.w + vec2f(-down.y,down.x)*runs.x, vec2f(0.0), mapped);
  return Course(overhead(at.xz), vec4f(at.y-grid.sea,flow,lies.w), lies.z,
                vec3f(runs.xy,select(0.0,1.0,mapped)), down.xy);
}
fn texel(p: vec2i) -> vec2f {
  return textureLoad(current,clamp(p,vec2i(0),vec2i(textureDimensions(current))-1),0,0).xy;
}
fn measured(uv: vec2f) -> vec2f {
  let p = uv*vec2f(textureDimensions(current))-0.5;
  let i = vec2i(floor(p));
  let f = fract(p);
  let near = mix(texel(i),texel(i+vec2i(1,0)),f.x);
  let other = mix(texel(i+vec2i(0,1)),texel(i+vec2i(1,1)),f.x);
  return mix(near,other,f.y)*vec2f(10.0,8.0) - vec2f(2.0,4.0);
}
struct Chart { @location(0) river: vec4f, @location(1) sea: f32 }
@fragment fn fs(c: Course) -> Chart {
  if (!new_ground(vec2i(c.at.xy))) { discard; }
  var river = c.chart;
  if (c.map.z > 0.5) {
    let flow = measured(c.map.xy);
    let way = c.down*inverseSqrt(max(dot(c.down,c.down),0.000001));
    let world = way*flow.x + vec2f(-way.y,way.x)*flow.y;
    river = vec4f(river.x,world,river.w);
  }
  return Chart(river,c.sea);
}
