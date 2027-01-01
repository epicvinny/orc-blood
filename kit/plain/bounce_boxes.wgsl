// Places in metres relative to this eye, including the boxes.
struct Block {
  centre: vec4f, // cover
  half_size: vec4f, // dampness of the top
  tint: vec4f,
}
struct LocalLight {
  amount: vec4f, // bounce, corners, mirrors, index of damp box plus one or zero
  work: vec4f, // directions, steps, probe spacing, boxes
  boxes: array<Block, 48>,
}
