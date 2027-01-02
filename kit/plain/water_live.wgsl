// Without a local simulation, the river and the sea keep their own shape.
struct Live { rise: f32, lean: vec2f, flow: vec2f, foam: f32, old: f32, air: f32, share: f32 }
fn live_at(world: vec2f) -> Live { return Live(0.0, vec2f(0.0), vec2f(0.0), 0.0, 0.0, 0.0, 0.0); }
