"""Build the Section 1 play garden GLB from the estate parcel and its shared fence layout.

Run from the web checkout with Python, numpy, scipy, shapely, trimesh, Pillow
and DracoPy. Dimensions are metres in the courtyard's local coordinate frame.
"""
from pathlib import Path
import math, json, struct, random, io
from collections import defaultdict
import DracoPy
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from shapely.geometry import Polygon, Point, LineString, box as rect
from shapely.ops import triangulate, unary_union
import trimesh
from scipy.spatial import ConvexHull, QhullError
R=random.Random(381)
estate=json.loads(Path('public/data/estate.json').read_text())
parcel=next(p for p in estate['plots'] if p['id']=='s1-12_13')
O=np.array([-26.136,131.439]); u=np.array([59.413,52.27]);u/=np.linalg.norm(u); v=np.array([u[1],-u[0]]);axes=np.array([u,v])
foot=Polygon((np.array(parcel['outline'])-O)@axes.T)
ground=-8.664
def world(p):
 t=np.array(p,dtype=float); q=t[...,:2]@axes+O
 return np.stack((q[...,0],ground+t[...,2],q[...,1]),axis=-1)
C=defaultdict(list); shadows=[]
def css(col):
 a=np.array(list(bytes.fromhex(col.lstrip('#'))))/255
 return np.uint8(np.round(255*np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)))
def part(verts,faces,col,mat='wood',uv=None,shade=True,smooth=False):
 vv=np.asarray(verts,float);ff=np.asarray(faces,int)
 tri=vv[ff]; normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]); keep=np.linalg.norm(normals,axis=1)>1.e-7
 ff=ff[keep]; normals=normals[keep]; tri=vv[ff]
 if not len(ff):return
 normals/=np.linalg.norm(normals,axis=1)[:,None]
 n=np.repeat(normals[:,None,:],3,axis=1)
 if smooth:
  nv=np.zeros_like(vv)
  for i in range(3):np.add.at(nv,ff[:,i],normals)
  nv/=np.maximum(1e-8,np.linalg.norm(nv,axis=1)[:,None]);n=nv[ff]
 if uv is None:
  h=np.argmax(abs(normals),axis=1); tex=np.empty((len(ff),3,2))
  for side,ab in [(0,[1,2]),(1,[0,2]),(2,[0,1])]:
   mask=h==side; tex[mask]=tri[mask][:,:,ab]*[.63,1.37]
 else:tex=np.array(uv)[ff]
 C[mat].append((tri,n,tex,np.tile(css(col),(len(tri),3,1))))
 if shade and vv[:,2].max()>.16:
  points=vv[:,:2]+vv[:,2,None]*np.array([.56,-.39])
  if len(points)>3:
   try:shadows.append((points[ConvexHull(points).vertices],float(vv[:,2].max())))
   except QhullError:pass
def mesh(m,col,mat='wood',**k):part(m.vertices,m.faces,col,mat,**k)
def block(x,y,z,l,w,h,col,mat='wood',angle=0):
 m=trimesh.creation.box(extents=[l,w,h])
 if angle:m.apply_transform(trimesh.transformations.rotation_matrix(angle,[0,0,1]))
 m.apply_translation([x,y,z]);mesh(m,col,mat)
def rod(a,b,r,col,mat='wood',sides=9):
 m=trimesh.creation.cylinder(radius=r,segment=[a,b],sections=sides)
 mesh(m,col,mat)
def beam(a,b,w,h,col,mat='wood'):
 a=np.array(a); b=np.array(b);d=b-a;d=d/np.linalg.norm(d)
 other=np.array([0.,0.,1.]) if abs(d[2])<.9 else np.array([0.,1.,0.])
 side=np.cross(other,d);side/=np.linalg.norm(side);top=np.cross(d,side)
 m=trimesh.creation.box([np.linalg.norm(b-a),w,h])
 m.vertices=m.vertices@np.array([d,side,top])+(a+b)*.5;mesh(m,col,mat)
def ell(x,y,z,rx,ry,rz,col,mat='paint',sub=1):
 m=trimesh.creation.icosphere(subdivisions=sub);m.apply_scale([rx,ry,rz]);m.apply_translation([x,y,z]);mesh(m,col,mat,smooth=True)
def panel(profile,y,depth,col,mat='wood'):
 poly=Polygon(profile)
 if not poly.is_valid:raise ValueError(('invalid panel',profile))
 tri=[t for t in triangulate(poly) if poly.covers(t.representative_point()) and poly.covers(t)]
 vtx=[];faces=[]
 def face(a,b,c):
  idx=len(vtx);vtx.extend([a,b,c]);faces.append([idx,idx+1,idx+2])
 for t in tri:
  (a,b,c)=list(t.exterior.coords)[:3]
  for k,yy in enumerate([y-depth/2,y+depth/2]):
   pts=[(x,yy,z) for x,z in [a,b,c]]
   if k:pts.reverse()
   face(*pts)
 for a,b in zip(profile,profile[1:]+profile[:1]):
  qa=[(a[0],y-depth/2,a[1]),(a[0],y+depth/2,a[1]),(b[0],y+depth/2,b[1]),(b[0],y-depth/2,b[1])]
  face(qa[0],qa[1],qa[2]);face(qa[0],qa[2],qa[3])
 part(vtx,faces,col,mat)
oak=['b8793e','c48e53','cf9859','b17b42','d39b5d','ba854a']
def timber():return R.choice(oak)
# The long edges of these tables face the play garden. All dimensions include the seats.
dining = json.loads(Path('src/explore/playGardenDining.json').read_text())
def picnic(x, y):
    half_length = dining['tableLength'] / 2
    half_width = dining['tableWidth'] / 2
    for k in range(5):
        block(x+(k-2)*.154, y, .757, .145, 2*half_length, .055, timber())
    for side in (-1, 1):
        for offset in (.069, .215):
            block(x+side*(half_width-offset), y, .451, .136, 2*half_length, .052, 'b18a57')
        for dy in (-.72, .72):
            beam((x+side*(half_width-.11), y+dy, .035), (x+side*.21, y+dy, .727), .10, .108, '886442')
            rod((x+side*.55,y+dy-.065,.396),(x+side*.55,y+dy+.065,.396),.025,'53544c','metal',8)
    for dy in (-.72, .72):
        block(x, y+dy, .392, 2*half_width-.14, .108, .078, '956e48')
        block(x, y+dy, .688, .77, .12, .077, '926b45')
    block(x,y,.345,.098,1.58,.12,'906a47')
