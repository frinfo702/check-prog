# Seat card / glass study

One-card design sample for the F1 seat board. A thin glass plate holds a
slab of liquid metal. The card shows only the queue rank; the corner labels
are intentionally omitted. An uncalled seat shows no metal. One call (question
or check) fills the plate with a single slab in that call's color. Both calls
tear the slab along the corner-to-corner diagonal into two triangles, matching
the seat cell's question / check split.

The glass shading and the studio cubemap come from
[vgpu's glass-fractal example](https://vgpu.sh/examples/glass-fractal) (MIT).
The card surface is a screen-space rounded-box glass shader. The metal is a
raymarched slab driven by two springs: presence grows it from the center, and
split opens the diagonal tear from the middle out to the corners.

```sh
npm install
npm run dev
```

Use the buttons to toggle question and check. The sample starts with the
question state active so the blue half is visible immediately.
