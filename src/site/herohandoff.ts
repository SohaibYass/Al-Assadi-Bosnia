// Home hero -> 3D hand-off (row 23): what the hero showed, kept for explore.html for a minute (no three.js here: the
// home page must stay light). Read by src/explore/herocam.ts.
export interface HeroHandoff { s: number; src: string; tall: boolean; t: number }
export const HERO_KEY = 'valora.hero';
export function handOff(s: number, src: string, tall: boolean) {
  try { sessionStorage.setItem(HERO_KEY, JSON.stringify({ s, src, tall, t: Date.now() } satisfies HeroHandoff)); } catch { /* private mode */ }
}
