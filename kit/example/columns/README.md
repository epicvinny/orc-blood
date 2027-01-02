# The colonnade

A field of 1,500 copies of 40 fluted columns. Each solid has 30,720
triangles before the cut. The files are made here with the same packer
as `orc model --clusters`.

From the engine folder, with the usual tools in place, run

```sh
node kit/example/build-columns.mjs build/columns
cd build/columns
node ../../cli/orc.mjs see --scene near --level cinema --out near.png
node ../../cli/orc.mjs see --scene far --level cinema --out far.png
node ../../cli/orc.mjs speed --passes --scene far --level cinema --size 5120x1440
```

The far camera takes in all 50 columns across and all 30 rows. Use
`walk` for a trip down the aisle. In `screen` the wall goes away at
one second. The columns behind it should show at once.

Running the builder again keeps the models it already made. Use a
fresh folder after changing the packer.
