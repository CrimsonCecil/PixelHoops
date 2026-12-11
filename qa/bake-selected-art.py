from pathlib import Path
from PIL import Image,ImageOps
import numpy as np,cv2,json,hashlib,threading,concurrent.futures,sys,math,os
# Rebuild selected-art game data from the actual source PNGs; no game/user files are accessed implicitly.
import argparse
parser=argparse.ArgumentParser(description="Bake per-portrait facial controls and the user-selected default appearances.")
parser.add_argument('--images',required=True,type=Path,help='Directory of rosterKey-A.png, rosterKey-B.png, rosterKey-C.png')
parser.add_argument('--profiles',required=True,type=Path,help='Directory for per-image provenance and controls')
parser.add_argument('--yunet',required=True,type=Path,help='FaceDetectorYN ONNX weights')
parser.add_argument('--selections',required=True,type=Path,help='JSON object: roster key -> slot, or {pick,sha256}')
parser.add_argument('--output-js',required=True,type=Path,help='Directory for bound-roster.js and bound-defaults.js')
parser.add_argument('--overrides',type=Path,help='Optional manually reviewed normalized box and five face landmarks, by image stem')
args=parser.parse_args()
O=args.images.resolve();P=args.profiles.resolve();P.mkdir(parents=True,exist_ok=True);model=args.yunet.resolve();outdir=args.output_js.resolve();outdir.mkdir(parents=True,exist_ok=True)
chosen=json.loads(args.selections.read_text('utf8'))
OV=json.loads(args.overrides.read_text('utf8')) if args.overrides else {}
# OpenCV on Windows accepts the relative weights filename even when its parent path contains Unicode.
os.chdir(model.parent);tls=threading.local();cv2.setNumThreads(1)
def clip(x,a,b):return float(np.clip(x,a,b))
def net():
 if not hasattr(tls,'net'):tls.net=cv2.FaceDetectorYN.create(model.name,'',(320,320),.41,.3,400)
 return tls.net
def candidates(pix,flip=False):
 H,W=pix.shape[:2];out=[]
 for f,z in [(.64,1),(.8,1.45),(.90,.82),(.90,2.0)]:
    src=cv2.resize(pix[:round(H*f)],None,fx=z,fy=z);src=cv2.flip(src,1) if flip else src
    n=net();n.setInputSize((src.shape[1],src.shape[0]));_,faces=n.detect(src)
    for face in ([] if faces is None else faces):
        x,y,w,h=np.asarray(face[:4])/z;pts=np.asarray(face[4:14]).reshape(5,2)/z;conf=float(face[-1])
        if flip:
            pts=pts.copy();pts[:,0]=W-1-pts[:,0];pts[[0,1]]=pts[[1,0]];pts[[3,4]]=pts[[4,3]];x=W-1-x-w
        d=np.linalg.norm(pts[0]-pts[1]);my=pts[3:,1].mean();ey=pts[:2,1].mean()
        if .055*W<w<.82*W and h>.064*H and ey<.50*H and .18*w<d<.86*w and (my-ey)>.11*h and .07*W<x+w/2<.93*W and y+h<.75*H:
            out.append((conf-.22*abs((x+w/2)/W-.5)-.18*max(0,ey/H-.33),conf,[float(x),float(y),float(w),float(h)],pts))
    if out and max(c[1] for c in out)>.79:break
 return out
def geometric(rgb,al):
 H,W=al.shape;arr=np.mgrid[:H,:W];Y,X=arr
 mask=(al>180)&(X>W*.19)&(X<W*.81)&(Y<H*.50);yy,xx=np.where(mask)
 if not len(xx):raise ValueError('empty subject')
 y0=np.percentile(yy,1);cut=(Y>y0+.055*H)&(Y<y0+.20*H)&mask
 r,g,b=rgb.astype(float).transpose(2,0,1);skin=(r>g*1.05)&(g>b*.99)&(r>b+13)&(g>22)&cut
 yy,xx=np.where(skin)
 if len(xx)<50:yy,xx=np.where(cut)
 xc=float(np.median(xx));fw=clip(np.percentile(xx,88)-np.percentile(xx,12),W*.13,W*.46);ey=float(np.percentile(yy,43));fw=max(fw,1)
 return [xc-fw*.5,ey-fw*.55,fw,fw*1.2],np.array([[xc-fw*.21,ey],[xc+fw*.21,ey],[xc,ey+fw*.22],[xc-fw*.16,ey+fw*.41],[xc+fw*.16,ey+fw*.41]])
