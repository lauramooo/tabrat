import os
import numpy as np, cv2, scipy.ndimage as nd
from PIL import Image
H=W=960
HERE=os.path.dirname(os.path.abspath(__file__))
FILES={n:os.path.join(HERE,'drawings',f'{n}.png') for n in (1,2,3)}
def load(n): return (255-np.array(Image.open(FILES[n])).astype(np.float32))/255.0
INK={n:load(n) for n in (1,2,3)}
INKB={n:INK[n]>0.5 for n in INK}
# ---- classes: 0 transparent, 1 body, 2 paper, 3 eye
def comp_at(lab,x,y):
    if lab[y,x]>0: return lab[y,x]
    # nearest non-ink pixel
    r=6
    sub=lab[max(0,y-r):y+r+1,max(0,x-r):x+r+1]; v=sub[sub>0]
    return np.bincount(v).argmax()
SEEDS={
 # `body` is the back arm, as coloured in by hand (the rest of the body is body by default)
 1:dict(gap=[(282,572)],paper=[(150,560)],eye=[(373,231),(364,247)],body=[(350,464),(246,520)]),
 2:dict(gap=[(282,572)],paper=[(150,560)],eye=[(373,231),(364,247)],body=[(350,464),(246,520)]),
 3:dict(gap=[(345,342),(287,566)],paper=[(150,560),(205,560)],eye=[(373,231),(365,247)],body=[(272,490)]),
}
def classes(n):
    lab,_=nd.label(~INKB[n],structure=[[0,1,0],[1,1,1],[0,1,0]])
    cls=np.ones((H,W),np.uint8)
    cls[lab==lab[3,3]]=0
    for k,v in (('gap',0),('paper',2),('eye',3),('body',1)):
        for (x,y) in SEEDS[n].get(k,[]):
            l=comp_at(lab,x,y); cls[lab==l]=v
    # eye highlight/tiny regions inside the eye bbox
    ys,xs=np.where(cls==3); 
    # fill ink pixels with nearest non-ink class
    dist,idx=nd.distance_transform_edt(INKB[n],return_indices=True)
    cls2=cls[idx[0],idx[1]]
    return cls2
CLS={n:classes(n) for n in (1,2,3)}
# ---- arm
PIVOT=(447.5,433.0); THETA=-50.75
def flood(n,seed,lines,dil=0):
    ik=INKB[n].astype(np.uint8).copy()
    for (p,q) in lines: cv2.line(ik,tuple(map(int,p)),tuple(map(int,q)),1,3)
    lab,_=nd.label(ik==0)
    return lab==lab[seed[1],seed[0]]
tube2=flood(2,(350,508),[((447,432),(493,483))])
hand_poly=np.array([(191,431),(183,434),(181,444),(171,457),(171,467),(166,477),(166,486),(169,494),(179,502),(193,507),(214,511),(236,513),(262,516),(300,505),(270,474),(240,452),(210,434)],np.int32)
hm=np.zeros((H,W),np.uint8); cv2.fillPoly(hm,[hand_poly],1)
sil2=(tube2|(hm>0))
sil3=flood(3,(278,345),[((450,435),(437,497))])
def dil(m,r): return cv2.dilate(m.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1)))>0
A2m=dil(sil2,10); A3m=dil(sil3,10)
# arm ink layers (strokes only in one pose inside that pose's silhouette)
Sx=np.minimum(INK[2],INK[3])
Ad=INK[2]*A2m
Au=INK[3]*A3m
# ---- glasses
ROI=np.zeros((H,W),np.float32); ROI[165:312,205:500]=1
S12=np.minimum(INK[1],INK[2])
Hh=(INK[1]-S12)*ROI; Ll=(INK[2]-S12)*ROI
# Affine (fitted with ECC on the two poses' rim strokes) taking the glasses rim in drawing 1 onto drawing 2.
F_AFF=np.array([[1.095106, 0.081468, -57.469116], [-0.075018, 0.915351, 69.32025]])
G_AFF=np.linalg.inv(np.vstack([F_AFF,[0,0,1]]))[:2]
def smooth(x): x=np.clip(x,0,1); return x*x*(3-2*x)
xs=np.arange(W,dtype=np.float32); ys_=np.arange(H,dtype=np.float32)
GX,GY=np.meshgrid(xs,ys_)
wx=smooth((xs-205)/25)*(1-smooth((xs-440)/60))
WX=np.tile(wx[None,:],(H,1))
def disp(Mx):
    ox=Mx[0,0]*GX+Mx[0,1]*GY+Mx[0,2]; oy=Mx[1,0]*GX+Mx[1,1]*GY+Mx[1,2]
    return (ox-GX)*WX,(oy-GY)*WX
DFx,DFy=disp(F_AFF); DGx,DGy=disp(G_AFF)
def warp_disp(img,dx,dy,k):
    return cv2.remap(img,(GX-k*dx).astype(np.float32),(GY-k*dy).astype(np.float32),cv2.INTER_LINEAR,borderValue=0)
# ---- back layers
glass_rm=Ll  # f2-only glasses strokes removed from back
def back_ink():
    f2=INK[2]-Ll; f3=INK[3]
    # outside the arm the drawings should agree; where they differ by a hair (hand-drawn), keep only what
    # both have, so one drawing's stray edge never shows while the arm moves
    b=np.where(A2m|A3m,np.where(~A2m,f2,np.where(~A3m,f3,np.minimum(INK[2],INK[3]))),np.minimum(f2,f3))
    return b
