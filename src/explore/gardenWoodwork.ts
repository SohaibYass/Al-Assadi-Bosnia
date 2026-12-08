import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Board = (from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, thickness: number, width: number) => void;

export function oakGeometry(addBoards: (board: Board) => void, rounded: boolean) {
  const pieces: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  function board(from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, thickness: number, width: number) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const along = end.clone().sub(start).normalize();
    const across = along.clone().cross(up).normalize();
    const frame = new THREE.Matrix4().makeBasis(along, across.clone().cross(along), across);
    const length = start.distanceTo(end);
    const part = rounded ? new RoundedBoxGeometry(length, thickness, width, 1, 0.004) : new THREE.BoxGeometry(length, thickness, width);
    const pos = part.getAttribute('position'), uv = part.getAttribute('uv');
    // Cut a different strip from the oak photograph for each individual board.
    const strip = (pieces.length * 0.173) % 0.84, offset = (pieces.length * 0.291) % 1;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, offset + pos.getX(i) / 2.4, strip + (pos.getZ(i) + pos.getY(i)) / 2.4);
    }
    part.applyMatrix4(frame.setPosition(start.lerp(end, 0.5)));
    pieces.push(part);
  }
  addBoards(board);
  const geo = mergeGeometries(pieces)!;
  pieces.forEach(part => part.dispose());
  return geo;
}

// The terrain uses baked lighting. Project the tabletop, seats and legs onto a
// small transparent patch in the same daylight direction as the rest of the site.
export function groundShadow(geo: THREE.BufferGeometry, sun: THREE.Vector3, yaw: number) {
  const side = 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const localSun = sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const pos = geo.getAttribute('position');
  const indices = geo.index;
  for (let t = 0; t < (indices?.count ?? pos.count); t += 3) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const i = indices ? indices.getX(t + k) : t + k;
      const travel = pos.getY(i) / -localSun.y;
      const x = (0.5 + (pos.getX(i) + localSun.x * travel) / side) * canvas.width;
      const z = (0.5 + (pos.getZ(i) + localSun.z * travel) / side) * canvas.height;
      if (k === 0) ctx.moveTo(x, z); else ctx.lineTo(x, z);
    }
    ctx.fill();
  }
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), opacity: 0.29,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2), mat);
  patch.position.y = 0.014;
  return patch;
}
