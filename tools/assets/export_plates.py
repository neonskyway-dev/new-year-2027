import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public')
import numpy as np, os, subprocess
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
S=WORK+'/'; OUT=PUBLIC+'/img/'; os.makedirs(OUT,exist_ok=True)
# --- Fuji: one grey atlas. row0 ambient, row1 alpha, row2 rim | front (half size)
d=np.load(S+'plates/fuji.npz'); al=d['alpha']; H,W=al.shape
def fill(x):       # extend shading past the silhouette so filtering never pulls in black
    i=distance_transform_edt(al<.6,return_distances=False,return_indices=True); return x[tuple(i)]
g=lambda x:np.clip(x,0,1)**(1/2.0)                    # sqrt encoding keeps the shadows
half=lambda x:x.reshape(H//2,2,W//2,2).mean((1,3))
amb=g(fill(d['amb'])); rim=g(half(fill(d['rim']))); fr=g(half(fill(d['front'])))
at=np.zeros((H*2+H//2,W)); at[:H]=amb; at[H:2*H]=al; at[2*H:,:W//2]=rim; at[2*H:,W//2:]=fr
Image.fromarray((at*255+.5).astype(np.uint8)).convert('RGB').save(OUT+'fuji.webp',quality=90,method=6)
top=[int(np.argmax(al[:,x]>.5)) if al[:,x].max()>.5 else 999 for x in range(W)]; m=min(top); xs=[x for x in range(W) if top[x]<=m+6]
print('fuji',(W,H),'summit row',m,'crest x',xs[0],xs[-1],'-> centre',(xs[0]+xs[-1])/2/W,'alt at row',4000-3100*m/H)
# --- plum sprites, straight alpha with bled colour
for n,o in (('plumA','plum-white'),('plumB','plum-red')):
    im=Image.open(S+f'plates/{n}.png').convert('RGBA'); a=np.asarray(im).astype(np.float32)/255; A=a[...,3]
    i=distance_transform_edt(A<.5,return_distances=False,return_indices=True); rgb=a[...,:3]; rgb=np.where(A[...,None]>.5,rgb,rgb[tuple(i)])
    rgb=np.where((A<.002)[...,None],gaussian_filter(rgb,(9,9,0)),rgb)
    z=Image.fromarray((np.dstack([rgb,A])*255+.5).astype(np.uint8),'RGBA'); z=z.resize((1024,1024),Image.LANCZOS); z.save(OUT+o+'.webp',quality=86,alpha_quality=90,method=6,exact=True)
for f in sorted(os.listdir(OUT)): print(f,os.path.getsize(OUT+f)//1024,'KB')
