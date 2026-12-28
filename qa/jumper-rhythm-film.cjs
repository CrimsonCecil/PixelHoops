// node qa/jumper-rhythm-film.cjs --out 目录 [--root 旧版目录] [--before 旧图目录] [--profile C1.json]
// --before 加 --reel 调用本机 ffmpeg，生成同一时间轴的两组机位，先原速后 1/4 速。
// 广州只读复测：--live origin/main。只允许同源 GET / HEAD，校验浏览器真正加载的脚本。
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
const opt=name=>process.argv.includes(name) ? process.argv[process.argv.indexOf(name)+1] : null;

// 与 motion-shoot-v2 相同的三对三回合，继续走到落地缓冲结束。投手移动时相机不跟随。
function film({key,kind}) {
  const r=PH.render,g=PH.game,hz=120,dt=1/hz;
  const {p,d,G,tick}=SpinReview.stage(PH,key,{dt,gap:5,angle:0});
  const x=0,y=r.HOOP.y-5.6, pull=kind==='pullup', caught=kind==='catch';
  const focusY=y+(pull ? .22 : 0);
  Object.assign(p,{x,y,vy:pull?4.8:0,speed:pull?4.8:0,hand:p.arch.lefty?-1:1,sk:{...p.sk,ready:false},
    passCatchT:caught?G.time-.12:null,passQuality:.92,catchDribbled:!caught});
  d.off=true;
  const b=G.ball;
  Object.assign(b,{x:x+.2,y:y+.3,z:caught?1.7:1});
  g.seed(17);
  g._dbg.startShot(p,{...g.t5.zeroInp(),a1:true},'a1',caught?'set':kind);
  const a=p.action;
  if(a?.type!=='shot') throw Error('未起手 '+key);
  const w=144,h=286,floor=h-14, views=[-Math.PI/2,-Math.PI+.64], frames=[];
  r.resize(520,520);
  r.setCam({height:1,dist:8,zoom:1.44,push:0});
  const c=r.getCtx(),cam=r.cam;
  function snap(out,view,showBall) {
    c.clearRect(0,0,r.W,r.H);
    cam.yaw=view; cam.ca=Math.cos(view); cam.sa=Math.sin(view);
    cam.x=x-8*cam.sa; cam.y=focusY-8*cam.ca; cam.oy=0;
    const origin=r.proj(x,focusY,0);
    const behind=showBall && r.proj(b.x,b.y,b.z).d>r.proj(p.x,p.y,0).d;
    if(behind) r.drawBall(b);
    const {k}=r.drawPlayer(p,{});
    if(showBall && !behind) r.drawBall(b);
    out.drawImage(c.canvas,Math.round(origin.x)-w/2,Math.round(origin.y)-floor,w,h,0,0,w,h);
    return k;
  }
  let lift,release,land;
  for(let n=1;n<=2*hz;n++) {
    tick(false,0,{a1:a.t+dt<a.ideal});
    if(!lift && p.z>0) lift=n;
    if(!release && a.released) release=n;
    if(lift && !land && p.z<=0) land=n;
    const sheet=document.createElement('canvas'); sheet.width=w; sheet.height=h*2;
    const out=sheet.getContext('2d');
    const k=snap(out,views[0],!release || n===release);
    out.translate(0,h);
    snap(out,views[1],!release || n===release);
    if(!Object.values(k).flat().every(Number.isFinite)) throw Error('非有限关节 '+key+' '+n);
    const torso=Math.hypot(...k.chest.map((v,i)=>v-k.pelvis[i]));
    frames[n]={sheet,n,z:p.z,hip:k.pelvis[2],toe:Math.min(k.toeL[2],k.toeR[2]),torso};
    if(land && n>=Math.max(144,land+30)) break;
  }
  if(!(lift<release && release<land)) throw Error('离地、离手、触地时序 '+key);
  // 预备充分的快速接投可能只剩四帧地面支撑。按实际先后取帧，不重复离地前一拍。
  const marks=[1,Math.min(lift-3,Math.round(lift*.5)),Math.min(lift-2,Math.round(lift*.76)),lift-1,lift+3,release,
    Math.round((release+land)/2),land-4,land,land+8,land+29];
  if(marks.some((n,j)=>j>0 && n<=marks[j-1])) throw Error('关键帧顺序 '+key);
  const strip=document.createElement('canvas');
  strip.width=w*marks.length;strip.height=h*2;
  const ctx=strip.getContext('2d');
  marks.forEach((n,i)=>ctx.drawImage(frames[n].sheet,i*w,0));
  const report={key,kind,name:p.arch.name,move:{set:'定点跳投',pullup:'急停跳投',catch:'高位接投'}[kind],hz,lift,release,land,marks,w,h,floor,
    columns:['frame','rootZ_m','pelvisZ_m','lowerToeZ_m','chestToPelvis_m'],
    trace:frames.slice(1).map(({n,z,hip,toe,torso})=>[n,z,hip,toe,torso].map(t=>+t.toFixed(5)))};
  const atlas=document.createElement('canvas');
  atlas.width=12*w; atlas.height=12*h*2;
  const sprites=atlas.getContext('2d');
  for(let i=0;i<144;i++) sprites.drawImage(frames[i+1].sheet,i%12*w,Math.floor(i/12)*h*2);
  return {report,png:strip.toDataURL(),atlas:atlas.toDataURL()};
}

