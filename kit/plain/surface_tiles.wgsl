    // part: texture grain =>
    // Use the same slowly bending coordinates as the base. One pair per visible
    // material is enough here. Fade a small share before skipping it at a seam.
    let scale = finishes[0].fine.x;
    let amount = (1.0 - smoothstep(0.003, 0.026, footprint * rate * scale))
               * (1.0 - smoothstep(1.6, 3.2, distance_)) * smoothstep(0.10, 0.36, shares[i]);
    if (FINISH_DETAIL > 0u && scale >= 1.0 && amount > 0.0) {
      let shifted = here * (rate * scale) + bend;
      let coord = (offset + 0.0625 + fract(shifted) * 0.875) * 0.5;
      let pigment = textureSampleGrad(color_picture, pictures, coord, dx * step_ * scale, dy * step_ * scale).rgb;
      let slopes = textureSampleGrad(surface_picture, pictures, coord, dx * step_ * scale, dy * step_ * scale);
      base[i] = mix(base[i], pigment, 0.48 * amount);
      detail[i] = mix(detail[i], slopes, vec4f(0.36, 0.36, 0.42, 0.28) * amount);
    }
    // end: texture grain
