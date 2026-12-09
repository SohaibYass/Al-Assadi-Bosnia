# Homepage Estate Gallery Implementation Plan

> **For agentic workers:** Implement the approved small change inline, using the executing-plans workflow proportionately. User approval already covers implementation and desktop/mobile verification.

**Goal:** Add five corrected renders below Life by the river.
**Architecture:** Static semantic image links in index.html, isolated estate-gallery.css, and a small estate-gallery.ts dialog enhancement. Reuse site tokens and native browser dialog semantics.
**Tech Stack:** Vite, TypeScript, CSS, Pillow for lossless geometry-preserving image resizing and WebP encoding.
**Spec:** ../specs/2026-12-09-homepage-estate-gallery-design.md

## Global Constraints
Local changes only, no deployment or commit.
Preserve existing edits in the shared checkout.
Keep generated PNG originals intact.
No new dependencies.
Keep existing plot and model data unchanged.

## Review Focus
- 320 px viewport and mobile landscape must fit captions and dialog controls.
- All five image links, next/previous wrap, Escape and focus return must work.
- Reduced motion must suppress the hover movement.
- Image load failure must provide a direct image link.
- Existing homepage interactions and standalone gallery must remain intact.

## Task 1: Deliver the gallery
- [x] Convert the five approved source files to native-size, 1040 px and 640 px WebP copies in public/media/estate.
- [x] Insert the gallery immediately after #river, and add the isolated stylesheet and module.
- [x] Add native full-screen dialog with previous/next, arrow keys, Escape, focus return and modified-click fallback.
- [x] Run TypeScript, production build and diff whitespace checks.
- [x] Verify desktop/mobile sizes, gallery placement, five decoded images, image aspect ratios, keyboard navigation, scroll restoration and existing Gallery page.
- [x] Visually review desktop and mobile screenshots, and record results here.

No permanent unit tests for this reversible visual addition. Browser assertions cover the user-facing behavior. No commits or worktree moves, because the user requested changes directly in the current local website.

## Verification results

Completed 2026-12-09. TypeScript, Vite production build and git diff --check pass. Chrome checks passed at widths 1920, 1440, 1024, 768, 761, 760, 390 and 320 px. Viewer controls also fit 390x844, 844x390 and 320x812.

All five images open correctly. Previous/next wrapping, arrow keys, Escape, Tab wrapping, focus return and scroll restoration pass. Existing standalone Gallery and house-finish dialog checks pass. No browser console exceptions or failed HTTP requests in the verification run.

Desktop and mobile screenshots visually reviewed. Images retain their full native proportions.

Implementation detail: explicitly wrap Tab within visible viewer controls; the native dialog otherwise lets the final Tab move into browser chrome. Verified failing before the change and passing afterward. No new dependencies, commits or deployment.

## Delivery authorization

After implementation and verification, the user explicitly requested committing and pushing the gallery update. Earlier unrelated local changes remain outside this commit.
