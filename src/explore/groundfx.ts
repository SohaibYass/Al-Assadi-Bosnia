import * as THREE from 'three';

// Shared pieces of the ground shaders (ground tiles in water.ts, valley photo in extras.ts).

// the 36 sharp tiles are a Cycles render (AgX) of the valley photo: a measured per-channel grade (linear light, fitted over
// the render box's edge strip by tools/valley_grade.py) makes the raw photo meet the render
export const VALLEY_GRADE = { gain: [1.1429, 1.1253, 1.149], offset: [-0.00843, -0.01159, -0.01053] };
export const VALLEY_GRADE_GLSL = `max(c * vec3(${VALLEY_GRADE.gain.join(', ')}) + vec3(${VALLEY_GRADE.offset.join(', ')}), 0.0)`;

/** The near valley photo as the ground tiles see it: the tiles' outer strip fades into it, so the sharp render box has no
 * hard edge on the valley (2026-12-06 round 2: a bright seam and a pale wedge along the box edge). uv = (U.x*x + U.y*z + U.z,
 * V.x*x + V.y*z + V.z), fitted to the ring's own vertices when it loads (the photo is a straight top-down map). */
export const valleyU = { uVal: { value: null as THREE.Texture | null }, uValOn: { value: 0 },
  uValU: { value: new THREE.Vector3() }, uValV: { value: new THREE.Vector3() } };

export const NOISE_GLSL = `
float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), u.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), u.x), u.y); }
// distance to the nearest of one random point per cell (cell units): tree crowns
float crowns(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 o = vec2(float(a), float(b));
    vec2 r = o + vec2(wh(i + o), wh(i + o + 7.31)) * 0.8 + 0.1 - f; d = min(d, dot(r, r)); }
  return sqrt(d); }
`;

/** Forest canopy detail on the photographed ground (the photo is ~1 m a pixel: close to the camera the forest was a dark
 * blurry smear). Dark green pixels get crowns of 6 m and 2.5 m with lit tops and shaded gaps, faded out where a crown is
 * smaller than a few pixels (no shimmer). Needs vWp, NOISE_GLSL. */
export const CANOPY_GLSL = `
  {
    vec3 c = diffuseColor.rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float forest = (1.0 - smoothstep(0.03, 0.058, lum)) * clamp((c.g / (c.r + 0.004) - 1.05) * 3.0, 0.0, 1.0);
    if (forest > 0.0) {
      // on steep slopes the top-down photo is stretched: crowns follow the slope (the dominant axis of the face)
      vec3 fn = abs(normalize(cross(dFdx(vWp), dFdy(vWp))));
      vec2 p = fn.y > 0.62 ? vWp.xz : (fn.x > fn.z ? vWp.zy : vWp.xy);
      float mpp = max(length(fwidth(p)), 1e-4);
      float a1 = 1.0 - smoothstep(0.7, 2.0, mpp), a2 = 1.0 - smoothstep(0.3, 0.8, mpp);
      float c1 = crowns(p / 6.0), c2 = crowns(p / 2.5 + 3.7);
      float k = mix(1.0, 0.55 + 0.75 * (1.0 - smoothstep(0.15, 0.75, c1)), a1);
      k *= mix(1.0, 0.8 + 0.35 * (1.0 - smoothstep(0.2, 0.7, c2)), a2);
      vec3 lit = c * k;
      lit = mix(lit, lit * vec3(1.08, 1.06, 0.86), (wn(p * 0.09) - 0.5) * 0.8 * a1 + 0.0);   // some crowns warmer
      diffuseColor.rgb = mix(c, lit, forest);
    }
  }`;

/** Pale, washed-out fields outside the estate (dry grass in the photo, lifted further by the render's light) read from low
 * views as a translucent pale wedge over the hills (round 2). They are brought down to the meadows' level and greened a
 * little. Same on the tiles and the valley, so no seam. Needs nothing. */
export const MEADOW_GLSL = `
  {
    vec3 c = diffuseColor.rgb;
    float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float sat = (mx - mn) / max(mx, 1e-4);
    // row 29 (Kaiser ~21:10 "Why did the facility that is near the estate got abolished?"): light grey roofs and the
    // gravel yard passed the old test and were pulled down to meadow green (white specks where b > g). Only greenish,
    // not bright, not beige pixels are meadow: neutral greys (sat < ~0.06), bright surfaces, r > g dirt are left alone;
    // the blue/green test is soft so nothing flickers along it
    float w = smoothstep(0.085, 0.14, lum) * (1.0 - smoothstep(0.45, 0.62, sat)) * smoothstep(-0.01, 0.01, c.g - c.b)
      * smoothstep(0.06, 0.12, sat) * (1.0 - smoothstep(0.28, 0.38, lum)) * smoothstep(-0.015, 0.015, c.g - c.r * 0.92);
    if (w > 0.0) diffuseColor.rgb = mix(c, c * vec3(0.6, 0.84, 0.5) * (0.1 / max(lum, 0.1)) * 1.12, w * 0.9);
  }`;

/** The facility east of the estate (sheds, gravel yard, its track; measured on overview_2k): three x 215..370, z 125..245,
 * 18 m feather. Row 29 (Kaiser 2026-12-06) kept it out of the photo grades, exactly as rendered. Row 30 (Kaiser ~23:45
 * "Hide in 3D too"): it is gone from the ground pictures themselves (tile_r2/r3_c4/c5, overview, overview_2k: cloned meadow
 * along the road into the forest, the road kept; tools/row30_hide_facility.md; originals in archive/ground_before_row30_
 * 2026-12-06), so the zone is graded like the ground round it again: FACILITY_HIDDEN. */
export const FACILITY_HIDDEN = true;
export const FACILITY_GLSL = FACILITY_HIDDEN ? `
float facility(vec2 p) { return 0.0; }` : `
float facility(vec2 p) { vec2 d = max(vec2(215.0, 125.0) - p, p - vec2(370.0, 245.0)); return 1.0 - smoothstep(0.0, 18.0, length(max(d, 0.0))); }`;

/** Row 30's hidden ground (the facility cloned out of the tiles): three x 212..366, z 86..262, 12 m feather. The stills
 * (backdrop.ts) still show the sheds until the final stills are painted out, so they never paint this zone: the tiles
 * win here (the peer, preview 2026-12-07). */
export const HIDDEN_ZONE_GLSL = `
float hiddenZone(vec2 p) { vec2 d = max(vec2(212.0, 86.0) - p, p - vec2(366.0, 262.0)); return 1.0 - smoothstep(0.0, 12.0, length(max(d, 0.0))); }`;
