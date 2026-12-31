import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import zipfile, os, re, collections
S=WORK+'/samples/'
want={'vcsl':['Zithers/Dan Tranh','Grand Piano, Steinway B/Sus','Concert Harp','Hand Chimes','Tubular Bells 1','Tubular Bells 2','Wine Glasses/Sustains','Bass Drum 2','Bass Drum 1','Suspended Cymbal 1','Suspended Cymbal 2','Glockenspiel','Mark Trees','Bell Tree','Finger Cymbals','Hand Bells','Ocean Drum','Claves','Woodblock','Baroque Tenor Recorder/SusVib','Baroque Bass Recorder/SusVib','Baroque Alto Recorder/SusVib','Gong 1','Frame Drum','Triangles/Legacy/1','Tom 1/Mallet','Clash Cymbals 1'],
'vsco':['Strings/Violin Section/susVib','Strings/Violin Section/Trem','Strings/Violin Section/Spic','Strings/Viola Section/susvib','Strings/Viola Section/trem','Strings/Viola Section/spic','Strings/Cello Section/susvib','Strings/Cello Section/trem','Strings/Cello Section/spic','Strings/Solo Contrabass/SusVib','Strings/Solo Contrabass/SusNV','Strings/Solo Violin/Arco Vib','F Horn/sus','Tenor Trombone/sus','Trumpet/sus','Tuba/sus','Percussion/Timpani','ethnic/giant','Cymbals/susp','varMetal/Gong','Flute/susvib','Flute/expvib','Percussion/Glock','NepaleseBells','drums/bass','Oboe/Vib']}
c=collections.OrderedDict()
for lib,pats in want.items():
    z=zipfile.ZipFile(S+f'{lib}/{lib}.zip')
    for n in z.namelist():
        if not n.lower().endswith(('.wav','.flac')): continue
        for p in pats:
            if p in n:
                d=S+'x/'+lib+'_'+re.sub(r'[^A-Za-z0-9]+','_',p); os.makedirs(d,exist_ok=True)
                f=d+'/'+re.sub(r'[^A-Za-z0-9#._-]+','_',n.split(p,1)[1].strip('/') or os.path.basename(n))
                open(f,'wb').write(z.read(n)); c.setdefault(d.split('/')[-1],[]).append(os.path.basename(f)); break
for k,v in c.items(): print('##',k,len(v),'\n   ',' '.join(sorted(v)[:60]))