def bench(x,y,l=2.2):
 for k in range(3):block(x,y+(k-1)*.146,.46,l,.135,.075,timber())
 for dx in [-l*.34,l*.34]:
  block(x+dx,y,.21,.10,.41,.42,'505652','metal')
  beam((x+dx,y-.19,.28),(x+dx,y-.32,.91),.067,.07,'575956','metal')
 for h in [.66,.86]:block(x,y-.27,h,l,.08,.14,'b99161')
def pavilion(x,y,l,w,h):
 for dx in np.linspace(-l/2+.24,l/2-.24,3):
  for s in [-1,1]:
   yy=y+s*(w/2-.22);block(x+dx,yy,h*.5,.21,.21,h,'966c43')
   block(x+dx,yy,.13,.28,.28,.25,'8c8a78','stone')
   for k in [-1,1]:
    if abs(dx+k*.7)<l/2:beam((x+dx,yy,h-.7),(x+dx+k*.7,yy,h-.05),.13,.14,'a67d4e')
 for side in [-1,1]:
  yy=y+side*(w*.5-.22);block(x,yy,h,l,.18,.24,'956d43')
  for dx in np.linspace(-l/2,l/2,9):
   beam((x+dx,y,h+1.07),(x+dx,y+side*(w/2+.3),h+.02),.12,.16,'b48a58')
  roof=trimesh.creation.box([l+.72,math.hypot(w/2+.4,1.08),.09])
  roof.apply_transform(trimesh.transformations.rotation_matrix(-side*math.atan2(1.08,w/2+.4),[1,0,0]))
  roof.apply_translation([x,y+side*(w/2+.4)/2,h+.61]);mesh(roof,'565c58','metal')
  for dx in np.arange(-l/2-.22,l/2+.3,.47):
   beam((x+dx,y,h+1.20),(x+dx,y+side*(w/2+.4),h+.13),.028,.045,'686c65','metal')
 for dx in [-l*.5,l*.5]:beam((x+dx,y-w*.5,h+.13),(x+dx,y+w*.5,h+.13),.16,.22,'ab8556')
pavilion(11.4,8.0,12.4,4.6,2.65)
for x,y in dining['shadedTables'][::2]:picnic(x,y)
pavilion(73,5.1,6.1,3.8,2.42);bench(73,4.2,3.6)
# Elevated timber fox. Two sculpted, slatted sides frame a walkable deck; the slide exits on its front.
foxY=8.7
for x in [26.8,29.3,31.7]:
 for yy in [foxY-1.08,foxY+1.08]:
  block(x,yy,1.05,.29,.29,2.1,'835b39')
  beam((x-.48,yy,.65),(x+.25,yy,2.07),.13,.14,'b28a57')
for x in np.arange(25.95,32.01,.22):block(x,foxY,2.12,.213,2.55,.105,timber())
body=[(25.6,1.78),(26.2,3.54),(27.4,4.07),(29.2,4.18),(30.75,3.76),(31.64,3.03),(31.52,1.75),(30.42,1.49),(29.66,1.78),(27.70,1.78),(27.34,.73),(26.85,.68),(26.84,1.76)]
for s in [-1,1]:
 y=foxY+s*1.25
 silhouette=Polygon(body)
 if s>0:
  silhouette=Polygon([(25.6,1.9),(25.60,2.73),(26.42,3.10),(27.14,3.05),(27.75,2.80),
                      (28.06,2.72),(28.06,2.11),(29.72,2.11),(29.72,2.80),(30.0,3.1),
                      (31.22,3.43),(31.64,3.03),(31.52,1.75),(30.42,1.49),(29.66,1.78),(26.4,1.78)])
 panel(list(silhouette.exterior.coords)[:-1],y,.09,'b78245')
 for k,x in enumerate(np.arange(25.65,31.62,.205)):
  piece=silhouette.intersection(rect(x,-2,x+.18,8))
  if piece.geom_type=='Polygon' and piece.area>.06:panel(list(piece.exterior.coords)[:-1],y+s*.055,.045,timber())
# Curved, solid timber tail, with a cream brush and a laminated flank.
def loft(sections, colours, mat='wood'):
 count=len(sections[0])
 for left,right in zip(sections,sections[1:]):
  for j in range(count):
   k=(j+1)%count
   part([left[j],right[j],right[k],left[k]],[[0,1,2],[0,2,3]],colours(j),mat)
 for ring in [sections[0],sections[-1]]:
  ctr=np.mean(ring,axis=0)
  for j in range(count):part([ctr,ring[j],ring[(j+1)%count]],[[0,1,2]],colours(j),mat)

tail_path=[(26.55,2.52,.62,.65),(25.75,2.23,.74,.80),(24.65,2.23,.83,.97),(23.73,2.66,.74,.86),(23.09,3.35,.55,.68),(22.70,4.04,.34,.45),(22.56,4.55,.05,.06)]
tail_rings=[]
for i,(x,h,ry,rh) in enumerate(tail_path):
 dx=tail_path[min(i+1,6)][0]-tail_path[max(i-1,0)][0]
 dh=tail_path[min(i+1,6)][1]-tail_path[max(i-1,0)][1]; L=math.hypot(dx,dh)
 tail_rings.append([(x-dh/L*rh*math.sin(a),foxY+ry*math.cos(a),h+dx/L*rh*math.sin(a)) for a in np.linspace(0,math.tau,10,endpoint=False)])
for i in range(len(tail_rings)-1):
 loft(tail_rings[i:i+2],lambda j: (['eac68c','f4dba4','efd5a1'] if i>=4 else ['ab622e','ca7c39','d18742','b96d30'])[j%(3 if i>=4 else 4)])

# A broad fox face turns toward the public path. Local x is muzzle-ward and y spans the cheeks.
def fox(x,y,h):
 a=.98
 return (31.08+math.cos(a)*x-math.sin(a)*y,foxY+.28+math.sin(a)*x+math.cos(a)*y,h)
