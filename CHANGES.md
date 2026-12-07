# Changes since the deployed version

> Status: these changes are in the code here but NOT yet on the live website (live = the first commit, version 7bfdd614).

The deployed version is the first commit. This commit adds the changes below. The visible look of every view is the
same; the section views are now fixed and much lighter to draw.

## The section views are fixed
- A click on a section opens it from that section's photo-still camera, and the view then stays put: no drag, pan,
  turn, mouse-wheel zoom, trackpad pinch or touch pinch moves it. The browser's own page zoom is blocked over the map too.
- Everything else works as before: hover and tap on plots, the plot card, the plot strip on phones, Find a plot,
  Walk this plot, View from the terrace, the Tour and the Estate / Section buttons.
- Walking and the terrace view keep their own look-around.
- The hints no longer mention dragging or zooming, and the map no longer shows a grab cursor.

## Plot close-ups stay inside the section view
- In a section, opening a plot turns and zooms the camera toward it from where the section view stands, instead of
  flying to a separate spot. Every pixel of the close-up is ground the section view already shows, so slopes past the
  estate edge are never seen from an angle no photo covers (they used to smear into streaks at edge plots).
- Opening a plot that lies in another section (Find a plot, a shared link) goes through that section's still first.

## Only the clicked section is drawn
- In a section view only that section's houses, trees, hedges, flowers, fences, tree shadows and amenity models
  (pool, restaurant, playground, courtyard) are drawn in 3D.
- The other sections' ground shows the section's own photo still at that spot, which is what the still shows there
  (their fences, hedges and trees). At the still's camera the two match pixel for pixel.
- Ground that is wholly covered by the still skips the 3D ground shading entirely.
- Walking, the terrace view, the tour and the estate overview still draw the whole estate.

## Lighter drawing everywhere
- Shadow map 2048 x 2048 on computers too (was 4096). At the section views the difference is not visible (mean
  0.03 of 255 per pixel).
- Meshes with no instances left are skipped (each still cost a draw call).
- Already in the deployed version and kept: nothing is redrawn while the view is still (0 frames per second when
  idle) and the drawing resolution is capped at 1.5 pixels per CSS pixel.

## Plot numbers button
- The "#" button is now labelled "Plot numbers" (icon only on phones, like Find and Tour) and toggles the number tags
  in the section views.
- It is hidden on the estate overview, where the photo has no numbers and the button did nothing.

## Hardware-acceleration hint
- When the browser draws 3D in software (hardware acceleration off, or no usable graphics chip), a quiet note
  appears at the bottom left: "For the smoothest 3D, turn on hardware acceleration in your browser settings."
- A second line says where the setting is: Chrome and Brave "Settings → System → Use graphics acceleration when
  available", Edge "Settings → System and performance → Use graphics acceleration when available", Firefox
  "Settings → General → Performance". Safari and phones get the first line only.
- It is detected two ways: the graphics renderer's name (SwiftShader, llvmpipe, softpipe, software, Basic Render
  Driver), or the browser refusing a context that has a major performance caveat. It never shows on a real
  graphics chip.
- The × closes it for good on that browser (remembered in localStorage). It stays out of the way of the plot card,
  Find a plot, walking, the tour and the clean view; on phones it sits above the plot strip.
- Code: src/explore/gpuhint.ts, the #gpuhint block in src/explore/explore.css, called from src/explore/main.ts.

## Performance (slow-computer test)
| View | Frame time (ms) | Triangles | Draw calls | Idle frames/s |
|---|---|---|---|---|
| Computer 1600 x 830, Section 1 | 3920 → 1043 (3.8x faster) | 4.58 M → 0.90 M | 736 → 305 | 0 → 0 |
| Computer 1600 x 830, Section 2 | 3442 → 2711 (1.3x faster) | 4.21 M → 2.39 M | 452 → 360 | 0 → 0 |
| Computer 1600 x 830, Section 3 | 4495 → 1027 (4.4x faster) | 4.67 M → 1.04 M | 744 → 294 | 0 → 0 |
| Phone 412 x 915, Section 1 | 2978 → 679 (4.4x faster) | 4.13 M → 0.74 M | 665 → 297 | 0 → 0 |
| Phone 412 x 915, Section 2 | 2906 → 2041 (1.4x faster) | 4.17 M → 2.35 M | 440 → 350 | 0 → 0 |
| Phone 412 x 915, Section 3 | 1296 → 837 (1.5x faster) | 1.77 M → 0.86 M | 286 → 286 | 0 → 0 |

Test: Chrome with software 3D (SwiftShader) and the CPU slowed 4x, each section view after it settles, the
deployed version against this one. Frame time is one full redraw of the view (lower is better). Idle frames: 0
means nothing is redrawn while the view is still, in both versions.

- Sections 1 and 3 draw about 4x faster. Section 2 gains less because its own houses and the restaurant model fill
  most of the frame; that is the part that must stay 3D.
- On a normal computer or phone with hardware graphics all views were already smooth; this test is the worst case.

## Checked on this build
- Every section view, computer and phone: mouse wheel in/out, trackpad pinch, left/right/middle drag, keys; on
  the phone one-finger drag, pinch in/out, two-finger twist and pan. The camera moved 0 in every case, page zoom
  stayed 1, no card opened.
- The hint shows with software 3D (computer and phone), does not show on a real graphics chip (Apple Metal), and
  after × it stays gone on reload.
- No script errors.