async function compose(rows) {
  const {name,move,w,h,marks,hz,floor}=rows.at(-1).report;
  const gap=3,top=92,left=115,bottom=28,step=h+gap;
  const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
  cv.width=left+(w+gap)*marks.length+14;cv.height=top+step*2*rows.length+bottom;
  const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
  const text=(s,x,y,size,c,bold=false,align='left')=>{
    ctx.font=(bold?'bold ':'')+size+'px "Microsoft YaHei",sans-serif';ctx.fillStyle=c;ctx.textAlign=align;ctx.fillText(s,x,y);
  };
  fill(0,0,cv.width,cv.height,'#0d1827');
  text('PIXEL HOOPS',17,28,14,'#72e4c9',true);
  text(name+'　'+move,left+35,32,23,'#f2f7ff',true);
  text('固定机位　/　120 Hz　/　从起手计时',cv.width-20,30,15,'#bccadd',false,'right');
  const labels=['起手',rows[0].report.kind==='catch'?'承接':'下沉','蹬伸','离地前','上升','离手','下落','着地前','触地','缓冲','回稳'];
  marks.forEach((n,j)=>{
    const x=left+j*(w+gap)+w/2;
    text(labels[j],x,61,16,[3,5,8].includes(j)?'#ffd383':'#f3f7ff',true,'center');
    text(Math.round(n*1000/hz)+' ms',x,82,13,'#9fb6cd',false,'center');
  });
  for(const [i,row] of rows.entries()){
    const im=new Image();im.src=row.png;await im.decode();
    for(let view=0;view<2;view++){
      const y=top+(view*rows.length+i)*step;
      text(view?'斜前':'侧面',18,y+h*.46,21,'#f3f7ff',true);
      text(rows.length===1?'实测':i?'优化后':'优化前',18,y+h*.46+27,15,rows.length===2&&!i?'#acc2dc':'#72e4c9');
      marks.forEach((_,j)=>{
        const x=left+j*(w+gap);
        fill(x,y,w,h,'#e1e8ee');fill(x,y+floor,w,h-floor,'#c5d2dc');fill(x,y+floor,w,1,'#7f95a9');
        ctx.drawImage(im,j*w,view*h,w,h,x,y,w,h);
      });
    }
  }
  text('横线标记原地地面　·　离手后只显示球员',left,cv.height-9,13,'#a9bdd0');
  return cv.toDataURL();
}

// 每段用 120 Hz 原始帧同步播放两个版本。先每四帧取一帧，再逐帧播放，输出恒定 30 fps。
async function reelFrames({oldAtlas,newAtlas,report}) {
  const {name,move,w,h,floor,lift,land,release}=report;
  const images=await Promise.all([oldAtlas,newAtlas].map(async src=>{
    const im=new Image(); im.src=src; await im.decode(); return im;
  }));
  const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
  const W=640,H=360,tiles=[];
  cv.width=5*W;cv.height=6*H;
  const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
  const text=(s,x,y,size,c,align='left')=>{
    ctx.font='bold '+size+'px "Microsoft YaHei",sans-serif';ctx.fillStyle=c;ctx.textAlign=align;ctx.fillText(s,x,y);
  };
  for(let i=0;i<180;i++) {
    const n=i<36?i*4:i-36;
    ctx.setTransform(1,0,0,1,(i%5)*W,Math.floor(i%30/5)*H);
    fill(0,0,W,H,'#0d1827');
    text(name+'　'+move,14,23,16,'#f2f7ff');
    const phase=n+1<lift?'蓄力':n+1<release?'起跳':n+1<land?'离手':'落地';
    text(phase+'　'+Math.round((n+1)*1000/120)+' ms',380,23,14,'#ffdb93','right');
    text(i<36?'原速':'1/4 速',W-15,23,14,'#72e4c9','right');
    for(let j=0;j<4;j++) {
      const x=13+j*152+(j>1?12:0),y=36,view=j%2;
      fill(x,y,w,h,'#e1e8ee');fill(x,y+floor,w,h-floor,'#c5d2dc');fill(x,y+floor,w,1,'#7f95a9');
      ctx.drawImage(images[j>>1],(n%12)*w,(2*Math.floor(n/12)+view)*h,w,h,x,y,w,h);
      text((j>1?'优化后':'优化前')+'  ·  '+(view?'斜前':'侧面'),x+w/2,H-14,13,j>1?'#72e4c9':'#acc2dc','center');
    }
    if(i%30===29) tiles.push(cv.toDataURL());
  }
  return tiles;
}