levels=[(-.85,3.53,.81,.82),(-.28,3.74,1.30,1.12),(.42,3.83,1.32,1.17),(1.00,3.65,1.11,.90),(1.68,3.46,.69,.52),(2.28,3.44,.22,.21)]
angles=np.linspace(0,math.tau,12,endpoint=False)
rings=[[fox(x,ry*math.cos(a),z+rz*math.sin(a)) for a in angles] for x,z,ry,rz in levels]
for i in range(len(rings)-1):
 loft(rings[i:i+2], lambda j: (['f6dda4','f5daad','ebc48b'][j%3] if math.sin(angles[j]+.26)<-.13 else ['cc752d','e18c39','d98434','d17c2f'][j%4]))

def fox_plaque(outline,depth,col):
 front=[fox(*pt) for pt in outline];back=[fox(pt[0]-depth,pt[1],pt[2]) for pt in outline]
 for j in range(1,len(front)-1):part(front,[[0,j,j+1]],col)
 for j in range(len(front)):
  k=(j+1)%len(front);part([front[j],back[j],back[k],front[k]],[[0,1,2],[0,2,3]],col)
for s in [-1,1]:
 fox_plaque([(.40,s*.27,4.36),(.29,s*1.30,4.17),(.09,s*1.16,5.86)],.38,'d38641')
 fox_plaque([(.422,s*.51,4.54),(.315,s*1.12,4.44),(.122,s*1.10,5.55)],.015,'9d6444')
 fox_plaque([(.119,s*1.05,5.55),(.127,s*1.19,5.51),(.101,s*1.16,5.85)],.023,'684638')
 cheek=[(.26,s*1.31,3.76),(.72,s*1.23,3.96),(1.18,s*1.04,3.82),(2.22,s*.28,3.49),(1.53,s*.71,3.24),(.64,s*1.12,3.23)]
 for j in range(1,5):part([fox(*q) for q in cheek],[[0,j,j+1]],'f6dba3')
 eye=[(.47,s*1.32,4.04),(.70,s*1.27,4.11),(.89,s*1.20,4.08),(1.10,s*1.10,3.96)]
 for a,b in zip(eye,eye[1:]):rod(fox(*a),fox(*b),.057,'392f27','paint',8)
 ell(*fox(.73,s*1.29,4.085),.075,.071,.074,'362e27')
ell(*fox(2.31,0,3.46),.28,.25,.23,'3e332e')
# The slide-side leg is an inclined plank wall. The holds sit on its actual face.
def climbing_face_y(h):
 return foxY + 1.94 - h * .22
for i in range(7):
 x=30.03+i*.202
 beam((x,climbing_face_y(.05),.05),(x,climbing_face_y(2.42),2.42),.195,.145,
      ['bf813f','c18a48','c89554'][i%3])
for i in range(8):
 x=30.16+.63*(i%2)+.07*math.sin(i);h=.33+.24*i
 ell(x,climbing_face_y(h)+.07,h,.12,.105,.085,['95856c','918f73','98734f'][i%3],'stone',1)
# Board joints curve with the muzzle, staying on the skin of the actual loft.
for i in [1,2,3,4]:
 x,z,ry,rz=levels[i]
 for j in range(6):
  a,b=angles[j],angles[j+1]
  rod(fox(x,ry*1.004*math.cos(a),z+rz*1.004*math.sin(a)),
      fox(x,ry*1.004*math.cos(b),z+rz*1.004*math.sin(b)),.013,'ac723c',sides=5)
# Slide with a smooth run-out and raised, rolled edges.
slide=[]
for i in range(27):
 t=i/26; y=foxY+1.30+6.05*t;z=.22+1.95*(1-(3*t*t-2*t*t*t))
 slide.append((y,z))
vv=[];ff=[]
for y,z in slide:
 for lateral,rise in [(-.72,.24),(-.67,.08),(-.53,0),(.53,0),(.67,.08),(.72,.24)]:vv.append((28.88+lateral,y,z+rise))
for i in range(len(slide)-1):
 for j in range(5):
  k=i*6+j;ff.extend([[k,k+6,k+7],[k,k+7,k+1]])
part(vv,ff,'b4bfbb','steel',smooth=True)
for sign in [-1,1]:
 for (ya,za),(yb,zb) in zip(slide[:-1],slide[1:]):
  rod((28.88+sign*.72,ya,za+.24),(28.88+sign*.72,yb,zb+.24),.036,'c5cdca','steel',6)
 for i in [6,14]:
  y,z=slide[i];rod((28.88+sign*.50,y,.05),(28.88+sign*.50,y,z),.065,'85877d','metal')
# Opening in the side for the slide, with a proper guard rail and grab handles.
# The sculptural side cheeks terminate at an open launch bay below the head.
for x in [28.1,29.65]:
 rod((x,foxY+1.58,2.17),(x,foxY+1.58,2.96),.052,'6e7270','steel')
# Low rope bridge and ascending timber stair connect to the rear of the cabin.
for x in np.arange(21.3,26.01,.27):block(x,foxY,2.08,.246,1.54,.12,timber())
for yy in [foxY-.83,foxY+.83]:
 for x in [21.3,23.5,25.9]:
  rod((x,yy,0),(x,yy,3.10),.093,'96734d')
 for h in [2.47,3.04]:
  for xa,xb in ([(21.25,23.63),(25.47,26.25)] if yy>foxY else [(21.25,26.25)]):
   rod((xa,yy,h),(xb,yy,h),.042,'766247','rope')
 for x in np.arange(21.45,25.72,.33):
  if yy<foxY or x<23.63 or x>25.47:rod((x,yy,2.15),(x,yy,3.05),.023,'827456','rope',6)
for i in range(10):
 x=18.0+i*.35;h=.19+i*.20;block(x,foxY,h-.06,.38,1.57,.12,timber())
for side in [-.84,.84]:
 beam((17.86,foxY+side,.08),(21.48,foxY+side,2.0),.14,.2,'806949')
 beam((17.85,foxY+side,1.05),(21.4,foxY+side,3.10),.10,.11,'b59a72')
 for i in [0,3,6,9]:
  x=18.0+i*.35;rod((x,foxY+side,.16+i*.20),(x,foxY+side,1.07+i*.20),.059,'987650')
