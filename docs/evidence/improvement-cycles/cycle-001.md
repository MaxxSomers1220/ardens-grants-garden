# Cycle 001 · Globe and Neuroscience lighting study

Based on main at 8930a10. Serve this branch as a static site and open
`/?lighting=B`. Use the header menu to compare Original, A, B and C with
the same camera. Other URLs without the lighting parameter retain the
original lighting. Only the homepage globe and the Neuroscience bed opt in.

## Art review

I recommend B for visual review. The teal backdrop separates the pink Mind
Plants and the striped elephant toothpaste plant from the sky. Morning (A)
has gentler shadows and the brightest canopy, but loses some rear-row contrast.
Golden Hour (C) makes the terrace steps especially clear, though its warm
light brings the pink flowers closer to the colour of the ground.

The first mobile draft put the menu over the grant chooser and the distant
haze washed out the rainbow. The second moved the menu into the wrapping
header, restored the portrait sky, delayed fog onset and reduced the
strength of the upper-left glow. The final shadow mesh uses two triangles
per footprint on the globe and sixteen in the close-up, down from eight and
forty-eight respectively. All contact and directional shadows share one
instanced draw per active layout. The globe redraws on demand. The bed
uses its existing sway clock for slow drift and freezes it for reduced motion.

Shadows are soft projections using the local tangent and plant dimensions.
The close-up also approximates curvature. These are not exact silhouettes.
Contact darkening, the existing crop ink edges and terrain shading approximate
occlusion. There is no screen-space ambient occlusion pass.

## Checks

- Pass. The Nov 21 index and assignments contain 769 distinct matching IDs
  across 22 beds. No changes under data, to index.html or to dependencies.
- Pass. Chromium WebGL reported 769 plants in 22 plots on the globe, and
  42 plants in three terraces for Neuroscience. B used 26 and 8 draw calls
  respectively.
- Pass. With reduced motion enabled, selecting C, Original, A and B kept
  yaw, pitch and zoom unchanged. Both layer switches toggled off and back.
  Opening the first grant showed the NIH BRAIN Initiative notice, Mind Plant
  guide and six links. Escape and List returned 42 entries. This was a
  sampled functional test, not a full link audit.
- Pass. The 390 by 844 captures show the comparison selector clear of
  camera controls, the grant chooser and all three date labels.
- The downloadable single-file build includes the existing feed and was
  tested via local HTTP. Direct file navigation is blocked in the managed
  Chromium test environment. External font requests reported certificate
  errors in both baseline and prototype, so captures use fallback fonts.

## Frame rate

Headless Chromium using software WebGL (SwiftShader), DPR 1. Each sample
counts animation frame callbacks over at least 3.5 seconds after warmup.
The globe test forces redraws via resize events at a fixed angle. The
bed test uses ambient sway. The phone profiles change viewport and CPU
throttling only. These are short synthetic measurements, not physical
phone or GPU benchmarks. Baseline was captured before editing. Only B
was benchmarked against it. All four views were captured at both sizes.

| Viewport | CPU | Scene | Baseline fps | B fps |
|---|---|---|---:|---:|
| 390 × 844 | 1× | globe | 4.55 | 4.27 |
| 390 × 844 | 1× | bed | 15.85 | 13.80 |
| 1440 × 900 | 1× | globe | 3.41 | 3.06 |
| 1440 × 900 | 1× | bed | 10.41 | 10.28 |
| 390 × 844 | 4× | globe | 3.27 | 3.19 |
| 390 × 844 | 4× | bed | 11.94 | 11.55 |

**60 fps target missed.** Retest on hardware before considering a rollout. No grants were culled to raise frame rates.
