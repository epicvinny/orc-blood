    // part: texture grain =>
    // UV here means a position inside one padded tile. Never cross into a neighbour.
    // Keep the broad shapes of the layer, and vary the grain only where it fits the pixel.
    let scale = finishes[0].fine.x;
    let amount = (1.0 - smoothstep(0.003, 0.026, footprint * rate * scale))
               * (1.0 - smoothstep(5.0, 12.0, distance_));
    if (FINISH_DETAIL > 0u && scale >= 1.0 && amount > 0.0) {
      let small = here * (rate * scale);
      let e = examples(small);
      var pigment = vec3f(0.0);
      var slopes = vec4f(0.0);
      let count = select(1u, 3u, FINISH_DETAIL == 2u);
      for (var k = 0u; k < count; k++) {
        let shifted = small + select(vec2f(0.0), e.offsets[k], count == 3u);
        let weight = select(1.0, e.weights[k], count == 3u);
        let coord = (offset + 0.0625 + fract(shifted) * 0.875) * 0.5;
        pigment += weight * textureSampleGrad(color_picture, pictures, coord, dx * step_ * scale, dy * step_ * scale).rgb;
        slopes += weight * textureSampleGrad(surface_picture, pictures, coord, dx * step_ * scale, dy * step_ * scale);
      }
      base[i] = mix(base[i], pigment, 0.48 * amount);
      detail[i] = mix(detail[i], slopes, vec4f(0.36, 0.36, 0.42, 0.28) * amount);
    }
    // end: texture grain