# Bunny burrow: a real open tunnel through an earth and turf barrel, with timber arch stones at both ends.
cx=44.6; y0,y1=6.9,12.95
N=21
for i in range(N):
 a,b=i*math.pi/N,(i+1)*math.pi/N
 def section(ang,rx,rz,y):return (cx+rx*math.cos(ang),y,.045+rz*math.sin(ang))
 for yA,yB,f0,f1 in [(y0,y0+.65,.78,.96),(y0+.65,y0+2.7,.96,1.15),(y0+2.7,y1-.7,1.15,1.0),(y1-.7,y1,1.0,.76)]:
  pts=[section(a,3.2*f0,2.65*f0,yA),section(b,3.2*f0,2.65*f0,yA),section(b,3.2*f1,2.65*f1,yB),section(a,3.2*f1,2.65*f1,yB)]
  part(pts,[[0,1,2],[0,2,3]],R.choice(['89945d','79905c','8a985e','87935a']),'turf')
 ply=[section(a,1.08,1.28,y0),section(b,1.08,1.28,y0),section(b,1.08,1.28,y1),section(a,1.08,1.28,y1)]
 part(ply,[[0,1,2],[0,2,3]],'624b36')
 for y,f,sg in [(y0,.78,-1),(y1,.76,1)]:
  cap=[section(a,3.2*f,2.65*f,y),section(b,3.2*f,2.65*f,y),section(b,1.08,1.28,y),section(a,1.08,1.28,y)]
  part(cap,[[0,1,2],[0,2,3]],'928059','stone')
  aa,bb=a+.008,b-.008
  pts=[section(aa,1.49,1.74,y+sg*.12),section(bb,1.49,1.74,y+sg*.12),section(bb,1.07,1.28,y+sg*.12),section(aa,1.07,1.28,y+sg*.12)]
  part(pts,[[0,1,2],[0,2,3]],timber())
for y in np.linspace(y0+.22,y1-.22,8):
 for j in range(12):
  a,b=j*math.pi/12,(j+1)*math.pi/12
  rod(section(a,1.062,1.268,y),section(b,1.062,1.268,y),.027,'70573e',sides=6)
for sign in [-1,1]:
 x=cx+sign*.48
 prof=[(x-.19,1.8),(x+sign*.38-.21,3.12),(x+sign*.57-.10,3.46),(x+sign*.57+.11,3.48),(x+sign*.40+.19,3.15),(x+.20,1.82)]
 panel(prof,y1-.12,.23,'c29760')
 ell(x+sign*.35,y1+.007,2.66,.102,.025,.47,'ab7656')
# A second net climbs straight onto the deck from the garden side.
netx=24.55
for s in [-1,1]:
 rod((netx+s*.91,13.55,.10),(netx+s*.91,foxY+.84,2.13),.082,'ad7741')
 rod((netx+s*.91,foxY+.84,2.10),(netx+s*.91,foxY+.84,3.06),.068,'b47f45')
for x in np.linspace(netx-.81,netx+.81,6):
 rod((x,13.49,.18),(x,foxY+.86,2.11),.033,'77664b','rope',7)
for t in np.linspace(.08,.98,9):
 yy=13.49+(foxY+.86-13.49)*t;hh=.18+1.93*t
 rod((netx-.87,yy,hh),(netx+.87,yy,hh),.035,'806e4e','rope',7)
 for x in [netx-.49,netx+.16,netx+.81]:ell(x,yy,hh,.053,.052,.054,'685a42','rope',0)

# A-frame rope climb and balance logs, at opposite ends of a clear landing area.
for x in [54.5,58.4]:
 for y in [6.8,10.15]:rod((x,y,.04),(x,8.48,2.9),.145,'ad8551')
rod((54.2,8.48,2.88),(58.7,8.48,2.88),.14,'b18c59')
for x in np.linspace(54.65,58.25,8):rod((x,10.08,.17),(x,8.5,2.78),.029,'77744f','rope',6)
for t in np.linspace(.08,.98,7):rod((54.57,10.08-1.58*t,.17+2.6*t),(58.33,10.08-1.58*t,.17+2.6*t),.030,'78734f','rope',6)
for i in range(10):
 x=45.4+i*1.03;y=15.3+math.sin(i*.72)*.66;h=.21+.13*(1+math.sin(i*1.76))
 rod((x,y,.012),(x,y,h),.28+.055*math.cos(i*1.16),'846844',sides=13)
 rod((x,y,h),(x,y,h+.018),.28+.055*math.cos(i*1.16),'c9a977',sides=13)
# Paired timber rabbit riders, with cut ears, eye inlays, handles and foot pegs.
for x,y in [(10.5,13.8),(14.6,14.4)]:
 pts=[(x+.16*math.cos(t),y+.16*math.sin(t),.11+.49*t/(math.pi*6)) for t in np.linspace(0,math.pi*6,39)]
 for a,b in zip(pts,pts[1:]):rod(a,b,.041,'49504c','metal',7)
 rod((x,y,.015),(x,y,.075),.235,'65675b','metal',12)
 profile=[(-.83,.72),(-.81,.94),(-.67,1.11),(-.45,1.19),(-.24,1.17),(.07,1.04),(.24,1.05),(.26,1.24),(.08,1.63),(.10,1.74),(.20,1.76),(.47,1.39),(.49,1.71),(.57,1.81),(.66,1.76),(.66,1.36),(.86,1.24),(.99,1.07),(.93,.99),(.64,.97),(.54,.87),(.35,.76),(.66,.62),(.66,.56),(.27,.55),(.09,.64),(-.32,.62),(-.64,.52),(-.84,.54)]
 panel([(x+xx,h) for xx,h in profile],y,.30,'e2c89b')
 for s in [-1,1]:
  yy=y+s*.158
  panel([(x+.14,1.67),(x+.22,1.63),(x+.40,1.36),(x+.32,1.40)],yy,.014,'b98466')
  ell(x+.74,yy,1.19,.042,.024,.044,'41352c')
  ell(x-.85,y+s*.10,.89,.124,.103,.119,'f1dfbb')
 block(x-.13,y,1.09,.48,.47,.08,'a87949')
 rod((x+.48,y-.36,1.20),(x+.48,y+.36,1.20),.041,'7a5a38')
 rod((x+.30,y-.38,.63),(x+.30,y+.38,.63),.047,'706c5c','metal')

for x in [15.9,18.55]:rod((x,12,.02),(x,12,1.50),.105,'9a794b')
block(17.23,12,.99,2.6,.15,.78,'be9861')
for i,col in enumerate(['857747','bd8b52','6a8576','a06e5a']):
 for k in range(2):ell(16.34+i*.57,12.095,.84+k*.24,.14,.08,.115,col)
