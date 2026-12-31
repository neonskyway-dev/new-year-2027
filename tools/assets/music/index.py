import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import numpy as np, soundfile as sf, glob, os, re, json, sys
from concurrent.futures import ProcessPoolExecutor
S=WORK+'/samples/x/'
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def label(f):
    m=re.findall(r'(?:^|_)([A-G])([#b]?)(-?\d)(?=_|\.|$)',os.path.basename(f))
    if not m: return None
    n,a,o=m[0]; return N[n]+(a=='#')-(a=='b')+12*(int(o)+1)
def f0(x,sr,lab):
    # refine around label candidates (octave offsets) by harmonic sum on a long FFT
    n=min(len(x),int(sr*1.2)); w=x[:n]*np.hanning(n); L=2**18; X=np.abs(np.fft.rfft(w,L)); fr=sr/L
    X=X/np.max(X)
    best=(-1,None)
    for o in (-12,0,12):
        for c in np.arange(-90,91,3):
            f=440*2**((lab+o-69+c/100)/12)
            if f<25: continue
            s=0
            for h in range(1,9):
                k=f*h/fr
                if k>=len(X)-3: break
                k=int(round(k)); s+=X[max(0,k-2):k+3].max()**.6/h**.35
            # penalise sub-octave guesses: odd harmonics must exist
            odd=sum(X[max(0,int(round(f*h/fr))-2):int(round(f*h/fr))+3].max()**.6 for h in (1,3,5) if f*h/fr<len(X)-3)
            s+=.8*odd
            if s>best[0]: best=(s,(o,c))
    return best[1]
def one(f):
    x,sr=sf.read(f,dtype='float32',always_2d=True); m=x.mean(1); a=np.abs(m); pk=a.max()
    if pk<1e-5: return None
    on=int(np.argmax(a>pk*.06)); on=max(0,on-int(.004*sr))
    seg=m[on+int(.06*sr):on+int(1.6*sr)]; lab=label(f); o=c=None
    if lab is not None and len(seg)>4000: 
        r=f0(seg,sr,lab); o,c=r
    return dict(file=f,sr=sr,ch=x.shape[1],dur=len(m)/sr,on=on/sr,peak=float(pk),rms=float(np.sqrt((m[on:on+int(sr*1.0)]**2).mean())),label=lab,oct=int(o) if o is not None else None,cents=int(c) if c is not None else None)
if __name__=='__main__':
    fs=sorted(glob.glob(S+'*/*.wav')+glob.glob(S+'*/*.flac'))
    with ProcessPoolExecutor(3) as ex: R=[r for r in ex.map(one,fs,chunksize=8) if r]
    idx={}
    for r in R: idx.setdefault(r['file'].split('/')[-2],[]).append(r)
    json.dump(idx,open(S+'../index.json','w'))
    for k,v in idx.items():
        oc=[r['oct'] for r in v if r['oct'] is not None]; ce=[r['cents'] for r in v if r['cents'] is not None]
        ls=sorted({r['label'] for r in v if r['label'] is not None})
        print(f"{k:44s} n={len(v):3d} sr={v[0]['sr']} ch={v[0]['ch']} dur={np.median([r['dur'] for r in v]):5.1f} on={np.median([r['on'] for r in v]):.3f} oct={ {o:oc.count(o) for o in set(oc)} } cents_med={np.median(ce) if ce else None} spread={np.ptp(ce) if ce else None} labels={ls[:1]}..{ls[-1:]}")
