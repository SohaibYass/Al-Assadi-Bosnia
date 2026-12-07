import * as THREE from 'three';

// Bridge joins (Kaiser 2026-12-06: "make it like as one continuous flow. Like it's just an extension of the road").
// The bridge's two end pieces (materials "S01 Road" / "Road surface", the road onto the deck) stand 28-60 cm over the
// ground road just past their outer edges (tools/bridge_edge.js, mean 51 and 37 cm), a lip where the bridge should run
// on as the same road. The .blend is not changed: here, on load, each end piece eases down along its length, from as
// modelled where it meets the deck to 3 cm over the ground road at its outer edge (the site's curve, no kink). Every
// vertex moves by its own height over the ground, so the lip's side face closes to nothing and the deck stays as it is.
const END = /^(S01 Road|Road surface)/i;
const DECK = /Asphalt blend|Bridge deck road asphalt/i;
const CORE = /Bridge deck road asphalt/i;   // the deck proper: the settle measures from it, so the blend strips along the T arms settle too
const ENDS_OUT = 0.4, ENDS_BAND = 2.0, CORNER = 1.2, RAMP = 8.0;   // m: how far a T end reaches over the road's rim; which vertices count as its end; corner fade

export function joinBridge(bridge: THREE.Object3D, heightAt: (x: number, z: number) => number | null): { moved: number; maxDrop_cm: number; stretched?: number; tees?: { len: number; depth: number; tee: boolean }[] } {
  bridge.updateMatrixWorld(true);
  const deck: THREE.Vector3[] = []; const core: THREE.Vector3[] = []; const coreMeshes: THREE.Mesh[] = []; const ends: THREE.Mesh[] = []; const blends: THREE.Mesh[] = [];
  bridge.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    const n = (m.material as THREE.Material).name || '';
    if (END.test(n)) ends.push(m);
    else if (DECK.test(n)) {
      const p = m.geometry.getAttribute('position');
      const core1 = CORE.test(n);   // the deck proper in full (every vertex), the rest sampled
      for (let i = 0; i < p.count; i += core1 ? 1 : 7) { const q = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (core1 || i % 7 === 0) deck.push(q); if (core1) core.push(q); }
      if (!CORE.test(n)) blends.push(m); else coreMeshes.push(m);
    }
  });
  if (!deck.length || !ends.length) return { moved: 0, maxDrop_cm: 0 };
  // the deck's long axis: its two farthest-apart vertices
  let A = deck[0], B = deck[0], best = 0;
  for (let r = 0; r < 2; r++) { for (const q of deck) { const d = (q.x - A.x) ** 2 + (q.z - A.z) ** 2; if (d > best) { best = d; B = q; } } [A, B] = [B, A]; best = 0; }
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const ax = new THREE.Vector3(B.x - A.x, 0, B.z - A.z).normalize();
  const along = (x: number, z: number) => (x - mid.x) * ax.x + (z - mid.z) * ax.z;
  const deckEnd = { [-1]: 0, [1]: 0 } as Record<number, number>;
  for (const q of deck) { const a = along(q.x, q.z); const s = a < 0 ? -1 : 1; deckEnd[s] = Math.max(deckEnd[s], s * a); }
  const v = new THREE.Vector3(); const inv = new THREE.Matrix4();
  let moved = 0, maxDrop = 0, stretched = 0; const tees: { len: number; depth: number; tee: boolean }[] = [];
  for (const m of ends) {
    const p = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    inv.copy(m.matrixWorld).invert();
    // this piece's outer reach on each side
    const far = { [-1]: 0, [1]: 0 } as Record<number, number>;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const a = along(v.x, v.z); const s = a < 0 ? -1 : 1; far[s] = Math.max(far[s], s * a); }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const a = along(v.x, v.z); const s = a < 0 ? -1 : 1;
      // 2026-12-07 (bridge_join): the T ends' ARMS run sideways from the deck, so easing by the distance along the deck
      // left their long edges 50-60 cm over the ground road (the lip at the north T). Now each vertex settles by its
      // plan distance from the deck: as modelled at the deck, on the ground (+3 cm) from RAMP m out; pieces that came
      // in below the ground render stay there (lifting them brought dark buried faces up at end B)
      let dd = Infinity; for (const q of (core.length ? core : deck)) { const e = (q.x - v.x) ** 2 + (q.z - v.z) ** 2; if (e < dd) dd = e; }
      let t = (Math.sqrt(dd) - 0.3) / RAMP; if (t <= 0) continue; t = Math.min(1, t);
      const w = t * t * (3 - 2 * t);
      const g = heightAt(v.x, v.z); if (g == null) continue;
      const over = v.y - (g + 0.03); if (over < 0.005) continue;   // lower only: lifting buried pieces showed their dark faces (end B)
      const drop = w * over; v.y -= drop; maxDrop = Math.max(maxDrop, drop);
      v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); moved++;
    }
    // T ends (2026-12-07): where an end piece is the crossing of a road (much wider along that road than deep), the
    // ground road beyond it starts with a dark rounded rim (~0.2 m) that the piece stops exactly at: a thin dark arc at
    // both ends. Each end of the T reaches ENDS_OUT further along its road over that rim (the same asphalt, drawn by
    // world place, kept at its height over the ground), so the road runs on without a line.
    for (const s of [-1, 1]) {
      const idx: number[] = []; let cx = 0, cz = 0;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if ((along(v.x, v.z) < 0 ? -1 : 1) === s) { idx.push(i); cx += v.x; cz += v.z; } }
      if (idx.length < 8) continue; cx /= idx.length; cz /= idx.length;
      let xx = 0, xz = 0, zz = 0;   // the piece's main direction in plan (2x2 covariance)
      for (const i of idx) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const dx = v.x - cx, dz = v.z - cz; xx += dx * dx; xz += dx * dz; zz += dz * dz; }
      const ang = 0.5 * Math.atan2(2 * xz, xx - zz); const ux = Math.cos(ang), uz = Math.sin(ang);
      let lo = Infinity, hi = -Infinity, wlo = Infinity, whi = -Infinity;
      for (const i of idx) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const u = (v.x - cx) * ux + (v.z - cz) * uz, w = -(v.x - cx) * uz + (v.z - cz) * ux;
        lo = Math.min(lo, u); hi = Math.max(hi, u); wlo = Math.min(wlo, w); whi = Math.max(whi, w); }
      const len = hi - lo, depth = whi - wlo; const T = len > 2.2 * depth && len > 8;
      tees.push({ len: +len.toFixed(1), depth: +depth.toFixed(1), tee: T });
      if (!T) continue;
      for (const i of idx) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const u = (v.x - cx) * ux + (v.z - cz) * uz;
        const k = u > hi - ENDS_BAND ? 1 : u < lo + ENDS_BAND ? -1 : 0; if (!k) continue;
        // the corners stay (the T is a little deeper than the road beyond: moved corners stood out as notches over the
        // verge and the fence foot); the push fades in over CORNER m from the T's two long edges
        const w = -(v.x - cx) * uz + (v.z - cz) * ux; const e = Math.min(w - wlo, whi - w) / CORNER;
        const f = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e); if (f <= 0) continue;
        const g0 = heightAt(v.x, v.z); const nx = v.x + k * f * ENDS_OUT * ux, nz = v.z + k * f * ENDS_OUT * uz; const g1 = heightAt(nx, nz);
        v.x = nx; v.z = nz; if (g0 != null && g1 != null) v.y += g1 - g0;
        v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); stretched++;
      }
    }
    p.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox();
  }
  // the asphalt blend strips beside the deck (2026-12-07): the same lower-only settle, so they don't stand over the T arms
  // only where a strip lies over a T end piece (within 1.5 m of one, in plan) and stands < 0.7 m over the ground: the
  // strips over the deck and the river stay as modelled (settling those took the deck's own asphalt texture away)
  const cell = new Set<string>(); const key = (x: number, z: number) => `${Math.floor(x / 1.5)},${Math.floor(z / 1.5)}`;
  for (const m of ends) { const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); cell.add(key(v.x, v.z)); } }
  const nearEnd = (x: number, z: number) => { const cx = Math.floor(x / 1.5), cz = Math.floor(z / 1.5);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (cell.has(`${cx + a},${cz + b}`)) return true; return false; };
  const ray = new THREE.Raycaster(); const down0 = new THREE.Vector3(); const DOWN = new THREE.Vector3(0, -1, 0);
  for (const m of blends) {
    const p = m.geometry.getAttribute('position') as THREE.BufferAttribute; inv.copy(m.matrixWorld).invert(); let any = false;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      if (!nearEnd(v.x, v.z)) continue;
      // lying on the deck (the deck's own surface right under it): stays
      ray.set(down0.set(v.x, v.y + 0.5, v.z), DOWN); ray.far = 1.0; if (ray.intersectObjects(coreMeshes, false).length) continue;
      let dd = Infinity; for (const q of core) { const e = (q.x - v.x) ** 2 + (q.z - v.z) ** 2; if (e < dd) dd = e; }
      let t = (Math.sqrt(dd) - 0.3) / RAMP; if (t <= 0) continue; t = Math.min(1, t);
      const w = t * t * (3 - 2 * t);
      const g = heightAt(v.x, v.z); if (g == null) continue;
      const over = v.y - (g + 0.04); if (over < 0.005 || over > 0.7) continue;
      const drop = w * over; v.y -= drop; maxDrop = Math.max(maxDrop, drop);
      v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); moved++; any = true;
    }
    if (any) { p.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox(); }
  }
  return { moved, maxDrop_cm: Math.round(maxDrop * 100), stretched, tees };
}