# Quiet garden benches face the planted beds.
bench(66.2,12.7,2.7);bench(77.0,12.5,2.7)
for i in range(4):
 x=66.1+i*2.3;y=8.5+math.sin(i*1.55)
 rod((x,y,.16),(x+1.36,y+.48,.24),.16,'9a784e',sides=12)

# Shared paw-print stepping pads and a few fieldstones around the burrow.
for dx,dy,r,h in [(0,0,.68,.23),(-.86,.75,.32,.26),(-.30,1.10,.33,.31),(.37,1.08,.32,.30),(.89,.71,.30,.24)]:
 x,y=37.0+dx,11.1+dy
 rod((x,y,.015),(x,y,h),r,'856a46',sides=18)
 rod((x,y,h),(x,y,h+.015),r,'c5a475',sides=18)
 for rr in [r*.43,r*.64]:
  for k in range(13):
   a=k*math.tau/13;b=(k+1)*math.tau/13
   rod((x+rr*math.cos(a),y+rr*math.sin(a),h+.02),(x+rr*math.cos(b),y+rr*math.sin(b),h+.02),.009,'967c59','wood',4)
for s in [-1,1]:
 for j in range(5):
  x=cx+s*(1.84+.24*j);y=y1+.12+.26*math.sin(j*1.6);r=.27+.16*math.cos(j*.8)
  ell(x,y,.10,r*1.4,r,r*.79,R.choice(['9e977f','a7a28e','8f8e79']),'stone')
# The private boundaries at the far and rear edges already exist in the estate.
# These runs connect to them and leave one open, roofed public gateway.
fence_runs=json.loads(Path('src/explore/playGardenFence.json').read_text())
for run in fence_runs:
 posts=[np.array(run[0])]
 for a,b in zip(run,run[1:]):
  a,b=np.array(a),np.array(b)
  n=max(1,math.ceil(np.linalg.norm(b-a)/2.30))
  posts.extend(a+(b-a)*t/n for t in range(1,n+1))
 for i,(x,y) in enumerate(posts):
  if math.hypot(x-3.47,y-20.56)<.12 or math.hypot(x-5.84,y-20.56)<.12:continue
  rod((x,y,-.035),(x,y,.94),.099,'ab8455',sides=10)
  rod((x,y,.93),(x,y,.965),.095,'c39d71',sides=10)
 for a,b in zip(posts,posts[1:]):
  for h,r in [(.37,.061),(.76,.071)]:
   rod((*a,h),(*b,h),r,'b99364',sides=9)

# Timber gate with a gable visible from the path. Rafters, fasteners and plinths
# are separate surfaces, so they read correctly from the walking camera.
for x in [3.47,5.84]:
 for y in [19.25,20.56]:
  block(x,y,1.20,.19,.19,2.40,'aa784a')
  block(x,y,.135,.235,.235,.27,'aaa18b','stone')
  sg=1 if x<4.6 else -1
  beam((x,y,1.89),(x+.42*sg,y,2.39),.104,.126,'b88d58')
  ell(x,y+.103,2.22,.034,.02,.034,'5c5346','metal',0)
 block(x,19.90,2.37,.19,1.82,.20,'935f34')
for y in [18.96,19.90,20.78]:
 beam((3.22,y,2.36),(4.655,y,3.23),.13,.14,'b3824b')
 beam((4.655,y,3.23),(6.09,y,2.36),.13,.14,'b3824b')
 beam((3.28,y,2.37),(6.02,y,2.37),.14,.18,'ac7848')
 if y!=19.90:beam((4.655,y,2.44),(4.655,y,3.15),.09,.10,'bd915c')
for s in [-1,1]:
 outer=4.655+s*1.52
 roof=[(4.655,18.85,3.29),(4.655,20.93,3.29),(outer,20.93,2.38),(outer,18.85,2.38)]
 part(roof,[[0,1,2],[0,2,3]],'535953','metal')
 for yy in np.arange(18.9,20.92,.28):
  beam((4.655,yy,3.32),(outer,yy,2.40),.032,.04,'72756b','metal')

# Drinking point beside the gate, clear of the two-metre path.
block(6.85,15.95,.48,.42,.42,.96,'b9b29a','stone')
basin=[]
for radius,z in [(.15,.88),(1.,1.02),(.97,1.04),(.78,1.015),(.18,.947)]:
 for i in range(24):
  a=i*math.tau/24;basin.append((6.85+.36*radius*math.cos(a),15.95+.29*radius*math.sin(a),z))
faces=[]
for j in range(4):
 for i in range(24):
  k=24*j+i;n=24*j+(i+1)%24;faces.extend([[k,n,n+24],[k,n+24,k+24]])
part(basin,faces,'89958e','steel',smooth=True)
rod((6.85,15.95,.942),(6.85,15.95,.95),.066,'51544f','metal',16)
rod((6.85,15.78,1.03),(6.85,15.78,1.18),.030,'bcc0b9','steel')
rod((6.85,15.78,1.18),(6.85,15.92,1.18),.028,'bcc0b9','steel')
# Picnic shelter joinery, rear half-wall, and suspended woven shades.
for x in np.arange(5.5,17.4,.39):
 block(x,5.98,.49,.376,.105,.94,['996c43','aa7b4b','b38855'][int(x*7)%3])
for x in [7.6,11.4,15.2]:
 rod((x,8,2.50),(x,8,3.54),.018,'514b3e','metal',6)
 for i in range(12):
  a=i*math.tau/12
  rod((x+.08*math.cos(a),8+.08*math.sin(a),2.52),(x+.30*math.cos(a),8+.30*math.sin(a),2.28),.018,'b88d53',sides=5)
 rod((x,8,2.28),(x,8,2.32),.30,'bd965c',sides=14)
 ell(x,8,2.28,.14,.14,.067,'f3dfaa','paint')
for x in [5.45,17.35]:
 for y in [5.92,10.08]:
  for z in [2.28,2.52]:ell(x,y+.12,z,.035,.02,.035,'56564b','metal',0)

# Relief stone courses, staggered joints and a brass tap surround the basin.
for layer in range(5):
 for dx,ww in ([(-.185,.33),(.18,.37)] if layer%2 else [(-.245,.23),(.123,.47)]):
  block(6.85+dx,15.95,.096+layer*.176,ww,.57,.163,['bcb096','afa58c','c7bca2','a79e88'][(layer+round(10*dx))%4],'stone')

