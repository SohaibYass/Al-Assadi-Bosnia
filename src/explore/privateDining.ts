import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { V2 } from './estate';
import { section1DiningLayout } from './section1DiningLayout';

const padRadius = 2.15;
const seatInner = 1.36, seatOuter = 1.84;
const halfArc = Math.PI / 6;
const turn = Math.PI * 2;
const capacity = section1DiningLayout.length;

function arcHeadings(x: number, z: number, tableX: number, tableZ: number) {
  // An opening between benches faces the dining table.
  const opening = Math.atan2(tableX - x, tableZ - z);
  return [opening + turn / 6, opening + turn / 2, opening + 5 * turn / 6];
}

function atRadius(x: number, z: number, a: number, radius: number): V2 {
  return [x + Math.sin(a) * radius, z + Math.cos(a) * radius];
}

export const privateDiningFootprints: V2[][] = section1DiningLayout.flatMap(({ x, z, tableX, tableZ, tableYaw }) => {
  const result: V2[][] = [];
  const c = Math.cos(tableYaw), s = Math.sin(tableYaw);
  result.push([[-1,-.84],[1,-.84],[1,.84],[-1,.84]].map(([u,v]) =>
    [tableX + c*u + s*v, tableZ - s*u + c*v] as V2));
  result.push(Array.from({ length: 10 }, (_, i) => atRadius(x, z, turn*i/10, .45)));
  for (const a of arcHeadings(x, z, tableX, tableZ)) {
    const angles = Array.from({ length: 5 }, (_, i) => a - halfArc + i * halfArc / 2);
    result.push([...angles.map(t => atRadius(x, z, t, seatOuter)),
      ...angles.reverse().map(t => atRadius(x, z, t, seatInner))]);
  }
  return result;
});

function curvedSlat(inner: number, outer: number, bottom: number, top: number, strip: number) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  type Corner = [number, number, number];
  function face(...corners: Corner[]) {
    const start = positions.length / 3;
    for (const [a, r, y] of corners) {
      positions.push(r*Math.sin(a), y, r*Math.cos(a));
      uvs.push(a*1.2 + strip, strip + (r - inner + y - bottom)/2);
    }
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  for (let i=0; i<6; i++) {
    const a = -halfArc + i*halfArc/3, b = a + halfArc/3;
    face([a,inner,top],[a,outer,top],[b,outer,top],[b,inner,top]);
    face([a,inner,bottom],[b,inner,bottom],[b,outer,bottom],[a,outer,bottom]);
    face([a,outer,bottom],[b,outer,bottom],[b,outer,top],[a,outer,top]);
    face([b,inner,bottom],[a,inner,bottom],[a,inner,top],[b,inner,top]);
  }
  face([-halfArc,inner,bottom],[-halfArc,outer,bottom],[-halfArc,outer,top],[-halfArc,inner,top]);
  face([halfArc,outer,bottom],[halfArc,inner,bottom],[halfArc,inner,top],[halfArc,outer,top]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

function join(parts: THREE.BufferGeometry[]) {
  const result = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return result;
}

function benchGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i=0; i<4; i++) {
    const r = seatInner + i*.116;
    parts.push(curvedSlat(r, r+.105, .411, .455, i*.18));
  }
  parts.push(curvedSlat(1.775,1.81,.59,.69,.32), curvedSlat(1.8,seatOuter,.74,.85,.58));
  for (const angle of [-.38,.38]) {
    const support = (w: number,h: number,d: number,r: number,y: number) =>
      new THREE.BoxGeometry(w,h,d).translate(0,y,r).rotateY(angle);
    parts.push(support(.075,.41,.075,1.4,.205),support(.075,.84,.075,1.784,.42),
      support(.09,.07,.46,1.585,.386));
  }
  return join(parts);
}

function spun(profile: number[][]) {
  return new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)),24);
}

