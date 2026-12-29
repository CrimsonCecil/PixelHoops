// node qa/jumper-follow-film.cjs --out 目录 [--root 旧版目录] [--before 旧图目录] [--profile C1.json] [--case 场景]
// --before 加 --reel 调用本机 ffmpeg，生成同一时间轴的两组机位，先原速后 1/4 速。
// 广州只读复测：--live origin/main。只允许同源 GET / HEAD，校验浏览器真正加载的脚本。
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
const opt=name=>process.argv.includes(name) ? process.argv[process.argv.indexOf(name)+1] : null;

// 从按键记录重走整个三对三回合。除初始站位外，速度、接触和触地后的移动都由游戏引擎决定。
const cases=[
  {id:'curry',key:'curry',kind:'set',move:'原地定点'},
  {id:'sga-step',key:'sga',kind:'pullup',run:48,fga:3,move:'冲刺急停'},
  {id:'sga',key:'sga',kind:'pullup',run:48,move:'冲刺急停'},
  {id:'luka-left',key:'luka',kind:'drift',mx:-1,run:36,move:'向左横漂'},
  {id:'durant',key:'durant',kind:'fade',run:16,move:'退步后仰'},
  {id:'kyrie',key:'kyrie',kind:'set',seed:7,foul:false,move:'打手未吹'},
  {id:'kyrie-foul',key:'kyrie',kind:'set',seed:1844587,foul:true,move:'打手犯规'},
];