# Larger fieldstone clusters anchor the bunny hill to the sand, out of its two openings.
for s in [-1,1]:
 for j in range(6):
  x=44.6+s*(1.85+.29*j);y=12.99+.23*math.sin(j)
  rr=.24+.11*(1+math.sin(j*2.02))
  ell(x,y,rr*.37,rr*1.3,rr,rr*.95,['918d7e','aaa38d','b6ab93'][j%3],'stone',1)
 for yy in [7.8,9.3,10.9,12.0]:
  x=44.6+s*2.6
  ell(x,yy,1.14,.36,.45,.25,'879057','turf',1)

# Irregular planting drifts, with flower spikes, broad leaves and occasional river stones.
islands=[
 (8.2,3.0,2.4,.84),(14.6,3.0,2.5,.9),(19.8,14.4,1.6,.78),
 (23.0,4.0,2.6,1.0),(37.7,4.36,2.1,1.08),(39.1,14.48,1.68,.78),(47.9,4.22,2.5,.9),
 (61.4,6.6,1.52,2.1),(60.1,14.4,1.78,1.0),(67.3,4.1,2.15,1.04),(65.7,15.2,2.1,.85),
 (72.15,10.06,2.3,.87),(78.5,15.25,2.0,.82),(77.35,7.27,1.18,1.48)]
# Small drifts of stones along the fence, leaving access, slide run-out and the
# 2 m walking route free. Match the fixed planting file rather than covering it.
roots=np.array([p for group in json.loads(Path('src/explore/playGardenBeds.json').read_text()) for p in group])
pebbles=random.Random(44)
for x,y,rx,ry in islands:
 for angle in [1.0,2.7,4.7]:
  xx=x+rx*math.cos(angle); yy=y+ry*math.sin(angle)
  if np.linalg.norm(roots-[xx,yy],axis=1).min()<.38:continue
  rr=pebbles.uniform(.15,.26)
  ell(xx,yy,rr*.28,rr*1.4,rr,.72*rr,pebbles.choice(['aaa28e','a49b85','aaa795']),'stone')
for x in np.arange(8.7,50.4,.67):
 if math.sin(x*.48)<-.2:continue
 yy=20.22+.14*math.cos(x*1.6); xx=x+pebbles.uniform(-.13,.14)
 if np.linalg.norm(roots-[xx,yy],axis=1).min()<.44:continue
 rr=pebbles.uniform(.19,.36)
 ell(xx,yy,rr*.28,rr*1.35,rr*.9,rr*.8,pebbles.choice(['a59e8a','b8ae98','a6a396']),'stone',1)

# Terrain albedo in parcel coordinates. The surface covers the former baked pen and stable shadows.
S=32; W,H=88*S,23*S
def px(x,y):return (int(x*S),int((23-y)*S))
def fill_geom(canvas,shape,color):
 polys=[shape] if shape.geom_type=='Polygon' else list(shape.geoms)
 draw=ImageDraw.Draw(canvas)
 for poly in polys:
  draw.polygon([px(*p) for p in poly.exterior.coords],fill=color)
  for ring in poly.interiors:draw.polygon([px(*p) for p in ring.coords],fill=0)
pbr=Path('public/media/pbr')
def surface_texture(name,colour,tilesize,contrast):
 src=Image.open(pbr/(name+'_d512.webp')).convert('L').resize((tilesize,tilesize),Image.Resampling.LANCZOS)
 arr=np.array(src,dtype=float);arr=(arr-arr.mean())/(arr.std()+1.e-6)
 arr=np.clip(arr,-2.5,2.5)
 c=np.array(colour);arr=np.uint8(np.clip(c[None,None,:]+arr[:,:,None]*contrast,0,255))
 tile=Image.fromarray(arr);res=Image.new('RGB',(W,H))
 for x in range(0,W,tilesize):
  for y in range(0,H,tilesize):res.paste(tile,(x,y))
 return res
base=surface_texture('leafy_grass',[78,99,47],69,12)
def paint(shape,name,colour,tilesize,contrast):
 mask=Image.new('L',(W,H));fill_geom(mask,shape,255)
 base.paste(surface_texture(name,colour,tilesize,contrast),(0,0),mask.filter(ImageFilter.GaussianBlur(1.05)))
def softbox(a,b,c,d,rad):return rect(a+rad,b+rad,c-rad,d-rad).buffer(rad,quad_segs=12)
play=unary_union([softbox(17.2,3.0,60.9,16.9,2.25),softbox(7.3,11.67,18.75,16.72,1.04)])
paint(play,'gravel_floor',[193,161,116],47,12)
walk=LineString([(4.5,20.72),(4.5,18.68),(5.5,18.63),(78.6,18.63)]).buffer(1.0)
for pts,w in [([(5.15,18.85),(5.2,11.0),(8.2,10.15)],.83), ([(18.8,18.6),(18.8,16.68),(19.55,15.5)],.80), ([(38,18.66),(38,16.4)],.82), ([(62.4,18.6),(63.4,15.7),(68,13.4),(72.4,12.2),(75.2,9.75),(74.3,7.42),(73.3,6.4)],.89)]:
 walk=walk.union(LineString(pts).buffer(w))
walk=walk.union(LineString([(6.95,18.6),(6.85,16.0)]).buffer(.64))
walk=unary_union([walk,softbox(4.8,5.25,17.95,10.81,.49),softbox(69.7,2.7,76.4,7.25,.4)])
paint(walk,'gravel_floor',[185,175,149],87,17)
soil=unary_union([__import__('shapely').affinity.scale(Point(x,y).buffer(1),rx,ry) for x,y,rx,ry in islands])
paint(soil,'wood_chips',[106,91,60],77,15)
# The terrace joins the existing pavilion path. The firebox opens onto the stone paving.
for x,y in [*dining['shadedTables'][1::2], dining['terraceTable']]:
    picnic(x,y)
masonry = random.Random(1208)
flags = ['b9b19e','c6bdab','bdb39e','b1aa99','c9bfac','b6ae9b']
stone = ['9b9587','aca497','b6ac9c','99988b','b4ad9e','a8a296','a99e8d']
def stone_row(x0,x1,y0,y1,z0,z1,count,colors):
    # Stagger the joints without tiny slivers at either end.
    widths = [masonry.uniform(.78,1.22) for _ in range(count)]
    scale = (x1-x0)/sum(widths)
    left = x0
    for weight in widths:
        width = weight*scale
        block(left+width/2,(y0+y1)/2,(z0+z1)/2,width-.012,y1-y0,z1-z0,
              masonry.choice(colors),'limestone')
        left += width