def do(p):
 key,slot=p.stem.rsplit('-',1);ident=hashlib.sha256(p.read_bytes()).hexdigest();fn=P/(p.stem+'.json')
 if fn.exists() and json.loads(fn.read_text('utf8')).get('revision')==2:return
 with Image.open(p) as i:
    i.load();rgba=i.convert('RGBA');rgba.thumbnail((465,580),Image.Resampling.LANCZOS);bg=Image.new('RGB',rgba.size,'#eae5dc');bg.paste(rgba,mask=rgba.getchannel('A'));rgb=np.asarray(bg);al=np.asarray(rgba)[:,:,3]
 H,W=rgb.shape[:2];pix=cv2.cvtColor(rgb,cv2.COLOR_RGB2BGR);cand=candidates(pix)
 if not cand or max(c[1] for c in cand)<.67:cand+=candidates(pix,True)
 manual=OV.get(p.stem)
 if manual:
    box=manual['box'];pts=np.array(manual['pts'])*[W,H];box=[v*[W,H][i%2] for i,v in enumerate(box)];score=1.;method='reviewed'
 elif cand:
    _,score,box,pts=max(cand,key=lambda c:c[0]);method='landmarks'
 else:
    box,pts=geometric(rgb,al);score=0;method='needs-review'
 l,r=sorted(pts[:2],key=lambda x:x[0]);mid=(l+r)/2;eyeDist=np.linalg.norm(l-r);ax=(r-l)/eyeDist;ay=np.array([-ax[1],ax[0]]);lip=pts[3:].mean(axis=0);dy=float((lip-mid)@ay);fw=clip(box[2],1.8*eyeDist,3.1*eyeDist);fh=clip(box[3],max(1,dy*2.25),max(2,dy*3.8));mwide=abs((pts[4]-pts[3])@ax)/eyeDist
 def sample(x,y):
    pt=mid+ax*x+ay*y;u,v=np.rint(pt).astype(int);rad=max(1,round(eyeDist*.034));u=int(np.clip(u,rad,W-1-rad));v=int(np.clip(v,rad,H-1-rad));return np.median(rgb[v-rad:v+rad+1,u-rad:u+rad+1],axis=(0,1))
 lum=lambda c:np.dot(c,[.30,.56,.14])
 base=np.median([sample(i*eyeDist,j*eyeDist) for i in (-.45,-.25,.25,.45) for j in (.26,.35,.42)],axis=0);L=max(40,lum(base))
 eyeLayer=np.array([[lum(sample(side*eyeDist*.50+u*eyeDist,-v*eyeDist))/L for side in (-1,1) for u in (-.22,-.1,0,.1,.22)] for v in (.13,.2,.27,.34)])
 brow=np.mean(eyeLayer<.68);spread=eyeDist/fw
 top=clip(((mid[1]-box[1])/max(box[3],1)-.38)*.32+.465,.435,.525);nose=clip(top+(pts[2]-mid)@ay/fh,.565,.675);mouth=clip(top+dy/fh,.708,.812)
 mouthPatch=np.array([sample((lip-mid)@ax+x*eyeDist*mwide,(lip-mid)@ay+y*eyeDist) for x in np.linspace(-.30,.30,7) for y in (-.10,-.05,0,.06)])
 teeth=np.mean([lum(c)>max(138,L*1.12) and c.max()-c.min()<72 for c in mouthPatch])
 dark=np.mean([lum(c)<L*.60 for c in mouthPatch]);openM=clip(dark*1.3+teeth*.80,0,1)
 hairDelta=clip((.6-np.median([lum(sample(x*eyeDist,-eyeDist*.65))/L for x in (-.32,0,.32)]))*.1,-.055,.055)
 jaw=[]
 for y in range(7):
    val=[]
    for x in range(6):
        dens=[]
        for side in [-1,1]:
            dens.append(lum(sample(side*fw*((x+.5)/6)*(.44-.10*y/6),dy+fh*(-.07+y*.041)))/L)
        val.append(np.mean(dens)<.54)
    jaw.append(int(np.sum(val)))
 # Only retain one connected hair region in the lower jaw. No original local eyeshadow/color patches.
 refbeard=clip(np.mean(jaw[2:])/6,0,.9)
 params=[round(x,3) for x in [clip(math.asin(clip(spread,.34,.58)),.36,.62),top,clip(.154+.12*brow,.145,.235),brow,nose,mouth,clip(mwide,.36,1.25),teeth,openM,hairDelta,refbeard,clip((pts[2]-mid)@ax/eyeDist,-.4,.4)]]
 # Read the continuous frontal hairline, one brow ink strength, and central vs corner lip curvature.
 # They vary per reference, but the paired eyes always use a shared shape and ink.
 hairlines=[]
 for xx in np.linspace(-.82,.82,7):
    vals=[lum(sample(xx*eyeDist,-q*eyeDist))/L for q in np.linspace(.37,1.58,22)]
    ix=next((i for i in range(len(vals)-1) if vals[i]<.70 and vals[i+1]<.72),len(vals)-1)
    hairlines.append(clip(top-np.linspace(.37,1.58,22)[ix]*eyeDist/fh,.05,.42))
 hairlines=np.median(np.stack([np.r_[hairlines[0],hairlines[:-1]],np.array(hairlines),np.r_[hairlines[1:],hairlines[-1]]]),axis=0)
 hmed=np.median(hairlines)
 rowsY=np.linspace(-.15,.16,14);mouthRows=[]
 for xx in np.linspace(-.43,.43,7):
    darks=np.array([max(0,1-lum(sample((lip-mid)@ax+xx*eyeDist*mwide,(lip-mid)@ay+yy*eyeDist))/L) for yy in rowsY]);ww=darks**3
    mouthRows.append(np.average(rowsY,weights=ww) if ww.sum()>.001 else 0)
 arc=clip((np.mean(mouthRows[2:5])-np.mean([mouthRows[0],mouthRows[-1]]))*eyeDist/fh,-.055,.092)
 browInk=clip(1-np.percentile(eyeLayer,22),.18,.88);lipInk=clip(1-np.percentile([lum(c)/L for c in mouthPatch],17),.22,.86)
 extra=[round(float(z),3) for z in [*np.clip((hairlines-hmed)*.83,-.07,.07),clip((hmed-.22)*.64,-.08,.07),arc,browInk,lipInk]]
 params+=extra
 v={'revision':2,'key':key,'slot':slot,'source':ident,'mode':method,'confidence':round(score,3),'box':[round(c/[W,H][i%2],5) for i,c in enumerate(box)],'pts':(np.round(pts/[W,H],5)).tolist(),'params':params}
 tmp=fn.with_suffix('.part');tmp.write_text(json.dumps(v,separators=(',',':')),'utf8');os.replace(tmp,fn)
