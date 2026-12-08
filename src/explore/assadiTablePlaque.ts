import * as THREE from 'three';

/** A flush brass maker's plate on plot 35's tabletop. The same artwork is used on the homepage. */
export async function makeAssadiTablePlaque(media: string) {
  const logo = new Image();
  logo.src = media + 'brand/assadi.svg';
  try {
    await logo.decode();
  } catch (error) {
    console.warn('Plot 35 table logo', error);
    return null;
  }

  const canvas = document.createElement('canvas');
  const w = canvas.width = 768, h = canvas.height = 300;
  const ctx = canvas.getContext('2d')!;
  const brass = ctx.createLinearGradient(0, 0, w * .68, h);
  brass.addColorStop(0, '#d4bb82');
  brass.addColorStop(.38, '#ebd7ad');
  brass.addColorStop(.72, '#e1c798');
  brass.addColorStop(1, '#cbb17c');
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 13);
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let y = 2; y < h; y += 3) {
    ctx.fillStyle = y % 4 ? 'rgba(255,249,217,.075)' : 'rgba(103,78,40,.08)';
    ctx.fillRect(0, y, w, 1);
  }
  ctx.strokeStyle = '#9b8355';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(7, 7, w - 14, h - 14, 8);
  ctx.stroke();
  const logoWidth = w * .86;
  const logoHeight = logoWidth * logo.naturalHeight / logo.naturalWidth;
  ctx.drawImage(logo, (w - logoWidth) / 2, (h - logoHeight) / 2, logoWidth, logoHeight);
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const surface = new THREE.MeshStandardMaterial({
    map, metalness: .32, roughness: .48, alphaTest: .5,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // Both loungers have their backs toward local -Z. That is the reader's side.
  const width = .45;
  const face = new THREE.PlaneGeometry(width, width * h / w).rotateX(-Math.PI / 2).rotateY(Math.PI);
  const plaque = new THREE.Mesh(face, surface);
  plaque.name = 'ASSADI brass table inlay';
  plaque.receiveShadow = true;
  return plaque;
}
