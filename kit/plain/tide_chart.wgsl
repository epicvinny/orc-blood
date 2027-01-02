// Look straight down through the river mesh. Keep the chart current in
// world axes, including its cross-stream component at a bend.
struct Course {
  @builtin(position) at: vec4f,
  @location(0) chart: vec4f,
  @location(1) sea: f32,
}
@vertex fn vs(@location(0) at: vec4f, @location(1) down: vec4f,
              @location(2) runs: vec4f, @location(3) lies: vec4f) -> Course {
  let flow = down.xy*down.w + vec2f(-down.y,down.x)*runs.x;
  return Course(overhead(at.xz), vec4f(at.y-grid.sea,flow,lies.w), lies.z);
}
struct Chart { @location(0) river: vec4f, @location(1) sea: f32 }
@fragment fn fs(c: Course) -> Chart {
  if (!new_ground(vec2i(c.at.xy))) { discard; }
  return Chart(c.chart,c.sea);
}