# The existing specimen tree is rooted at (2.54, 11.93). Open the last paving
# course to the lawn so the trunk and root collar sit in a soil pocket.
for row in range(14):
    y = 3.98+row*(8.08/14)
    spans = [(1.13,1.93),(3.18,4.81)] if row==13 else [(1.13,4.81)]
    for left,right in spans:
        block((left+right)/2,y+8.08/28,.010,right-left,8.08/14,.02,'928a76','limestone')
        count = (4+row%2) if row<13 else max(1,round((right-left)/.8))
        stone_row(left,right,y+.007,y+8.08/14-.007,.020,.034,count,flags)

x0,y0,x1,y1 = dining['hearthBounds']
x=(x0+x1)/2
block(x,(y0+y1)/2,.115,x1-x0,y1-y0,.16,'8f897e','limestone')
stone_row(x0,x1,y0,y1,.195,.275,4,flags)
for row in range(2):
    z=.275+row*.16
    stone_row(x-.94,x+.94,y0+.11,y1-.31,z,z+.153,3+row%2,stone)
block(x,y1-.70,.61,2.01,1.22,.11,'bcb4a4','limestone')
# The dark recessed firebox, with exposed firebrick and a working-depth grate.
back, front = y0+.19, y1-.35
block(x,back+.12,1.035,1.48,.24,.81,'302d28','limestone')
firebrick=['625044','584a40','695446','56483e']
for row in range(5):
    z=.667+row*.148
    stone_row(x-.59,x+.59,back+.243,back+.273,z,z+.139,3+row%2,firebrick)
    for side in (-1,1):
        mid=x+side*.766
        block(mid, (front+back)/2, z+.071, .37, front-back-.018,.142,
              masonry.choice(stone),'limestone')
block(x,front-.43,.675,1.14,.79,.055,'474138','limestone')
for sx in (-.39,.39):
    rod((x+sx,front-.64,.71),(x+sx,front-.19,.71),.031,'353a35','metal',7)
for dy in (.20,.30,.40,.50,.60):
    rod((x-.46,front-dy,.75),(x+.46,front-dy,.75),.017,'383b36','metal',7)
for offset,dy,h in [(-.06,.40,.83),(.07,.55,.83),(.01,.43,.99)]:
    a=(x+offset-.35,front-dy-.04,h)
    b=(x+offset+.35,front-dy+.04,h+.015)
    rod(a,b,.095,'524335',sides=9)
    rod((b[0]+.001,b[1],b[2]),(b[0]+.009,b[1]+.001,b[2]),.089,'b69061',sides=9)
