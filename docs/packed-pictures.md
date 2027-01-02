# Pictures in blocks

Run `orc pack art/wall.glb --out built-wall` with clang 16 or newer. Use a new folder each time. Keep the original for editing. Move the new model and the contents of its `surfaces/` to `assets/wall.glb` and `assets/surfaces/`. Keep the credits for the source pictures. Identical packed sizes with the same name can share a file. To raise the resolution of the second image without changing the mesh, add `--replace 1=art/grain.png`. A material marked MASK sets the alpha cut. For a cutout sheet of your own use `--cut 0.5`.

To keep only one family under a size limit, for example, use `orc pack art/hut.glb --out hut --family bc --max 512`. The limit drops the larger levels after filtering, so the first retained roughness level still includes normal variance. Choose 256, 512, 1024, 2048 or 4096.

For one map, `orc pack rock.png --use normal --out built-rock` writes a PNG preview and both families of blocks. A tool can embed this PNG in the right slot of a GLB. A mask uses only red and is for tools that sample one channel. The kit's metallic-roughness map needs `data` instead.

- Colour and emission are filtered in linear light, taking alpha into account. Coverage is the closest representable share at the chosen cut, before block compression. A single texel cannot keep a partial silhouette.
- Use tangent-space normals facing outwards. The encoder normalizes the average direction for each size. On a model with a normal and a roughness picture of the same dimensions, the lost length raises roughness in green in the smaller sizes. With unlike sizes it gives a warning and keeps the roughness as supplied.
- `--family bc` writes BC7 for colour and data, BC5 for normals and BC4 for masks. `--family etc` writes ETC2 RGBA8, EAC RG11 and EAC R11 respectively. Both are included by default, to let the host pick one. These are simple encoders, using BC7 mode 6 and ETC2 individual and differential modes with either split. Check the result on sharp changes of alpha and on unrelated channels packed into one picture.
- A full 4096 square has thirteen sizes. RGBA8 needs 89,478,484 bytes, BC7 or BC5 needs 22,369,648, BC4 needs 11,184,824. Blocks often take **more download bytes** than a JPEG. A smaller first file and not asking for distant detail are what save time on the way in.

## Sheets of cutouts

When thin strokes and solid shapes share a picture, a single alpha adjustment can keep the total covered area while losing the thin strokes. With `orc pack shapes.png --cut 0.5 --cut-grid 4 --out small`, each of the sixteen tiles keeps its own share to the nearest group of equal alphas. Once a pixel spans several tiles the whole picture counts again. Block compression can change the share a little.

Use 2, 4, 8 or 16 tiles across and the same number down. Both sides must be powers of two at least that large. In a model this applies only to colour pictures with a positive cut. Leave space round each shape for the filter.

## Format, version 1

The preview is an ordinary RGBA8 PNG, at most 128 pixels along the longer side. Its first chunk after IHDR is `orCT`, a private ancillary chunk of 24 bytes. The first four bytes are version 1, families (bit 0 BC, bit 1 ETC), use (0 colour, 1 normal, 2 data, 3 mask), reserved zero. Next come width and height at the largest packed size as little-endian unsigned 16-bit numbers. The last 16 bytes are the file key, printed in lower-case hex in byte order. This is an opaque name, never a path.

Each level halves both sides, rounding down with a minimum of one, until both reach one. Inputs over 4096 (up to 8192) start at the first level that fits. For a file key K, family F (`bc` or `etc`) and decimal level I starting at zero, the file is `surfaces/K.F.I.bin` below assets. Each file holds that level only, except the first one no more than 256 pixels across on its longer side. That one holds the rest too, largest to smallest. No header, padding between levels or row alignment. Rows of four-by-four blocks run left to right from the top. Incomplete blocks repeat the edge pixel. One block is 16 bytes, or 8 for masks. Colour blocks are sampled as sRGB. Other channels are linear. Normals store x and y in red and green, mapped from signed units to 0..1. Recover positive z after filtering.

The optional `--gzip` compresses a level file only if that makes it smaller. The key still names the original blocks. A file of the expected length is always raw. A shorter file must be gzip (1f 8b) and decompress to exactly those block bytes. This saves download and storage space. It adds work as a level arrives and leaves its size on the card unchanged. The byte totals for packed levels in the command result are for the original blocks.

Use power-of-two dimensions for streaming. A card that needs whole blocks at level zero can use only sizes with both sides divisible by four as the top of a new texture. On disk, all sizes have whole physical blocks even at 1 by 1.

## Shared tiles

One packed ground material can lend its two maps to the other materials in a game. Mark it with `atlas: true` in the first Grain layer. Supply a 4096-square colour picture and a matching linear one with slopes to the right and up, height and roughness. Their normalised coordinates match. Halving the data picture saves 16,777,216 bytes per family. A smaller data picture has fewer levels.

Number nine cells in row order from 1. Each has a 1216-square interior with 64 texels wrapped around every edge, a pitch of 1344, and a 32-texel margin around the full array. The top left interior starts at (96, 96). The ground’s four weights use the first four cells. Models choose a cell with `tile` and a width with `metres`. Put scans with mid-grey average colour in cells used for detail. Their colour modulates the baked albedo. Their slopes perturb the material normal. The width is in metres along the scaled model axes. For a 0.6 m sample the full map supplies 2026 texels per metre and the half-size map 1013. The filter selects a smaller level as the footprint grows.

The host shares each change of size and sampler between the ground and all its readers. The initial white bindings leave the original bake alone. The layout, shader code and extra hints are absent in games without a shared atlas.
