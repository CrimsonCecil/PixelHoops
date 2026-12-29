// node qa/jumper-landing-film.cjs --out 目录 [--root 旧版目录] [--before 旧图目录] [--profile C1.json]
// --before 加 --reel 调用本机 ffmpeg，生成同一时间轴的两组机位，先原速后 1/4 速。
// 广州只读复测：--live origin/main。只允许同源 GET / HEAD，校验浏览器真正加载的脚本。
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
const opt=name=>process.argv.includes(name) ? process.argv[process.argv.indexOf(name)+1] : null;

const cases=[
  ['curry','curry','set',0,'定点跳投'],
  ['shaq','shaq','set',0,'定点跳投'],
  ['sga','sga','pullup',0,'向前急停'],
  ['durant','durant','fade',0,'后仰跳投'],
  ['luka-left','luka','drift',-1,'向左横漂'],
  ['luka-right','luka','drift',1,'向右横漂'],
];

function film({id,key,kind,mx,move}){
  const r=PH.render,hz=120,dt=1/hz,first=-28,count=120,marks=[-24,-6,0,5,10,16,24,36,55,84];
  // 先测物理触地帧和球场坐标，再以相同种子重走输入。镜头不跟随球员或骨架。
  function play(sample){
    const {p,d,G,tick}=SpinReview.stage(PH,key,{angle:0,dt,gap:5});
    const pull=kind==='pullup',fade=kind==='fade';
    p.y=r.HOOP.y-(pull?7.1:fade?4.62:5.4);
    d.x=5;
    Object.assign(G.ball,PH.game.t5.catchPt(p));
    if(pull) for(let i=0;i<hz && p.speed<4.2;i++) tick(false,0,{my:1});
    let a,lift,release,land,anchor;
    for(let n=1;n<=hz*3;n++){
      // 推杆选投篮方式后松杆，固定稍晚松手，避免进球庆祝截断最后的回稳。
      tick(false,0,{mx:a?0:mx,my:!a&&fade?-1:0,a1:!a||a.t+dt<a.ideal+.055});
      if(!a && p.action?.type==='shot') a=p.action;
      if(!lift && a && p.z>0) lift=n;
      if(!release && a?.released) release=n;
      if(!land && lift && p.z<=0){ land=n; anchor=[p.x,p.y]; }
      if(sample) sample(n,p,G.ball,!release||n===release);
      if(land && (!sample || n>=land+first+count-1)) break;
    }
    if(a?.v!==kind || !(lift<release && release<land)) throw Error(id+' 未复现指定投篮');
    return {lift,release,land,anchor,name:p.arch.name};
  }
  const timing=play(),[x,y]=timing.anchor;
  // 侧面略偏转，让远侧鞋尖也可见。横漂方向按球员自身左右标注。
  const w=178,h=344,floor=h-34,views=[-Math.PI/2-.25,-Math.PI+.34];
  const atlas=document.createElement('canvas');
  atlas.width=12*w;atlas.height=count/12*h*2;
  const out=atlas.getContext('2d',{willReadFrequently:true});
  r.resize(560,560);
  r.setCam({height:1.25,dist:10,zoom:2.24,push:0});
  const c=r.getCtx(),cam=r.cam,trace=[];
  const again=play((n,p,b,showBall)=>{
    const i=n-timing.land-first;
    if(i<0 || i>=count) return;
    for(const [v,yaw] of views.entries()){
      c.clearRect(0,0,r.W,r.H);
      cam.yaw=yaw;cam.ca=Math.cos(yaw);cam.sa=Math.sin(yaw);
      cam.x=x-10*cam.sa;cam.y=y-10*cam.ca;cam.oy=0;
      const origin=r.proj(x,y,0);
      const behind=showBall && r.proj(b.x,b.y,b.z).d>r.proj(p.x,p.y,0).d;
      if(behind) r.drawBall(b);
      const {k}=r.drawPlayer(p,{});
      if(showBall && !behind) r.drawBall(b);
      out.drawImage(c.canvas,Math.round(origin.x)-w/2,Math.round(origin.y)-floor,w,h,i%12*w,(Math.floor(i/12)*2+v)*h,w,h);
      if(!v){
        const row=[n,n-timing.land,p.x,p.y,p.z,...k.pelvis,...k.footL,...k.footR,...k.toeL,...k.toeR];
        if(!row.every(Number.isFinite)) throw Error(id+' 非有限坐标 '+n);
        trace.push(row.map(t=>+t.toFixed(5)));
      }
    }
  });
  if(JSON.stringify(again)!==JSON.stringify(timing)||trace.length!==count) throw Error(id+' 两次回放不同步');
  // 每个相机、每个原始帧都检查透明外沿，包括鞋跟、脚尖、指尖及出手前的球。
  const pixels=out.getImageData(0,0,atlas.width,atlas.height).data;
  for(let i=0;i<count;i++) for(let v=0;v<2;v++){
    const offset=i%12*w+(2*Math.floor(i/12)+v)*h*atlas.width;
    const check=(x,y)=>{
      if(pixels[4*(offset+y*atlas.width+x)+3]) throw Error(id+' 画面裁切 '+(i+first)+' 帧 '+x+','+y);
    };
    for(let x=0;x<w;x++){ check(x,0);check(x,h-1); }
    for(let y=0;y<h;y++){ check(0,y);check(w-1,y); }
  }
  const columns=['frame','sinceLand',...['root','pelvis','footL','footR','toeL','toeR'].flatMap(j=>['X','Y','Z'].map(k=>j+k+'_m'))];
  return {report:{id,key,kind,mx,move,...timing,hz,w,h,floor,first,count,marks,columns,trace},atlas:atlas.toDataURL()};
}

