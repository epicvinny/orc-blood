// Foam shared by open water and running water.
struct Foam { cover: f32, colour: vec3f, lean: vec2f, rough: f32, air: f32 }
fn foam_at(p: vec2f, flow: vec2f, fresh: f32, old: f32, far: f32, dx: vec2f, dy: vec2f) -> Foam {
  return Foam(saturate(fresh), vec3f(1.0), vec2f(0.0), 0.4, 0.0);
}
fn milky(scatter: vec3f, air: f32) -> vec3f { return scatter; }
