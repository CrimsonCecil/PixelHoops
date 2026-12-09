"""从按球员 ID 保存的 Pro 原图及已复核的五官坐标烘焙局部色阶。只需 Pillow、numpy。
python qa/bake-player-ink.py <原图目录> [--sources ...] [--out ...]
图像只在离线工序中读取；浏览器仅加载每人一行的脸谱。三张已定稿的脸保留在 player-ink.js。
"""
import argparse, hashlib, io, json, math
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
def clip(x, a, b): return float(np.clip(x, a, b))

def bake(data, item):
    with Image.open(io.BytesIO(data)) as im:
        im.thumbnail((550, 660), Image.Resampling.LANCZOS)
        rgb = im.convert('RGBA')
        bg = Image.new('RGB', rgb.size, '#ece8df')
        bg.paste(rgb, mask=rgb.getchannel('A'))
        arr = np.asarray(bg, dtype=float)
    height, width = arr.shape[:2]
    pts = np.array(item['points']).reshape(5, 2) * [width/10000, height/10000]
    le, re = sorted(pts[:2], key=lambda p:p[0])
    mid = (le + re)/2
    distance = np.linalg.norm(re-le)
    if distance < 3: raise ValueError('眼距过小')
    axis = (re-le)/distance
    down = np.array([-axis[1], axis[0]])
    def local(pt): return np.array([(pt-mid)@axis, (pt-mid)@down])
    nose, mouth = local(pts[2]), local(np.mean(pts[3:5], axis=0))
    if not (mouth[1] > .24*distance and -.15*distance < nose[1] < mouth[1]+.15*distance):
        raise ValueError('眼鼻嘴次序异常')
    fw = clip(item['box'][0]*width/10000, 1.82*distance, 2.95*distance)
    fh = clip(item['box'][1]*height/10000, 2.35*mouth[1], 3.5*mouth[1])
    eye = clip(.495 + .22*(.46 - distance/fw) + .17*(.31-mouth[1]/fh), .458,.515)
    nose_y = clip(eye+nose[1]/fh,.55,.69)
    lip_y = clip(eye+mouth[1]/fh,.70,.82)
    # 从宽一些的面颊向外采样；斜侧参考不将远侧被挡住的眼/头发拉满半张脸。
    side = -1 if nose[0] >= 0 else 1
    def pick(x, y):
        pos = mid + axis*x + down*y
        ix, iy = np.rint(pos).astype(int)
        radius = max(1, round(distance*.041))
        cx,cy = np.clip(ix, radius, width-radius-1),np.clip(iy, radius,height-radius-1)
        patch = arr[cy-radius:cy+radius+1,cx-radius:cx+radius+1].reshape(-1,3)
        return np.median(patch,axis=0)
    def point(u, v):
        ys=[.12,eye,nose_y,lip_y,1.]
        xs=[0,0,nose[0],mouth[0],mouth[0]*.77]
        depths=[-(eye-.12)*fh,0,nose[1],mouth[1],mouth[1]+(.99-lip_y)*fh*.90]
        span=np.interp(v,[.12,.45,.60,.77,1],[.73,.97,1,.91,.56])
        return pick(np.interp(v,ys,xs)+side*u*fw*.48*span,np.interp(v,ys,depths))
    weights=[.30,.56,.14]
    good=[point(u,v) for u in (.12,.28,.46,.62) for v in (.30,.37,.55,.59,.63,.68)]
    skin=[c@weights for c in good if c[0]-c[2]>12 and c[1]>=c[2]*.84 and c[1]<c[0]*1.12]
    bright=max(42,np.percentile(skin if len(skin)>3 else [c@weights for c in good],72))
    a=np.array([[point((x+.5)/8,(y+.5)/16) for x in range(8)] for y in range(16)])
    val=(a@weights)/bright
    # 球衣/棋盘不是脸部色块。深色胡须本身可以接近中性。
    invalid=((a[:,:,2]>a[:,:,0]+8)|(a[:,:,1]>a[:,:,0]+12)|((np.ptp(a,axis=2)<10)&(val>1.20)))
    val[invalid]=1.
    pad=np.pad(val,1,mode='edge')
    smooth=np.median(np.stack([pad[i:i+16,j:j+8] for i,j in [(0,1),(1,0),(1,1),(2,1),(1,2)]]),axis=0)
    m=np.full((16,8),'.')
    nr=int(np.clip(round(nose_y*16)-1,8,10)); mr=int(np.clip(round(lip_y*16),11,13))
    shade=np.sum(smooth[:,4:]<.88,axis=1).clip(0,3)
    for y in range(7,16):
        n=round(np.median(shade[max(0,y-1):y+2]))
        if n: m[y,8-n:]='s'
    nw=int(np.clip(round(np.sum(val[nr:nr+2,:4]<.87)/2),1,3))
    m[nr,:min(2,nw)]='h';m[nr+1,:nw]='s'
    # 下颌只保留成片的深面；唇线单独取样。过滤临近衣领的纯黑描边。
    mask=(smooth<.56)&(val<.67);mask[:max(nr+2,10)]=False
    mask[15]&=mask[14]
    seen=set()
    for y,x in zip(*np.where(mask)):
        if (y,x) in seen:continue
        part=[(y,x)];seen.add((y,x))
        for yy,xx in part:
            for ny,nx in [(yy-1,xx),(yy+1,xx),(yy,xx-1),(yy,xx+1)]:
                if 0<=ny<16 and 0<=nx<8 and mask[ny,nx] and (ny,nx) not in seen:
                    seen.add((ny,nx));part.append((ny,nx))
        if len(part)>=4:
            for yy,xx in part:m[yy,xx]='b'
    # 保住名单原本已有的胡须特征。只连通最外侧下颌与下巴，不覆盖参考图的面颊走势。
    beard=item.get('beard','')
    if beard in ('full','boxed','long','trimmed'):
        start=11 if beard in ('full','long') else 12
        for yy in range(start,16):
            count=min(8,max(1,(yy-start)+1))
            m[yy,-count:]='b' if beard!='trimmed' or yy>=14 else 's'
        m[15,:]='b' if beard!='trimmed' else 's'
    elif beard=='goatee':
        m[14,:2]='b';m[15,:2]='b'
    mouth_width=abs((pts[4]-pts[3])@axis)
    mw=int(np.clip(round(mouth_width/fw*7),2,4))
    mouth_samples=[pick(mouth[0]+u*mouth_width,mouth[1]+v*distance) for u in (-.27,-.1,.1,.27) for v in (-.065,0,.06)]
    teeth=sum(c.min()>150 and np.ptp(c)<45 and c@weights>bright*1.12 for c in mouth_samples)
    smile=teeth>=3
    m[mr,:mw]='s' if smile or np.median(val[mr,:mw])>.68 else 'b'
    if smile:m[min(15,mr+1),:max(1,mw-1)]='s'
    # 原生像素下再画眼睛；眼距、行高、眼宽、眉骨取自参考的双眼与眉带。
    samples=[pick(side*distance*.5+xx*distance,-yy*distance)@weights/bright for xx in (-.24,-.12,0,.12,.24) for yy in (.12,.2,.28)]
    extent=np.mean(np.array(samples)<.61)
    typ='heavy' if extent>.53 else 'arch' if extent>.16 else 'level'
    offset=clip(math.asin(clip(distance/fw,.36,.57)),.40,.59)
    ew=clip(.145+.10*extent+.05*(.48-distance/fw),.145,.245)
    hair_y=np.mean([point(u,.28)@weights/bright for u in (.15,.4,.6)])
    hair_delta=int(np.clip(round((.72-hair_y)*10),-3,4))
    return [''.join(m.flatten()),round(offset*100),round(eye*100),round(ew*100),typ,int(smile),hair_delta]

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('refs',type=Path)
    p.add_argument('--sources',type=Path,default=ROOT/'qa/player-ink-sources.json')
    p.add_argument('--out',type=Path,default=ROOT/'js/roster-ink.js');args=p.parse_args()
    manifest=json.loads(args.sources.read_text('utf8'));profiles=[]
    for k,s in sorted(manifest['players'].items()):
        raw=(args.refs/(k+'.img')).read_bytes()
        if hashlib.sha256(raw).hexdigest()!=s['sha256']:raise ValueError('参考文件不符: '+k)
        if s.get('approved'):continue
        try:
            supplemental=s.get('front')
            if supplemental:
                front=(args.refs/supplemental['file']).read_bytes()
                if hashlib.sha256(front).hexdigest()!=supplemental['sha256']:raise ValueError('补充正脸来源不符')
                profile=bake(front,s)
                # 背面设定只指导后发际，五官使用另行标注的官方正面照。
                with Image.open(io.BytesIO(raw)) as im:
                    bb=[round(v*im.size[i%2]/1000) for i,v in enumerate(s['nape'])]
                    rear=np.asarray(im.convert('RGB').crop(tuple(bb)).resize((18,22)),dtype=float)
                line=rear[:,6:12].mean(1) @ [.30,.56,.14]
                rate=np.mean(line < (np.percentile(line,15)+np.percentile(line,85))*.5)
                profile.append(round(clip((rate-.56)*20,-5,5)))
            else:profile=bake(raw,s)
            profiles.append((k,profile))
        except Exception as e:raise ValueError('无法烘焙 '+k) from e
    body=',\n'.join('  '+json.dumps(k)+': '+json.dumps(v,ensure_ascii=False,separators=(',',':')) for k,v in profiles)
    args.out.write_text('// PIXEL HOOPS - 全名单 Pro 参考烘焙结果；通过 qa/bake-player-ink.py 生成。\nwindow.PH = window.PH || {};\nwindow.PH.rosterInk = {\n'+body+'\n};\n',encoding='utf8')
    print('baked',len(profiles),'approved',len(manifest['players'])-len(profiles))
if __name__=='__main__':main()