if __name__=='__main__':
 files=sorted(O.glob('*.png'))
 for p in files:
    if p.stem.rsplit('-',1)[-1] not in ('A','B','C'):raise ValueError('Unexpected slot: '+p.name)
    # Never reuse control points from a replaced original.
    f=P/(p.stem+'.json')
    if f.exists() and (json.loads(f.read_text('utf8')).get('source')!=hashlib.sha256(p.read_bytes()).hexdigest() or p.stem in OV):f.unlink()
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(do,files))
 marksPath=Path(__file__).resolve().parent/'selected-signatures.json';marks=json.loads(marksPath.read_text('utf8')) if marksPath.exists() else {}
 table={};records={p.stem:json.loads((P/(p.stem+'.json')).read_text('utf8')) for p in files}
 for sid,r in records.items():
    if r['mode']=='needs-review':raise ValueError('Face needs review: '+sid+'; supply --overrides after inspecting the actual image.')
    table.setdefault(r['key'],{})[r['slot']]=r['params']+([1] if marks.get(r['key'],{}).get('source')==r['source'] and marks[r['key']]['pick']==r['slot'] else [])
 sel={k:v['pick'] if isinstance(v,dict) else v for k,v in chosen.items()}
 for k,v in sel.items():
    if v not in table.get(k,{}):raise ValueError('Missing selected file for '+k)
    n=chosen[k]
    if isinstance(n,dict) and n.get('sha256') and n['sha256']!=records[k+'-'+v]['source']:raise ValueError('Selection hash mismatch: '+k)
 def save(name,variants):
    p=outdir/name;t=p.with_suffix('.pending');content={'defaults':sel,'variants':variants};t.write_text('// Pixel Hoops - generated bound appearance profiles.\nwindow.PH=window.PH||{};window.PH.boundRoster='+json.dumps(content,separators=(',',':'),sort_keys=True)+';\n','utf8');os.replace(t,p)
 save('bound-roster.js',table);save('bound-defaults.js',{k:{v:table[k][v]} for k,v in sel.items()})
 print(len(records),'profiles;',len(sel),'explicit defaults')
