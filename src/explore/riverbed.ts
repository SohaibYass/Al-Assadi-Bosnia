import * as THREE from 'three';
import { addWalkCut } from './walkcut';

// Distance to the nearest mapped bank, in metres. The texture's first grey
// step separates the waterline from dry ground.
export const BANK_RANGE = 8;
export const riverU = {
  uRiverOn: { value: 0 }, uRiverDepth: { value: null as THREE.Texture | null },
  uRiverBox: { value: new THREE.Vector4() }, uRiverLevel: { value: 0 },
  uBedOn: { value: 1 },
};
export const riverProfile = `
uniform float uRiverOn, uBedOn, uRiverLevel;
uniform vec4 uRiverBox;
uniform sampler2D uRiverDepth;
float bankDistance(float value) { return max(0.0, (value * 255.0 - 20.0) / 235.0) * ${BANK_RANGE.toFixed(1)}; }
float bedDrop(float d) { return 0.39 * (sqrt(d*d + 0.0225) - 0.15); }
float reachWeight(vec2 p) { return smoothstep(0.0, 8.0, min(p.x-uRiverBox.x, uRiverBox.z-p.x)); }
`;
type Point = number[];
function clipAt(ring: Point[], x: number, keepRight: boolean) {
  const clipped: Point[] = [];
  let previous = ring[ring.length - 1];
  for (const point of ring) {
    const inside = (p: Point) => keepRight ? p[0] >= x : p[0] <= x;
    if (inside(previous) !== inside(point)) {
      const t = (x - previous[0]) / (point[0] - previous[0]);
      clipped.push([x, previous[1] + t * (point[1] - previous[1])]);
    }
    if (inside(point)) clipped.push(point);
    previous = point;
  }
  return clipped;
}

export function riverDetails(rings: Point[][], level: number, bridge?: number[]) {
  riverU.uRiverLevel.value = level;
  const box = riverU.uRiverBox.value;
  const group = new THREE.Group();
  group.name = 'Shared riverbed and stones';
  const shapes: THREE.Shape[] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const clipped = clipAt(clipAt(ring, box.x, true), box.z, false);
    if (clipped.length >= 3) shapes.push(new THREE.Shape(clipped.map(([x,z]) => new THREE.Vector2(x,-z))));
  }
  const geo = new THREE.ShapeGeometry(shapes);
  geo.rotateX(-Math.PI / 2);
  const surface = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  surface.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, riverU);
    shader.vertexShader = 'varying vec3 vWp;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 vWp;\n' + riverProfile + shader.fragmentShader.replace('#include <color_fragment>', `
      vec2 uv = (vWp.xz - uRiverBox.xy) / (uRiverBox.zw - uRiverBox.xy);
      float d = bankDistance(texture2D(uRiverDepth, uv).r);
      float facing = max(0.0, normalize(cameraPosition - vWp).y);
      float reflection = pow(1.0-facing, 3.0);
      float ripple = sin(vWp.x*2.35 + vWp.z*6.4 + sin(vWp.x*0.8-vWp.z)) * (1.0-smoothstep(0.1,0.65,length(fwidth(vWp.xz))));
      diffuseColor.rgb = mix(vec3(0.064,0.171,0.219), vec3(0.30,0.39,0.46),reflection) * (1.0 + 0.035*ripple);
      diffuseColor.a = (0.09+0.20*reflection+0.17*smoothstep(0.1,3.8,d))*smoothstep(0.03,0.42,d)*reachWeight(vWp.xz);
    `);
  };
  addWalkCut(surface);
  const water = new THREE.Mesh(geo, surface);
  water.position.y = level; water.name = 'River waterline'; group.add(water);

  const stone = new THREE.IcosahedronGeometry(1,1);
  const pos = stone.getAttribute('position');
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const irregular = 1 + 0.10*Math.sin(x*5 + z*3)*Math.cos(y*4-x);
    pos.setXYZ(i,x*irregular,y*irregular,z*irregular);
  }
  // Keep the icosphere's smooth normals across its duplicated triangle vertices.
  // Small bars alternate between banks. Sample the same bank-distance field
  // as the bed so the stones sit on its slope through the bends.
  const canvas = riverU.uRiverDepth.value!.image as HTMLCanvasElement;
  const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
  const distance = (x:number,z:number) => {
    const col = Math.floor((x-box.x)/(box.z-box.x)*canvas.width);
    const row = Math.floor((z-box.y)/(box.w-box.y)*canvas.height);
    return Math.max(0,(pixels[4*(row*canvas.width+col)]-20)/235)*BANK_RANGE;
  };
  const stones: THREE.Matrix4[] = [];
  let seed = 193;
  const random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  const transform = new THREE.Object3D();
  const bars = [-190,-153,-108,-74,-46,24,44,63,86,118,153,187,209,239,264];
  for (const [index, station] of bars.entries()) {
    for (let j=0;j<5;j++) {
      const x = station + j*0.83 + random()*0.32;
      const crossings: number[] = [];
      for (const ring of rings) for(let i=0;i<ring.length;i++) {
        const a=ring[i], b=ring[(i+1)%ring.length];
        if ((a[0]>x)!==(b[0]>x)) crossings.push(a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]));
      }
      if (crossings.length!==2) continue;
      crossings.sort((a,b)=>a-b);
      const inset=0.46+random()*1.08;
      const z=index%2 ? crossings[1]-inset : crossings[0]+inset;
      if (bridge && x>bridge[0]-3 && x<bridge[2]+3 && z>bridge[1]-3 && z<bridge[3]+3) continue;
      const d=distance(x,z);
      if (!(d>0.23)) continue;
      const radius=Math.min(d*0.83,0.29+random()*0.37);
      const h=radius*(0.47+random()*0.31);
      const bed=level-0.39*(Math.hypot(d,0.15)-0.15);
      transform.position.set(x,bed+h*0.44,z);
      transform.rotation.set(0,random()*Math.PI,0);
      transform.scale.set(radius,h,radius*(0.65+random()*0.28));
      transform.updateMatrix(); stones.push(transform.matrix.clone());
    }
  }
  const rocks=new THREE.InstancedMesh(stone,new THREE.MeshLambertMaterial(),stones.length);
  const palette=['#686357','#54574f','#63655f','#756e5e','#565c58'];
  stones.forEach((m,i)=>{rocks.setMatrixAt(i,m); rocks.setColorAt(i,new THREE.Color(palette[i%palette.length]));});
  rocks.name='Shallow river stones'; rocks.computeBoundingSphere(); group.add(rocks);
  return group;
}