function pavingTexture() {
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = 512, r = n/2;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#847f73'; ctx.fillRect(0,0,n,n);
  const stone = ['#b2ada0','#a6a296','#b7b2a7','#b2ab9e','#bcb7aa','#ada899'];
  let seed = 375;
  const rand = () => ((seed = (1664525*seed+1013904223)>>>0) / 4294967296);
  // Stagger the joints between courses. One texture serves every patio.
  const courses = [0,.205,.44,.715,1.01];
  for (let ring=0; ring<4; ring++) {
    const count = [1,8,13,19][ring];
    for (let i=0; i<count; i++) {
      const a = turn*(i + ring*.33)/count, b = a+turn/count;
      ctx.beginPath(); ctx.arc(r,r,courses[ring+1]*r,a,b);
      if(ring) ctx.arc(r,r,courses[ring]*r,b,a,true);
      ctx.closePath(); ctx.fillStyle=stone[Math.floor(rand()*stone.length)]; ctx.fill();
      ctx.strokeStyle='#898578'; ctx.lineWidth=1.5; ctx.stroke();
    }
  }
  for(let i=0;i<18000;i++) {
    ctx.fillStyle=rand()<.5?'rgba(75,69,55,.10)':'rgba(250,248,224,.13)';
    ctx.fillRect(rand()*n,rand()*n,1+rand()*2,1.25);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4;
  return texture;
}

export function privateDining(groundY: (x: number,z: number)=>number|null,
  picnicGeometry: THREE.BufferGeometry, oak: THREE.MeshStandardMaterial) {
  const group = new THREE.Group();
  group.name = 'Section 1 private family gardens';
  function batch(name: string, geo: THREE.BufferGeometry, material: THREE.Material, size: number) {
    const mesh = new THREE.InstancedMesh(geo,material,size);
    mesh.name=name; mesh.count=0; mesh.userData.plotIds=[];
    mesh.receiveShadow=true; mesh.castShadow=true; group.add(mesh);
    return mesh;
  }
  const stone = new THREE.MeshStandardMaterial({map:pavingTexture(),roughness:.97});
  const pad = batch('Private circular patios',new THREE.CylinderGeometry(padRadius,padRadius,.18,48).translate(0,-.09,0),stone,capacity);
  pad.castShadow=false;
  const benches = batch('Inward-facing curved oak benches',benchGeometry(),oak,capacity*3);
  const tables = batch('Private family lunch tables',picnicGeometry,oak,capacity);
  const metal = new THREE.MeshStandardMaterial({color:0x514c46,roughness:.64,metalness:.48,side:THREE.DoubleSide});
  const bowlGeo=join([
    spun([[.23,.012],[.24,.03],[.22,.052],[.14,.075],[.13,.205]]),
    spun([[.085,.17],[.24,.205],[.363,.294],[.435,.414],[.45,.455],[.444,.468],[.429,.46],[.409,.42],[.34,.31],[.215,.235],[0,.219]]),
  ]);
  const bowls=batch('Private steel fire bowls',bowlGeo,metal,capacity);
  const logs = batch('Firewood inside bowls',join([-.65,.7].map((angle,i)=>
    new THREE.CylinderGeometry(.055,.067,.5,7).rotateZ(Math.PI/2).rotateY(angle).translate(0,.29+i*.072,0))),
    new THREE.MeshStandardMaterial({color:0x59402d,roughness:1}),capacity);
  const pose = new THREE.Object3D();
  function place(mesh: THREE.InstancedMesh,id: string,x: number,y: number,z: number,yaw: number) {
    pose.position.set(x,y,z);pose.rotation.y=yaw;pose.updateMatrix();
    mesh.setMatrixAt(mesh.count++,pose.matrix);
    mesh.userData.plotIds.push(id);
  }
  for (const {plot,x,z,tableX,tableZ,tableYaw} of section1DiningLayout) {
    const y=groundY(x,z), tableY=groundY(tableX,tableZ);
    if(y===null || tableY===null) continue;
    const surface = y+.04;
    place(pad,plot,x,surface,z,0);
    place(bowls,plot,x,surface,z,0);
    place(logs,plot,x,surface,z,tableYaw);
    place(tables,plot,tableX,tableY,tableZ,tableYaw);
    for(const angle of arcHeadings(x,z,tableX,tableZ)) place(benches,plot,x,surface,z,angle);
  }
  return group;
}
