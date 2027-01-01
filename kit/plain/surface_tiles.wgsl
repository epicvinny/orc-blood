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
      // Keep the broad height that decides which material breaks through.
      // Fine hollows darken the grain. Add their slopes to the larger ones.
      base[i] = mix(base[i], pigment, 0.27 * amount) * (1.0 + (slopes.b - 0.5) * (0.88 * amount));
      let lean = clamp(detail[i].rg + (slopes.rg - 0.5) * (0.52 * amount), vec2f(0.0), vec2f(1.0));
      detail[i] = vec4f(lean, detail[i].b, mix(detail[i].a, slopes.a, 0.28 * amount));
    }
    // end: texture grain