function film({setup,reference}){
  const {id,key,kind,run=0,mx=0,seed}=setup;
  const r=PH.render,hz=120,dt=1/hz,first=seed?-52:-32,count=240;
  const marks=seed?[-45,0,18,41,67,88,112,140,168]:[-28,0,14,32,53,77,101,128,155];
  // 与 jump-foul-contact 相同的欧文对布克。保留完整队伍与随机种子，让裁判按游戏规则判罚。
  function contest(){
    const {game,T3}=PH,{G}=game;
    T3.stop();game.seed(seed);
    const slots=[key,'tatum','queta','edwards','booker','gobert'].map(arch=>({arch,role:'human'}));
    T3.start({slots,local:0,replay:false,target:999,fouls:true});
    Object.assign(T3.T,{acquired:9,nextPick:Infinity,defTeam:1,switchAt:Infinity});
    Object.assign(G,{time:10,phase:'live',intro:null,off:0,needClear:false,shotClock:18,
      clearOk:null,tape:null,chk:null,illId:-1,foulDrought:0});
    G.vopt.replay=false;
    const p=G.players[0],d=G.players[4];
    for(const q of G.players) Object.assign(q,{x:q.id%2?6:-6,y:3+2*Math.floor(q.id/2),hasBall:q===p,
      stam:100,action:null,vx:0,vy:0,vz:0,z:0,speed:0,stun:0,cd:0,stance:false});
    Object.assign(p,{x:0,y:r.HOOP.y-7.1,face:Math.PI/2,gotT:8});
    Object.assign(d,{x:-.05,y:p.y+.9,face:Math.atan2(-.9,.05),stance:true});
    Object.assign(G.ball,{state:'held',holder:p.id,lastTouch:p.id,x:0,y:p.y,z:1.05,dead:false});
    return {p,d,G};
  }
  function play(sample){
    const {p,d,G}=seed?contest():SpinReview.stage(PH,key,{angle:0,dt,gap:5});
    const z=PH.game.t5.zeroInp();
    const tick=(input,defense)=>PH.T3.tick(dt,{0:{...z,...input},[d.id]:{...z,...defense}});
    const pull=kind==='pullup',fade=kind==='fade';
    if(!seed){
      p.y=r.HOOP.y-(pull?8.8:fade?4.62:5.4);
      d.x=5;
      Object.assign(G.ball,PH.game.t5.catchPt(p));
      for(let i=0;i<run;i++) tick({mx,my:pull?1:fade?-1:0,sprint:true});
    }
    if(setup.fga) G.stats[p.id].fga=setup.fga;
    const entry=[p.vx,p.vy];
    let a,lift,release,land,touch,impact,preTouch,velocity,landing;
    for(let n=1;n<=hz*3;n++){
      // 起手选方向后立即松杆。后续没有任何代跑输入。
      const jump=!!a&&!a.released&&a.ideal-a.t<.1;
      if(seed) tick({a1:!a||!a.released&&a.t+1.5*dt<a.ideal},{a1:jump,a3:!jump});
      else tick({mx:a?0:mx,my:!a&&fade?-1:0,a1:!a||a.t+dt<a.ideal+.055});
      if(!a&&p.action?.type==='shot') a=p.action;
      if(!lift&&a&&p.z>0) lift=n;
      if(!release&&a?.released) release=n;
      if(lift&&!land){
        if(seed&&!impact&&a.shotTouches?.[d.id]?.side==='R') impact=n;
        if(p.z>0) preTouch=[p.x,p.y,p.z];
        else {
          land=n;touch=[p.x,p.y];velocity=[p.vx,p.vy];landing=p.pose.shotLand;
        }
      }
      if(sample) sample(n,p,d,G.ball,!release||n===release,G.phase);
      if(land&&(!sample||n>=land+first+count-1)) break;
    }
    if(a?.v!==kind||!(lift<release&&release<land)||seed&&(!impact||!!a?.shootingFoul!==setup.foul)) throw Error(id+' 未复现指定场景');
    return {lift,release,land,touch,impact,preTouch,entry,velocity,landing,name:p.arch.name};
  }
  const timing=play(),anchor=reference||timing.touch,[x,y]=anchor;
  // 统一基线触地坐标和相机。两版触地后既不对齐跟拍，也不强求运动轨迹相同。
  const w=366,h=312,floor=h-36,views=[-Math.PI/2-.24,-Math.PI+.36];
  const atlas=document.createElement('canvas');
  atlas.width=16*w;atlas.height=count/16*h*2;
  const out=atlas.getContext('2d',{willReadFrequently:true});
  r.resize(600,600);
  r.setCam({height:1.3,dist:10,zoom:seed?1.87:kind==='fade'?1.98:1.90,push:0});
  const c=r.getCtx(),cam=r.cam,trace=[];
  let rangeCm=0,scale,lastLand,end;
  const again=play((n,p,d,b,showBall,phase)=>{
    const i=n-timing.land-first;
    if(i<0 || i>=count) return;
    // 罚球重新布阵是下一场景，固定收势的最后一帧，避免把切场当作后摇位移。
    if(phase==='ft') {
      end??=i;
      const j=end-1;
      out.drawImage(atlas,j%16*w,Math.floor(j/16)*2*h,w,h*2,i%16*w,Math.floor(i/16)*2*h,w,h*2);
      trace.push([n,n-timing.land,...trace[j].slice(2)]);
      return;
    }
    if(p.pose.shotLand) lastLand=n-timing.land;
    for(const [v,yaw] of views.entries()){
      c.clearRect(0,0,r.W,r.H);
      cam.yaw=yaw;cam.ca=Math.cos(yaw);cam.sa=Math.sin(yaw);
      cam.x=x-10*cam.sa;cam.y=y-10*cam.ca;cam.oy=0;
      const origin=r.proj(x,y,0);
      scale=origin.s;
      // 对抗镜头淡化防守人并置于投手后方，让双脚与触地手清楚可见。
      if(seed){
        r.drawPlayer(d,{});
        c.save();c.globalCompositeOperation='destination-in';c.fillStyle='rgba(0,0,0,.48)';
        c.fillRect(0,0,r.W,r.H);c.restore();
      }
      const behind=showBall&&r.proj(b.x,b.y,b.z).d>r.proj(p.x,p.y,0).d;
      if(behind) r.drawBall(b);
      const {k}=r.drawPlayer(p,{});
      if(showBall&&!behind) r.drawBall(b);
      out.drawImage(c.canvas,Math.round(origin.x)-w/2,Math.round(origin.y)-floor,w,h,i%16*w,(Math.floor(i/16)*2+v)*h,w,h);
      if(!v){
        const row=[n,n-timing.land,p.x,p.y,p.z,...k.pelvis,...k.footL,...k.footR,...k.toeL,...k.toeR,...k.handL,...k.handR];
        if(!row.every(Number.isFinite)) throw Error(id+' 非有限坐标 '+n);
        trace.push(row.map(t=>+t.toFixed(5)));
        if(n>=timing.land) rangeCm=Math.max(rangeCm,Math.round(100*Math.hypot(p.x-timing.touch[0],p.y-timing.touch[1])));
      }
    }
  });
  if(JSON.stringify(again)!==JSON.stringify(timing)||trace.length!==count) throw Error(id+' 两次回放不同步');
  // 每个相机、每个原始帧都检查透明外沿，包括鞋跟、脚尖、指尖及出手前的球。
  const pixels=out.getImageData(0,0,atlas.width,atlas.height).data;
  for(let i=0;i<count;i++) for(let v=0;v<2;v++){
    const offset=i%16*w+(2*Math.floor(i/16)+v)*h*atlas.width;
    const check=(x,y)=>{
      if(pixels[4*(offset+y*atlas.width+x)+3]) throw Error(id+' 画面裁切 '+(i+first)+' 帧 '+x+','+y);
    };
    for(let x=0;x<w;x++){ check(x,0);check(x,h-1); }
    for(let y=0;y<h;y++){ check(0,y);check(w-1,y); }
  }
  const columns=['frame','sinceLand',...['root','pelvis','footL','footR','toeL','toeR','handL','handR'].flatMap(j=>['X','Y','Z'].map(k=>j+k+'_m'))];
  return {report:{setup,...timing,views,anchor,scale,rangeCm,lastLand,end,hz,w,h,floor,first,count,marks,columns,trace},atlas:atlas.toDataURL()};
}

