// Two square grids in a single dispatch. Load the halo once per tile:
// a radial 13 by 13 convolution then needs only shared reads.
struct Push { centre: vec4f, force: vec4f }
struct Step {
  shift: vec4f,
  pushes: array<Push, 2>,
  weights: array<vec4f, 14>,
}
struct Inputs { draw: vec4f, flow: vec4f, steps: array<Step> }
struct Field { count: u32, cells: array<vec4f> }
@group(0) @binding(0) var<storage, read> inputs: Inputs;
@group(0) @binding(1) var<storage, read> before: Field;
@group(0) @binding(2) var<storage, read_write> after: Field;
var<workgroup> tile: array<f32, 784>;

fn read_cell(p: vec2i, side: i32, base: i32, clear: bool) -> vec4f {
  if (clear || any(p < vec2i(0)) || any(p >= vec2i(side))) { return vec4f(0.0); }
  return before.cells[base + p.y * side + p.x];
}

fn pair(m: i32, d: i32) -> f32 { return tile[m - d] + tile[m + d]; }
fn cross_at(m: i32, a: i32) -> f32 { return pair(m, a) + pair(m, a * 28); }
fn diagonal(m: i32, a: i32) -> f32 { return pair(m, a * 27) + pair(m, a * 29); }
fn eight(m: i32, a: i32, b: i32) -> f32 {
  return pair(m, a * 28 - b) + pair(m, a * 28 + b) + pair(m, b * 28 - a) + pair(m, b * 28 + a);
}

@compute @workgroup_size(16, 16)
fn cs(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u,
      @builtin(local_invocation_index) lane: u32) {
  let fine = group.y >= 32u;
  let side = select(512, 256, fine);
  let cell = select(0.025, 0.0125, fine);
  let base = select(0, 262144, fine);
  let first = vec2i(select(group.xy, vec2u(group.x % 16u, group.y * 2u - 64u + group.x / 16u), fine)) * 16;
  let p = first + vec2i(local.xy);
  let step_id = before.count;
  let clear = step_id == 0u && inputs.draw.x > 0.5;
  let scroll = vec2i(round(inputs.steps[step_id].shift.xy)) * select(1, 2, fine);
  for (var i = lane; i < 784u; i += 256u) {
    let source = first + scroll + vec2i(vec2u(i % 28u, i / 28u)) - 6;
    tile[i] = read_cell(source, side, base, clear).x;
  }
  workgroupBarrier();

  let m = i32(local.y + 6u) * 28 + i32(local.x + 6u);
  let k = select(0u, 7u, fine);
  var pull = 0.0;
  for (var a = 0; a <= 6; a++) {
    let start = u32(a * (a + 1) / 2);
    var sum = tile[m];
    if (a > 0) { sum = cross_at(m, a); }
    pull += inputs.steps[step_id].weights[k + start / 4u][start % 4u] * sum;
    for (var b = 1; b <= a; b++) {
      let j = start + u32(b);
      if (a == b) { sum = diagonal(m, a); } else { sum = eight(m, a, b); }
      pull += inputs.steps[step_id].weights[k + j / 4u][j % 4u] * sum;
    }
  }

  let prev = read_cell(p + scroll, side, base, clear);
  let v = clamp((prev.y + pull / 60.0) * select(0.983116, 0.969918, fine), -2.6, 2.6);
  var rise = prev.x + v / 60.0;
  var foam = max(0.0, prev.z * 0.968876 - 0.0009);
  let place = (vec2f(p) + 0.5 - f32(side) * 0.5) * cell;
  for (var i = 0u; i < 2u; i++) {
    let body = inputs.steps[step_id].pushes[i];
    let delta = place - body.centre.xy;
    let r = body.force.x;
    let d2 = dot(delta, delta);
    if (r <= 0.0 || d2 > r * r * 36.0) { continue; }
    let d = sqrt(d2);
    let ahead = dot(delta, body.centre.zw) / max(0.001, d);
    let rim = (d / r - 0.78) * select(1.5, 2.4, fine);
    let head = exp(-rim * rim) * ahead * abs(ahead);
    let hole = d2 / (r * r);
    let crown = (hole - 1.0) * exp(-hole);
    rise += body.force.y * head + body.force.z * 0.016 * crown;
    // Entrain a little of the white in the direction of travel.
    let swept = vec2i(round(body.centre.zw * body.force.w * exp(-0.45 * hole) / cell));
    let air = read_cell(p + scroll - swept, side, base, clear).z;
    foam = max(foam, air * 0.94) + 5.5 * body.force.y * exp(-0.6 * hole);
    foam += body.force.z * (1.0 - smoothstep(0.18, 0.60, d));
  }
  let rim = min(p, vec2i(side - 1) - p);
  let keep = 0.8 + 0.2 * saturate(f32(min(rim.x, rim.y)) / 14.0);
  // Keep the visual disturbance below two centimetres. Save the
  // previous height at this very cell for pictures between steps.
  after.cells[base + p.y * side + p.x] = vec4f(clamp(rise, -0.019, 0.019), v, min(foam, 1.5), prev.x) * keep;
  if (base == 0 && all(p == vec2i(0))) { after.count = step_id + 1u; }
}