# Lintel and a corbelled stone chimney, topped by an open-sided rain cap.
block(x,(front+back)/2,1.48,2.07,front-back+.10,.17,'b7ae9a','limestone')
for row in range(4):
    half=.94-row*.13
    z=1.565+row*.153
    stone_row(x-half,x+half,back+.012+row*.05,front-.04-row*.095,z,z+.147,4-row//2,stone)
shaft_y=(back+front)/2-.09
for row in range(5):
    z=2.177+row*.15
    stone_row(x-.35,x+.35,shaft_y-.30,shaft_y+.30,z,z+.145,2+row%2,stone)
block(x,shaft_y,2.956,.86,.75,.084,'bdb4a3','limestone')
block(x,shaft_y,3.004,.49,.39,.02,'383831','metal')
for sx in (-.31,.31):
    for sy in (-.24,.24):
        block(x+sx,shaft_y+sy,3.068,.060,.060,.14,'5c6058','metal')
block(x,shaft_y,3.175,.89,.76,.085,'9e9d8e','limestone')

# Bake soft contact and cast shadows into the top surface for the estate overview and the walking camera.
mask=Image.new('L',(W,H));dr=ImageDraw.Draw(mask)
for hull,h in shadows:
 dr.polygon([px(*a) for a in hull],fill=150)
mask=mask.filter(ImageFilter.GaussianBlur(4.5))
shadowed=Image.fromarray(np.uint8(np.array(base)*np.array([.70,.73,.75])))
base=Image.composite(shadowed,base,mask)
# Contact shadows are strongest under the deck and inside the tunnel. Blend their
# edges into the footprint so the entrance opening still reads at street level.
occlusion=Image.new('L',(W,H)); contact=ImageDraw.Draw(occlusion)
for x0,y0,x1,y1,opacity in [(25.85,7.55,31.85,9.85,104),(21.2,8.0,25.9,9.4,70),
                             (43.53,7.0,45.67,12.85,180),(5.67,6.12,17.27,9.88,52),
                             (3.4,19.12,5.9,20.55,42)]:
 contact.rectangle([px(x0,y1),px(x1,y0)],fill=opacity)
base=Image.composite(Image.fromarray((np.array(base)*.56).astype('uint8')),base,occlusion.filter(ImageFilter.GaussianBlur(7)))
# Vary the sand and grass at a larger scale than the repeating aggregate texture.
rng=np.random.default_rng(16)
variation=Image.fromarray(rng.integers(96,160,(15,55),dtype='uint8')).resize((W,H),Image.Resampling.BICUBIC)
base=Image.fromarray(np.uint8(np.clip(np.asarray(base,dtype=float)+(np.asarray(variation,dtype=float)[:,:,None]-128)*.31,0,255)))
def surface_mesh():
 pieces=[t for t in triangulate(foot) if foot.covers(t.representative_point())]
 for t in pieces:
  tri=list(t.exterior.coords)[:3];part([[x,y,0] for x,y in tri],[[0,1,2]],'ffffff','terrain',[[x/88,(23-y)/23] for x,y in tri],False)
surface_mesh()
# Emit indexed material batches. Keep per-face wood tones, texture UVs, and smooth normals where appropriate.
buffer=bytearray();views=[];access=[];mats=[];images=[];textures=[]
def view(data,target=None):
 while len(buffer)%4:buffer.append(0)
 start=len(buffer);buffer.extend(data);d={'buffer':0,'byteOffset':start,'byteLength':len(data)}
 if target:d['target']=target
 views.append(d);return len(views)-1
def acc(a,ct,typ,normal=False,position=False):
 a=np.ascontiguousarray(a);d={'bufferView':view(a.tobytes(),34963 if typ=='SCALAR' else 34962),'componentType':ct,'count':len(a),'type':typ}
 if normal:d['normalized']=True
 if position:d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
 access.append(d);return len(access)-1
def img(im,quality,name):
 b=io.BytesIO();im.save(b,'JPEG',quality=quality,optimize=True)
 images.append({'name':name,'mimeType':'image/jpeg','bufferView':view(b.getvalue())});textures.append({'source':len(images)-1,'sampler':0});return len(textures)-1
ground_tex=img(base,86,'Play garden ground')
photo=Image.open(pbr/'teak_veneer_d512.webp').convert('L'); grain=np.asarray(photo,dtype=float);grain=np.uint8(np.clip(229+(grain-grain.mean())*1.07,135,255))
turfphoto=Image.open(pbr/'leafy_grass_d512.webp').convert('L'); ar=np.array(turfphoto,dtype=float);ar=np.uint8(np.clip(212+1.4*(ar-ar.mean()),85,255))
turf_tex=img(Image.fromarray(ar).convert('RGB'),77,'Burrow turf')
wood_tex=img(Image.fromarray(grain).convert('RGB'),85,'Oiled timber grain')
# Sample one sandstone face. The mesh supplies the masonry joints at full scale.
sandstone = Image.open(pbr/'large_sandstone_blocks_01_d512.webp').convert('L').crop((226,303,395,406))
grit = np.asarray(sandstone,dtype=float)
grit = (grit-grit.mean())/max(grit.std(),1)
tone = np.clip(196+27*grit,104,252)
sandstone_tex = img(Image.fromarray(np.uint8(tone[:,:,None]*[1,.965,.91])),86,'Weathered sandstone face')
material_textures = {'terrain':ground_tex, 'wood':wood_tex, 'turf':turf_tex, 'limestone':sandstone_tex}
prims=[]
for name,items in C.items():
 xyz=np.concatenate([a[0] for a in items]).reshape(-1,3);nn=np.concatenate([a[1] for a in items]).reshape(-1,3);uv=np.concatenate([a[2] for a in items]).reshape(-1,2);col=np.concatenate([a[3] for a in items]).reshape(-1,3)
 data=np.column_stack((world(xyz),world(nn)-world(np.array([0.,0.,0.])),uv,col)).round(5)
 unique,indices=np.unique(data,axis=0,return_inverse=True)
 prop={'metallicFactor':{'steel':.53,'metal':.16}.get(name,0),'roughnessFactor':{'steel':.32,'metal':.60}.get(name,.88)}
 if name in material_textures:prop['baseColorTexture']={'index':material_textures[name]}
 mats.append({'name':'Play garden '+name,'pbrMetallicRoughness':prop,'doubleSided':True})
 attrs={'POSITION':acc(unique[:,:3].astype('<f4'),5126,'VEC3',position=True),'NORMAL':acc(unique[:,3:6].astype('<f4'),5126,'VEC3'),'COLOR_0':acc(np.column_stack((unique[:,8:].astype('u1'),np.full(len(unique),255,dtype='u1'))),5121,'VEC4',normal=True)}
 if name in material_textures:attrs['TEXCOORD_0']=acc(unique[:,6:8].astype('<f4'),5126,'VEC2')
 prims.append({'attributes':attrs,'indices':acc(indices.astype('<u2' if len(unique)<65536 else '<u4'),5123 if len(unique)<65536 else 5125,'SCALAR'),'material':len(mats)-1})
while len(buffer)%4:buffer.append(0)
model={'asset':{'version':'2.0','generator':'Valora Section 1 play garden'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'Section 1 animal-themed playground','mesh':0}],'meshes':[{'name':'Courtyard playground','primitives':prims}],'materials':mats,'textures':textures,'images':images,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],'buffers':[{'byteLength':len(buffer)}],'bufferViews':views,'accessors':access}
p=Path('public/media/others/others_playgarden_s1.glb')
j=model
raw=bytes(buffer)
buf=bytearray()
views=[]

def view(data):
 while len(buf)%4:buf.append(0)
 views.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(data)});buf.extend(data);return len(views)-1
def getview(i):
 v=j['bufferViews'][i];a=v.get('byteOffset',0);return raw[a:a+v['byteLength']]
def array(i):
 a=j['accessors'][i];K={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
 return np.frombuffer(getview(a['bufferView']),dtype={5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4'}[a['componentType']]).reshape((-1,K))
for im in j['images']:im['bufferView']=view(getview(im['bufferView']))
for pr in j['meshes'][0]['primitives']:
 attr=pr['attributes'];vs=array(attr['POSITION']).astype('d');fs=array(pr['indices']).reshape(-1,3).astype('u4');cols=array(attr['COLOR_0']).copy()
 opts={'normals':array(attr['NORMAL']).astype('d'),'colors':cols,'quantization_bits':16,'compression_level':8,'normal_quantization_bits':10}
 if 'TEXCOORD_0' in attr:opts.update(tex_coord=array(attr['TEXCOORD_0']).astype('d'),tex_coord_quantization_bits=15)
 enc=DracoPy.encode(vs,fs,**opts); decoded=DracoPy.decode(enc)
 ids={ {0:'POSITION',1:'NORMAL',2:'COLOR_0',3:'TEXCOORD_0'}[a['attribute_type']]:a['unique_id'] for a in decoded.attributes }
 for key,i in attr.items():j['accessors'][i]['count']=len(decoded.points)
 j['accessors'][pr['indices']]['count']=len(decoded.faces)*3
 pr['extensions']={'KHR_draco_mesh_compression':{'bufferView':view(enc),'attributes':ids}}
for a in j['accessors']:a.pop('bufferView',None)
j['bufferViews']=views
while len(buf)%4:buf.append(0)
j['buffers'][0]['byteLength']=len(buf);j['extensionsUsed']=j['extensionsRequired']=['KHR_draco_mesh_compression']
h=json.dumps(j,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
staged=p.with_suffix('.glb.tmp')
staged.write_bytes(struct.pack('<III',0x46546c67,2,28+len(h)+len(buf))+struct.pack('<I4s',len(h),b'JSON')+h+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
staged.replace(p)
print(p, p.stat().st_size, 'bytes;', sum(j['accessors'][prim['indices']]['count']//3 for prim in prims), 'triangles;', len(prims), 'material batches')
