// Two eleven-bit surface amounts and ten bits of entrained air.
// Truncate on decay so even a last isolated bubble disappears.
fn froth(word: u32) -> vec3f {
  return vec3f(vec3u(word&2047u,(word>>11u)&2047u,word>>22u)) * (1.5/vec3f(2047.0,2047.0,1023.0));
}