async function compose({report,images,reel}){
  const {name,setup:{move,seed},hz,w,h,floor,marks,first,count,scale}=report;
  const style={step:'一步',stride:report.landing?.extra?'连续跨步':'两步',stagger:'踉跄',fall:'倒地'}[report.landing?.follow];
  const title=name+'　'+move+(style?' · '+style:'');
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
    const line=y+floor,center=x+w/2;
    fill(x,y,w,h,'#e6edf3');fill(x,line-15,w,h-floor+15,'#d5e1e9');
    fill(x,line,w,1,'#8096ac');
    const steps=Math.floor((w/2-4)*4/scale);
    for(let j=-steps;j<=steps;j++){
      const pos=center+Math.round(j*scale/4);
      fill(pos-1,line,2,j%4?5:10,j?'#95a9bb':'#486c88');
      if(!(j%4)) text(Math.abs(j/4)+' m',pos,line+25,11,j?'#667f95':'#244861','center');
    }
    ctx.drawImage(im,i%16*w,(2*Math.floor(i/16)+view)*h,w,h,x,y,w,h);
    if(i>=report.end) text('转罚球前定格',x+10,y+22,13,'#425f79');
  }
  const top=80,left=115,gap=4;
  cv.width=left+(w+gap)*marks.length+12;cv.height=top+(h+gap)*2*rows.length+30;
  fill(0,0,cv.width,cv.height,bg);
  text('PIXEL HOOPS',15,31,14,teal);
  text(title,left+40,33,23,light);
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
  text('地面每格 25 厘米，零点为优化前触地位置　·　离手后隐藏篮球',left,cv.height-11,14,muted);
  const sheet=cv.toDataURL();
  if(reel){
    // 原速按 4:1 采样，慢放保留每个物理帧。每张图 15 帧，交由 ffmpeg 每秒解两张。
    const W=840,H=720;
    cv.width=5*W;cv.height=3*H;
    for(let i=0;i<count/4+count;i++){
      const normal=i<count/4,t=first+(normal?i*4:i-count/4);
      ctx.setTransform(1,0,0,1,(i%5)*W,Math.floor(i%15/5)*H);
      fill(0,0,W,H,bg);
      text(title,15,24,18,light);
      text('触地'+(t?'  '+time(t):'  0 ms'),W/2,24,16,accent,'center');
      text(normal?'原速':'1/4 速',W-16,24,16,teal,'right');
      for(let v=0;v<2;v++){
        const y=65+v*(h+8);
        text(viewLabel[v],40,y+h/2,16,light,'center');
        for(let j=0;j<2;j++){
          const x=80+j*(w+10);
          if(!v) text(j?'优化后':'优化前',x+w/2,53,16,j?teal:muted,'center');
          frame(x,y,t,v,rows[j]);
        }
      }
      text('固定机位　·　每格 25 厘米'+(seed?'　·　防守人半透明':''),W/2,H-7,12,muted,'center');
      if(i%15===14) tiles.push(cv.toDataURL());
    }
  }
  return {sheet,tiles};
}

async function main(){
  const dir=opt('--out'),before=opt('--before'),root=opt('--root'),live=opt('--live'),profile=opt('--profile');
  const reel=process.argv.includes('--reel'),clips=[];
  const selected=cases.filter(({id})=>!opt('--case')||id===opt('--case'));
  assert(selected.length,'--case 可选 '+cases.map(s=>s.id).join(', '));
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
    await page.goto(origin+'/?opening=0&form=0&follow='+Date.now(),{waitUntil:'domcontentloaded'});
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
    for(const setup of selected){
      const {id}=setup;
      const prev=before&&path.join(before,id);
      const ref=prev&&JSON.parse(fs.readFileSync(prev+'.json','utf8'));
      const {report,atlas}=await page.evaluate(film,{setup,reference:ref?.anchor});
      const base=path.join(dir,id),images=[atlas];
      if(before){
        for(const f of ['setup','hz','lift','release','land','w','h','floor','marks','first','count','views','anchor','scale','preTouch','impact']){
          assert.deepEqual(report[f],ref[f],id+' '+f+' 不一致，请确认两版输入和配置相同');
        }
        images.unshift('data:image/png;base64,'+fs.readFileSync(prev+'-atlas.png','base64'));
      }
      if(ref) assert.equal(report.end,ref.end,id+' 罚球切场时间变化');
      const {sheet,tiles}=await page.evaluate(compose,{report,images,reel});
      clips.push(...tiles.map(decode));
      fs.writeFileSync(base+'.json',JSON.stringify(report));
      fs.writeFileSync(base+'-atlas.png',decode(atlas));
      fs.writeFileSync(base+'.png',decode(sheet));
      console.log(id,report.lift,report.release,report.land,report.landing?.follow||'set',report.rangeCm+' cm',base+'.png');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();if(server)await server.close();}
  if(reel) {
    const out=path.join(dir,'jumper-follow.mp4');
    execFileSync('ffmpeg',['-v','error','-threads','2','-framerate','2','-f','image2pipe','-c:v','png','-i','pipe:0',
      '-filter_threads','2','-vf','untile=5x3,scale=1680:1440:flags=neighbor','-an','-c:v','libx264','-threads','3',
      '-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','-y',out],{input:Buffer.concat(clips)});
    console.log(out);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
