# Fetch terrarium elevation tiles around Mt. Fuji and stitch into a metres heightmap.
import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import math, io, sys, concurrent.futures as cf, urllib.request, numpy as np
from PIL import Image
LAT, LON = 35.3606, 138.7274
Z = int(sys.argv[1]) if len(sys.argv)>1 else 12
R = int(sys.argv[2]) if len(sys.argv)>2 else 4
def deg2num(lat, lon, z):
    n = 2**z; x = (lon+180)/360*n
    y = (1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*n
    return x, y
fx, fy = deg2num(LAT, LON, Z); cx, cy = int(fx), int(fy)
def get(t):
    x,y=t
    for k in range(4):
        try:
            d=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png",timeout=30).read()
            a=np.asarray(Image.open(io.BytesIO(d)).convert('RGB')).astype(np.float64)
            return t,(a[...,0]*256+a[...,1]+a[...,2]/256)-32768
        except Exception as e: err=e
    raise err
tiles=[(cx+i,cy+j) for i in range(-R,R+1) for j in range(-R,R+1)]
H=np.zeros(((2*R+1)*256,(2*R+1)*256),np.float32)
with cf.ThreadPoolExecutor(12) as ex:
    for (x,y),a in ex.map(get,tiles):
        i=(x-cx+R)*256; j=(y-cy+R)*256; H[j:j+256,i:i+256]=a
mpp=156543.03392*math.cos(math.radians(LAT))/2**Z
px=(fx-cx+R)*256; py=(fy-cy+R)*256
os.makedirs(f"{WORK}/dem",exist_ok=True); np.savez(f"{WORK}/dem/fuji_z{Z}.npz",H=H,mpp=mpp,px=px,py=py)
print("shape",H.shape,"m/px",mpp,"summit px",px,py,"max",H.max(),"at",np.unravel_index(H.argmax(),H.shape),"min",H.min())
