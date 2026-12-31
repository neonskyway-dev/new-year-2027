# opening sound + seamless ambience, made from the same instruments
import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
from engine import *
import subprocess, os
OUT=PUBLIC+'/audio/'; os.makedirs(OUT,exist_ok=True)
rng=np.random.default_rng(5); NN={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def n(s):
    p=NN[s[0]]; i=1
    while s[i] in '#b': p+=1 if s[i]=='#' else -1; i+=1
    return p+12*(int(s[i:])+1)
kt=Inst('vcsl_Zithers_Dan_Tranh',r'^Normal_[A-G]#?\d_',norm='peak'); hc=Inst('vcsl_Hand_Chimes',norm='peak'); wg=Inst('vcsl_Wine_Glasses_Sustains',win=(1.,5.)); hp=Inst('vcsl_Concert_Harp',norm='peak')
# ---- open: cords slip, light spills out
M=Mix(4.2)
for i,(nt,t) in enumerate((('D4',.10),('A4',.17),('B4',.24),('D5',.31),('E5',.385),('F#5',.465),('A5',.56),('B5',.67),('D6',.80))):
    y=kt.raw(n(nt),3.2,.6,shift=3,lead=.002); M.add('a',y*env(len(y),.0008,1.4),t,.22+.012*i,-.3+.07*i)
for nt,t,g in (('D5',.80,.13),('A5',.86,.10),('D6',1.02,.07)): y=hc.raw(n(nt),3.,.6,lead=.002); M.add('b',y*env(len(y),.001,1.8),t,g,.2)
for nt,p in (('D5',-.4),('A5',.4)): y=wg.raw(n(nt),3.6,.6); M.add('b',y*env(len(y),1.1,2.0),.0,.05,p)
g=np.random.default_rng(1).standard_normal((int(.5*SR),2)); sw=filt(g,'bandpass',(1200,5200),2)*(np.sin(np.linspace(0,np.pi,len(g)))**2)[:,None]; M.add('a',sw.astype(np.float32),.0,.035)     # silk cord sliding
x=eq=filt(M.bus('a'),'highpass',140,2)+filt(M.bus('b'),'highpass',300,2); w=conv(x,hall((5.0,4.2,3.0,1.6),.02,4.,4,.3)); x=x+w*.26
x*=np.cos(np.clip((np.arange(len(x))/SR-2.4)/1.8,0,1)*np.pi/2)[:,None]; x=x/np.abs(x).max()*.62; sf.write(S+'open.wav',x.astype(np.float32),SR,subtype='PCM_24')
# ---- ambience: exactly periodic over 12 s, stored as 14 s so loop points sit inside clean audio
P=12.; N=int(P*SR); t=np.arange(N)/SR; y=np.zeros((N,2)); q=lambda f:round(f*P)/P
for f,a,am,ph in ((73.42,.30,1,0),(110.,.20,2,1),(146.83,.22,1,2),(220.,.13,3,.5),(293.66,.10,2,2.2),(440.,.055,3,1.1),(587.33,.040,2,3.),(659.26,.022,5,.3),(880.,.016,4,2.)):
    for c in (0,1):
        for k,h in ((1,1.),(2,.22),(3,.10)):
            if f*k<2600: y[:,c]+=a*h*np.sin(2*np.pi*q(f*k*(1+(c*2-1)*.0006))*t+ph*k+c)*(.62+.38*np.sin(2*np.pi*am/P*t+ph+c*.8))
for c in (0,1):       # breath of wind, random phases keep it periodic
    F=np.fft.rfftfreq(N,1/SR); mag=np.where((F>120)&(F<2600),1/np.maximum(F,1)**.95,0)*np.exp(-((np.log(np.maximum(F,1))-np.log(420))/.75)**2); z=np.fft.irfft(mag*np.exp(1j*rng.uniform(0,6.283,len(F))),N); z/=np.abs(z).max(); y[:,c]+=z*.34*(.55+.45*np.sin(2*np.pi*t/P*1+1.+c*.5))
y=np.concatenate([y[-SR:],y,y[:SR]]); y=y/np.abs(y).max()*.5; sf.write(S+'ambient.wav',y.astype(np.float32),SR,subtype='PCM_24')
def mp3(src,dst,*a): subprocess.run(['ffmpeg','-v','error','-y','-i',S+src,'-map_metadata','-1',*a,OUT+dst],check=True); print(dst,os.path.getsize(OUT+dst)//1024,'KB')
mp3('mix.wav','film.mp3','-c:a','libmp3lame','-b:a','160k','-joint_stereo','1','-compression_level','0','-metadata','title=初光 (Hatsuhikari)','-metadata','artist=NEW YEAR 2027')
mp3('open.wav','open.mp3','-c:a','libmp3lame','-b:a','96k','-compression_level','0'); mp3('ambient.wav','ambient.mp3','-c:a','libmp3lame','-b:a','56k','-ar','32000','-compression_level','0')
print('open LUFS',lufs(x),'ambient LUFS',lufs(y))