async function main(){
  const dir=opt('--out'),before=opt('--before'),root=opt('--root'),live=opt('--live'),profile=opt('--profile');
  const reel=process.argv.includes('--reel'),clips=[];
  const decode=data=>Buffer.from(data.split(',')[1],'base64');
  assert(!reel || before,'--reel 必须指定 --before 对照目录');
  assert(dir,'请指定 --out 输出目录');
  assert(!(live && (root || profile)),'广州复测不能替换本地资源或配置');
  assert(!before || path.resolve(before)!==path.resolve(dir),'对照目录与输出目录必须不同');
  fs.mkdirSync(dir,{recursive:true});
  const {startServer}=await import('../tencent/server.mjs');
  const server=!live && await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(root || path.join(__dirname,'..')),
    selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const origin=live?'https://106.52.182.254':'http://127.0.0.1:'+server.port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:'block'});
    const errors=[],assets=new Map();
    page.on('pageerror',e=>errors.push(e.stack));
    page.on('response',r=>assets.set(new URL(r.url()).pathname.slice(1),r));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin && ['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.goto(origin+'/?opening=0&form=0&rhythm='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.PH?.game?.t5 && PH.CS.S.ready);
    if(live){
      assert.equal(await page.evaluate(()=>new URL(PH.CS.api('/api/health'),location.href).origin),origin);
      const state=await page.evaluate(()=>({online:PH.CS.S.online,cur:PH.CS.S.cur,def:PH.CS.S.def}));
      assert(state.online && state.cur===state.def,'线上默认配置未就绪');
      console.log('广州浏览器读取默认配置',state.cur);
      for(const f of ['js/game.js','js/render.js','js/team3.js']){
        const body=await assets.get(f)?.body();
        assert(body && body.equals(execFileSync('git',['show',live+':'+f],{maxBuffer:16*1024*1024})),f+' 与目标提交不符');
      }
    }
    await page.evaluate(()=>window.advanceTime(0));
    if(profile) await page.evaluate(data=>PH.TUNE.load(data),JSON.parse(fs.readFileSync(profile,'utf8')));
    await page.addScriptTag({path:path.join(__dirname,'spin-footwork.cjs')});
    for(const [key,kind] of [['curry','set'],['harden','set'],['sga','pullup'],['shaq','set'],['knueppel','catch']]) {
      const current=await page.evaluate(film,{key,kind});
      const {report,png,atlas}=current, base=path.join(dir,key);
      const rows=[{report,png}];
      if(before){
        const prev=path.join(before,key);
        const ref=JSON.parse(fs.readFileSync(prev+'.json','utf8'));
        for(const f of ['key','kind','hz','lift','release','land','marks','w','h','floor']) assert.deepEqual(report[f],ref[f],key+' '+f);
        rows.unshift({report:ref,png:'data:image/png;base64,'+fs.readFileSync(prev+'-frames.png','base64')});
        if(reel) {
          const oldAtlas='data:image/png;base64,'+fs.readFileSync(prev+'-atlas.png','base64');
          const frames=await page.evaluate(reelFrames,{oldAtlas,newAtlas:atlas,report});
          clips.push(...frames.map(decode));
        }
      }
      const image=await page.evaluate(compose,rows);
      fs.writeFileSync(base+'.json',JSON.stringify(report));
      fs.writeFileSync(base+'-atlas.png',decode(atlas));
      fs.writeFileSync(base+'-frames.png',decode(png));
      fs.writeFileSync(base+'.png',decode(image));
      console.log(key,kind,report.lift,report.release,report.land,base+'.png');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();if(server)await server.close();}
  if(reel) {
    const out=path.join(dir,'jumper-rhythm.mp4');
    execFileSync('ffmpeg',['-v','error','-threads','2','-framerate','1','-f','image2pipe','-c:v','png','-i','pipe:0',
      '-filter_threads','2','-vf','untile=5x6,scale=1280:720:flags=neighbor','-an','-c:v','libx264','-threads','3',
      '-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','-y',out],{input:Buffer.concat(clips)});
    console.log(out);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