async function compose({report,images,reel}){
  const {name,move,hz,w,h,floor,marks,first,count}=report;
  const rows=await Promise.all(images.map(async src=>{
    const im=new Image();im.src=src;await im.decode();return im;
  }));
  const cv=document.createElement('canvas'),ctx=cv.getContext('2d'),tiles=[];
  const bg='#101e2e',light='#eff6ff',muted='#b2c6dd',teal='#76ebce',accent='#ffd38b';
  const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
  const text=(s,x,y,size,c,align='left')=>{
    ctx.font='bold '+size+'px "Microsoft YaHei",sans-serif';ctx.fillStyle=c;ctx.textAlign=align;ctx.fillText(s,x,y);
  };
  const time=t=>t===0?'触地':(t>0?'+':'−')+Math.round(Math.abs(t)*1000/hz)+' ms';
  const viewLabel=['侧面','斜前'];
  function frame(x,y,t,view,im){
    const i=t-first;
    fill(x,y,w,h,'#e6edf3');fill(x,y+floor,w,h-floor,'#cfdae4');fill(x,y+floor,w,1,'#8096ac');
    for(let j=-3;j<=3;j++) fill(x+w/2+22*j-1,y+floor,2,j?5:13,j?'#95a9bb':'#486c88');
    ctx.drawImage(im,i%12*w,(2*Math.floor(i/12)+view)*h,w,h,x,y,w,h);
  }
  const top=80,left=115,gap=4;
  cv.width=left+(w+gap)*marks.length+12;cv.height=top+(h+gap)*2*rows.length+30;
  fill(0,0,cv.width,cv.height,bg);
  text('PIXEL HOOPS',15,31,14,teal);
  text(name+'　'+move,left+40,33,23,light);
  text('固定机位　/　120 Hz　/　以触地为零点',cv.width-19,32,16,muted,'right');
  marks.forEach((t,j)=>text(time(t),left+j*(w+gap)+w/2,66,17,t?light:accent,'center'));
  for(const [i,im] of rows.entries()){
    for(let v=0;v<2;v++){
      const y=top+(v*rows.length+i)*(h+gap);
      text(viewLabel[v],18,y+h*.46,22,light);
      text(rows.length===1?'实测':i?'优化后':'优化前',18,y+h*.46+29,16,rows.length===2&&!i?muted:teal);
      marks.forEach((t,j)=>frame(left+j*(w+gap),y,t,v,im));
    }
  }
  text('地面长刻度标记触地时球员中心位置　·　离手后只显示投手',left,cv.height-11,14,muted);
  const sheet=cv.toDataURL();
  if(reel){
    // 每秒 30 帧。先每 4 帧取 1 帧，再逐帧重播同一秒，按 5 × 6 排列交给 ffmpeg。
    const W=768,H=432;
    cv.width=5*W;cv.height=6*H;
    for(let i=0;i<count/4+count;i++){
      const normal=i<count/4,t=first+(normal?i*4:i-count/4);
      ctx.setTransform(1,0,0,1,(i%5)*W,Math.floor(i%30/5)*H);
      fill(0,0,W,H,bg);
      text(name+'　'+move,15,28,18,light);
      text('触地'+(t?'  '+time(t):'  0 ms'),W/2,28,16,accent,'center');
      text(normal?'原速':'1/4 速',W-16,28,16,teal,'right');
      for(let j=0;j<4;j++){
        const x=14+j*(w+5)+(j>1?13:0),v=j>>1,after=j%2;
        frame(x,46,t,v,rows[after]);
        text(viewLabel[v]+'  ·  '+(after?'优化后':'优化前'),x+w/2,H-15,15,after?teal:muted,'center');
      }
      if(i%30===29) tiles.push(cv.toDataURL());
    }
  }
  return {sheet,tiles};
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
    await page.goto(origin+'/?opening=0&form=0&landing='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.PH?.game?.t5 && PH.CS.S.ready && PH.game.G.players.length>=2);
    if(live){
      assert.equal(await page.evaluate(()=>new URL(PH.CS.api('/api/health'),location.href).origin),origin);
      const state=await page.evaluate(()=>({online:PH.CS.S.online,cur:PH.CS.S.cur,def:PH.CS.S.def}));
      assert(state.online && state.cur===state.def,'线上默认配置未就绪');
      console.log('广州浏览器读取默认配置',state.cur);
      for(const f of ['js/game.js','js/render.js','js/team3.js','js/team5.js','js/render5.js']){
        const body=await assets.get(f)?.body();
        assert(body && body.equals(execFileSync('git',['show',live+':'+f],{maxBuffer:16*1024*1024})),f+' 与目标提交不符');
      }
    }
    await page.evaluate(()=>window.advanceTime(0));
    if(profile) await page.evaluate(data=>PH.TUNE.load(data),JSON.parse(fs.readFileSync(profile,'utf8')));
    await page.addScriptTag({path:path.join(__dirname,'spin-footwork.cjs')});
    for(const [id,key,kind,mx,move] of cases){
      const {report,atlas}=await page.evaluate(film,{id,key,kind,mx,move});
      const base=path.join(dir,id),images=[atlas];
      if(before){
        const prev=path.join(before,id);
        const ref=JSON.parse(fs.readFileSync(prev+'.json','utf8'));
        for(const f of ['id','key','kind','mx','hz','lift','release','land','w','h','floor','anchor','marks','first','count']){
          assert.deepEqual(report[f],ref[f],id+' '+f+' 不一致，请确认两版输入和配置相同');
        }
        images.unshift('data:image/png;base64,'+fs.readFileSync(prev+'-atlas.png','base64'));
      }
      const {sheet,tiles}=await page.evaluate(compose,{report,images,reel});
      clips.push(...tiles.map(decode));
      fs.writeFileSync(base+'.json',JSON.stringify(report));
      fs.writeFileSync(base+'-atlas.png',decode(atlas));
      fs.writeFileSync(base+'.png',decode(sheet));
      console.log(id,report.lift,report.release,report.land,base+'.png');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();if(server)await server.close();}
  if(reel) {
    const out=path.join(dir,'jumper-landing.mp4');
    execFileSync('ffmpeg',['-v','error','-threads','2','-framerate','1','-f','image2pipe','-c:v','png','-i','pipe:0',
      '-filter_threads','2','-vf','untile=5x6,scale=1536:864:flags=neighbor','-an','-c:v','libx264','-threads','3',
      '-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','-y',out],{input:Buffer.concat(clips)});
    console.log(out);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
