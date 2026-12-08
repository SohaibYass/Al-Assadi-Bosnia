export type HomeView = 'c' | 'top';

export const VIEWS: Record<HomeView, { label: string; wide: string; tall: string; mask: string; tallMask: string; land?: string; tallLand?: string; alt: string }> = {
  c: { label: 'Drone view', wide: 'media/site/hero_c_wide.webp', tall: 'media/site/hero_c_tall.webp',
    mask: 'media/site/hero_sec{n}.png', tallMask: 'media/site/hero_tall_sec{n}.png', land: 'media/site/hero_land.png', tallLand: 'media/site/hero_tall_land.png',
    alt: 'Valora from above: single-storey homes on green plots on both banks of the river, the forested valley around them' },
  top: { label: 'Top view', wide: 'media/site/top_wide.webp?v=playyard', tall: 'media/site/top_tall.webp?v=playyard',
    mask: 'media/site/top_sec{n}.png', tallMask: 'media/site/top_tall_sec{n}.png',
    alt: 'Overhead view of the three Valora sections, the river and the animal-themed playground near the bridge' },
};