BACK_INK=back_ink()
# stubs left where the arm's silhouettes cut a stroke (they'd show as stray marks while the arm moves);
# the small dots on the face (above y=300) are real
_lab,_k=nd.label(BACK_INK>0.5,structure=np.ones((3,3)))
for _l in range(1,_k+1):
    _ys,_xs=np.where(_lab==_l)
    if len(_xs)<100 and _ys.mean()>300: BACK_INK[nd.binary_dilation(_lab==_l,iterations=2)]=0
BACK_CLS=np.where(~A2m,CLS[2],np.where(~A3m,CLS[3],CLS[2]))
def rot(img,ang,flags=cv2.INTER_LINEAR):
    M=cv2.getRotationMatrix2D(PIVOT,ang,1.0)
    return cv2.warpAffine(img,M,(W,H),flags=flags,borderValue=0)
MSK2=sil2.astype(np.float32); MSK3=sil3.astype(np.float32)
MSK2d=A2m.astype(np.float32); MSK3d=A3m.astype(np.float32)
BODY=1;PAPER=2;EYE=3
def compose(a,g,cols,aw=None):
    """a: arm 0(down)..1(up); g: glasses 0(high)..1(low). returns RGBA float (H,W,4) straight alpha"""
    # glasses ink
    gw=float(np.clip(g,0,1)); aw=float(np.clip(a,0,1))
    gx=float(smooth((gw-0.38)/0.24)); ax=float(smooth((aw-0.45)/0.10))   # quick handover between the two drawings
    G=(1-gx)*warp_disp(Hh,DFx,DFy,g)+gx*warp_disp(Ll,DGx,DGy,1-g)
    ink=np.clip(BACK_INK+G,0,1)
    # arm coverage
    ang=a*THETA
    c2=rot(MSK2d,ang); c3=rot(MSK3d,-(1-a)*THETA)
    al2=np.clip(1.6*(1-aw),0,1); al3=np.clip(1.6*aw,0,1)
    cov=1-(1-al2*c2)*(1-al3*c3)
    # arm ink
    arm=(1-ax)*rot(Ad,ang)+ax*rot(Au,-(1-a)*THETA)
    ink=np.clip(ink*(1-cov)+arm,0,1)
    # fill
    rgb=np.zeros((H,W,3),np.float32); alpha=np.zeros((H,W),np.float32)
    for k,c in ((BODY,cols['body']),(PAPER,cols['paper']),(EYE,cols['eye'])):
        m=(BACK_CLS==k); rgb[m]=c; alpha[m]=1
    # arm fill (body) over
    s2=rot(MSK2,ang); s3=rot(MSK3,-(1-a)*THETA)
    covf=1-(1-al2*s2)*(1-al3*s3)
    rgb=rgb*(1-covf[...,None])+np.array(cols['body'],np.float32)*covf[...,None]
    alpha=alpha*(1-covf)+covf
    # ink over (black)
    out_rgb=rgb*(1-ink[...,None])
    out_a=alpha*(1-ink)+ink
    straight=np.where(out_a[...,None]>1e-4,out_rgb/np.maximum(out_a[...,None],1e-4),0)
    return np.dstack([straight,out_a])
def hexrgb(h): return tuple(int(h[i:i+2],16)/255 for i in (1,3,5))
COLS=dict(body=hexrgb('#B6CAEE'),paper=hexrgb('#F5B8DA'),eye=hexrgb('#FFFFFF'))
def flat(rgba,bg=(1,1,1)):
    a=rgba[...,3:4]; return rgba[...,:3]*a+np.array(bg)*(1-a)
def save(rgba,fn,box=None,bg=(1,1,1)):
    im=(flat(rgba,bg)*255).clip(0,255).astype(np.uint8)
    if box: x0,y0,x1,y1=box; im=im[y0:y1,x0:x1]
    Image.fromarray(im).save(fn)

def parts(a,g):
    """a, g as in compose. returns (cls uint8 (H,W): 0 none/1 body/2 paper/3 eye, ink float (H,W))"""
    gw=float(np.clip(g,0,1)); aw=float(np.clip(a,0,1))
    gx=float(smooth((gw-0.38)/0.24)); ax=float(smooth((aw-0.45)/0.10))
    G=(1-gx)*warp_disp(Hh,DFx,DFy,g)+gx*warp_disp(Ll,DGx,DGy,1-g)
    ink=np.clip(BACK_INK+G,0,1)
    ang=a*THETA
    c2=rot(MSK2d,ang); c3=rot(MSK3d,-(1-a)*THETA)
    al2=np.clip(1.6*(1-aw),0,1); al3=np.clip(1.6*aw,0,1)
    cov=1-(1-al2*c2)*(1-al3*c3)
    arm=(1-ax)*rot(Ad,ang)+ax*rot(Au,-(1-a)*THETA)
    ink=np.clip(ink*(1-cov)+arm,0,1)
    cls=BACK_CLS.copy()
    s2=rot(MSK2,ang); s3=rot(MSK3,-(1-a)*THETA)
    covf=1-(1-al2*s2)*(1-al3*s3)
    cls[covf>0.5]=BODY
    return cls,ink
