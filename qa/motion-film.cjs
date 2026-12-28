// node qa/motion-film.cjs [--root 旧版目录] [--profile C1.json] [--out 对照.png]
// node qa/motion-film.cjs --live origin/main --out 广州.png js/game.js js/render.js ...
// 只发同源 GET / HEAD。分镜从真实比赛逐拍取样，在游戏的像素画布上固定机位，未重绘骨骼。
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
const arg=k=>process.argv.includes(k) && process.argv[process.argv.indexOf(k)+1];
async function main(){
  const live=arg('--live'), profile=arg('--profile'), out=arg('--out'), errors=[], assets=new Map();
  const {startServer}=await import('../tencent/server.mjs');
  const server=!live && await startServer({host:'127.0.0.1',port:0,staticDir:path.resolve(arg('--root')||path.join(__dirname,'..')),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const origin=live?'https://106.52.182.254':'http://127.0.0.1:'+server.port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:'block'});
    await page.route('**/*',route=>{
      const r=route.request();
      return new URL(r.url()).origin===origin && ['GET','HEAD'].includes(r.method())?route.continue():route.abort();
    });
    await page.routeWebSocket('**/*',ws=>ws.close());
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('response',r=>assets.set(new URL(r.url()).pathname.slice(1),r));
    await page.goto(origin+'/?form=0&opening=0&motion='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.PH?.game?.t5 && PH.CS.S.ready);
    await page.locator('#front-solo').waitFor({state:'visible'});
    if(profile && !live) await page.evaluate(data=>PH.TUNE.load(data),JSON.parse(fs.readFileSync(profile,'utf8')));
    if(live){
      assert.equal(await page.evaluate(()=>new URL(PH.CS.api('/api/health'),location.href).origin),origin);
      for(const f of process.argv.filter(x=>/^js\/.+\.js$/.test(x))){
        const body=await assets.get(f)?.body();
        assert(body && body.equals(execFileSync('git',['show',live+':'+f],{maxBuffer:16*1024*1024})),f);
        console.log('MATCH',f,body.length);
      }
    }
    if(arg('--detail') || !arg('--root')){
      await page.evaluate(()=>PH.playerDetail.show(PH.game.ARCH.curry,0,'选人',document.getElementById('front-solo')));
      await page.locator('#pd-tab-moves').click();
      const guide=page.locator('#pd-control');
      if(!arg('--root')){
        await guide.locator('summary').click();
        const n=await guide.locator('p').count();
        assert.equal(n,await page.evaluate(()=>{const a=PH.game.ARCH.curry;return PH.game.moveSet({arch:a,r:a}).pk.control.length;}));
        assert((await guide.innerText()).includes('行进胯下'));
        assert((await page.locator('.pd-pack').first().innerText()).includes('长刻度送球'));
        if(process.argv.includes('--new')){
          const pairs=page.locator('#pd-pairs'),extra=page.locator('#pd-situations');
          await pairs.locator('summary').click();
          assert.equal(await pairs.locator('p').count(),13);
          const windowMs = await page.evaluate(()=>Math.round(PH.game.pairWindow()*1000));
          assert(windowMs>=350 && (await pairs.innerText()).includes(windowMs + ' 毫秒'));
          assert((await pairs.innerText()).includes('右 → 前 → 左'));
          await extra.locator('summary').click();
          assert((await extra.innerText()).includes('提膝前送'));
          assert((await extra.innerText()).includes('空中换手挑篮'));
          console.log('出招表',await pairs.locator('summary').innerText());
        }
        if(process.argv.includes('--expanded')){
          const passStyles = new Set();
          for(const key of ['curry','giannis','maxey','y2026PHI_maxey','shaq','kyrie']){
            if(key!=='curry'){
              await page.keyboard.press('Escape');
              await page.evaluate(k=>PH.playerDetail.show(PH.game.ARCH[k],0,'选人',document.getElementById('front-solo')),key);
              await page.locator('#pd-tab-moves').click();
            }
            const expected=await page.evaluate(k=>{
              const g=PH.game,a=g.ARCH[k],r=g.personalFinishes(a);
              return {shot:g.personalShot(a).id,moving:g.movingShots(a),handles:g.personalHandles(a),
                grace:Math.round(PH.AirPass.profile(a).grace*1000),
                lays:r.filter(x=>x.type==='layup'),dunks:r.filter(x=>x.type==='dunk')};
            },key);
            assert.equal(await page.locator('.pd-personal').getAttribute('data-shot'),expected.shot);
            const pack=page.locator('.pd-pack').filter({hasText:'假投真传'});
            assert.equal(await pack.locator('span').innerText(),'传球包');
            const style=await pack.locator('b').innerText();
            assert.match(style,/^[\u4e00-\u9fff]{2,6}$/);
            passStyles.add(style);
            assert((await pack.locator('p').innerText()).includes(expected.grace+' 毫秒'));
            for(const id of ['moving','handles','lays','dunks']){
              const ui=page.locator('#pd-'+id);
              const rows=expected[id];
              if(!rows.length){assert.equal(await ui.count(),0);continue;}
              await ui.locator('summary').click();
              assert.deepEqual(await ui.locator('[data-route]').evaluateAll(ns=>ns.map(n=>n.dataset.route)),rows.map(x=>x.id));
              assert((await ui.innerText()).includes(rows.at(-1).trigger));
              await ui.locator('summary').click();
            }
            console.log('PASS 个人动作',key,expected.shot,expected.moving.length,expected.handles.length,expected.lays.length,expected.dunks.length);
          }
          assert(passStyles.size>1,'传球包名称随出球节奏变化');
          await page.locator('#pd-moving summary').click();
          await page.locator('.pd-personal').evaluate(el=>el.scrollIntoView({block:'start'}));
        }else await (process.argv.includes('--new')?page.locator('#pd-pairs'):guide).evaluate(el=>el.scrollIntoView({block:'center'}));
      }
      if(arg('--detail'))await page.screenshot({path:arg('--detail'),animations:'disabled'});
      await page.keyboard.press('Escape');
    }
    for(const f of ['spin-footwork','motion-release']) await page.addScriptTag({path:path.join(__dirname,f+'.cjs')});
    if (process.argv.includes('--new')) {
      for(const f of ['new-moves','new-shots','new-finishes']) await page.addScriptTag({path:path.join(__dirname,f+'.cjs')});
      const checked=await page.evaluate(()=>{
        const log=[];
        for(const [id,keys] of Object.entries(PairReview.rows)){
          const {p,tick}=PairReview.trial(PH,keys);
          const a=p.action;
          for(let i=0;i<130 && a && p.action===a;i++) tick(false);
          if(a?.cb!==id || a.handleHits!==2 || p.hand!==a.h0) throw Error(id+' 连招或收手失败');
          log.push(id);
        }
        for(const key of Object.keys(NewShots.cases)){
          const {a,done}=NewShots.play(PH,key);
          if(a?.shotVariant!==key || done<0)throw Error(key+' 接投或急停失败');
          log.push(key);
        }
        PH.T3.stop();
        for(const key of ['switch','halo','behind']){
          const {step}=NewFinishes.scene(PH,key);
          let f;
          while((f=step()) && !f.done) {}
          if(f?.a.finishMove!==key)throw Error(key+' 篮下出手失败');
          log.push(key);
        }
        return log;
      });
      assert.equal(checked.length,19);
      console.log('PASS',checked.join(' '));
    }
    const result=await page.evaluate(data=>{
      const r=PH.render,g=PH.game,G=g.G,dt=1/120;
      const sheet=document.createElement('canvas'), w=168,h=255, x0=166, top=61;
      sheet.width=x0+w*6+14; sheet.height=top+h*5+10;
      const ctx=sheet.getContext('2d');
      const fill=(x,y,W,H,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,W,H);};
      const label=(text,x,y,size=14,color='#9badc1',bold=500)=>{
        ctx.fillStyle=color;ctx.font=bold+' '+size+'px "Microsoft YaHei",sans-serif';ctx.fillText(text,x,y);
      };
      fill(0,0,sheet.width,sheet.height,'#0c1522');
      label('PIXEL HOOPS',19,37,19,'#60dfc5',800);
      label('动作逐帧对照',x0+7,37,20,'#f3f8ff',700);
      label('120 Hz     /     '+(data?'C1':PH.CS.cur().name),sheet.width-148,36,14);
      const row=(i,name,what)=>{
        const y=top+h*i;
        fill(0,y,x0,h-6,i%2?'#172638':'#121e2e');
        fill(x0,y,sheet.width-x0-14,h-6,i%2?'#c6d3df':'#dce6ec');
        label('0'+(i+1),20,y+37,15,'#60dfc5',700);
        label(name,20,y+96,18,'#f3f8ff',700);
        label(what,20,y+124,14);
      };
      r.resize(520,460);
      const trace=[];
      function snap(i,j,p,b,ms,view){
        const c=r.getCtx(),cam=r.cam;
        c.clearRect(0,0,r.W,r.H);
        r.setCam({height:1.05,dist:6,zoom:.74,push:0});
        const theta=-Math.PI/2-p.face+view;
        cam.yaw=theta;cam.ca=Math.cos(theta);cam.sa=Math.sin(theta);
        cam.x=p.x-5.6*cam.sa;cam.y=p.y-5.6*cam.ca;cam.oy=0;
        const base=r.proj(p.x,p.y,0),behind=b && r.proj(b.x,b.y,b.z).d>base.d;
        if(behind)r.drawBall(b);
        const {head,k}=r.drawPlayer(p,{});
        if(b && !behind)r.drawBall(b);
        r.drawMeter(p,head);
        const dx=x0+j*w,dy=top+i*h;
        const floor=i<2?158:208;
        fill(dx,dy+floor,w-5,1,'#96abbc');
        ctx.drawImage(c.canvas,Math.round(base.x)-w/2,Math.round(base.y)-floor,w-5,floor+13,dx,dy,w-5,floor+13);
        label(Math.round(ms)+' ms',dx+57,dy+235,13,'#334a61');
        const z=Object.values(k).flat().filter(v=>typeof v==='number');
        if(!z.length || !z.every(Number.isFinite))throw Error('invalid rig '+i+'/'+j);
        trace.push([i,j,p.anim,p.action?.kind||p.action?.load||'',Math.round(ms),Math.round((b?.z||0)*100)]);
      }
      row(0,'赫伯·琼斯','右移与急停');
      g.newGame({mode:'2p',arch0:'curry',arch1:'herb',replay:false});g.introEnd();g.t5.checkStep(2);
      Object.assign(G,{phase:'live',off:0,time:30,shotClock:20,needClear:false,chk:null,freeze:0});
      const [a,d]=G.players;
      for(const p of [a,d])Object.assign(p,{x:0,y:p===a?8.5:6,z:0,face:p===a?-Math.PI/2:Math.PI/2,hasBall:p===a,vx:0,vy:0,vz:0,speed:0,stam:100,stun:0,action:null,gotT:28});
      Object.assign(G.ball,{state:'held',holder:a.id,x:.1,y:8.5,z:1,dead:false,noPick:0,wasShot:false,cT:0});
      for(let n=1;n<=102;n++){
        d.x=0;d.y=6;d.face=Math.PI/2;
        g.tick(dt,q=>({...g.t5.zeroInp(),mx:q===d && n<64?.55:0}));
        const j=[1,16,31,48,70,102].indexOf(n);
        if(j>=0){
          if(d.pose.passHands)throw Error('check ball retained');
          snap(0,j,d,null,n*1000*dt,.20);
        }
      }
      row(1,'库里','胯下换手');
      const {p,start,tick}=SpinReview.stage(PH,'curry',{dt,hand:1,stick:-90,gap:4,angle:0});
      const move=start();
      let j=0;
      for(let n=0;n<180 && p.action===move;n++){
        if(move.t/move.T>=[0,.18,.36,.52,.72,.95][j])snap(1,j++,p,G.ball,move.t*1000,.32);
        tick(false);
      }
      const shots=[];
      for(const [i,key,name,kind] of [[2,'curry','库里','set'],[3,'durant','杜兰特','set'],[4,'giannis','字母哥','lay']]){
        row(i,name,kind==='lay'?'篮下终结':'原地跳投');
        let j=0;
        const result=MotionRelease.trial(PH,SpinReview.stage,key,kind,120,5,({p,b,u,a,n,done})=>{
          if((j<4 && u>=[.1,.4,.68,.9][j]) || j===4 && done!=null || j===5 && done!=null && n-done>=10)
            snap(i,j++,p,b,n*1000*dt,.88);
        });
        if(!result.released)throw Error('missing release '+key);
        shots.push([key,result.style,result.ideal,result.height,result.max]);
      }
      return {trace,shots,profile:data ? 'C1' : PH.CS.cur().name,url:sheet.toDataURL()};
    },Boolean(profile && !live));
    if(out)fs.writeFileSync(out,Buffer.from(result.url.split(',')[1],'base64'));
    console.log(result.profile,result.shots,result.trace.filter(t=>t[1]===1));
    assert.equal(result.trace.length,30);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();if(server)await server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
