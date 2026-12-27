// 只使用本地内存配置库，走实际的菜单、比赛、保存接口和刷新流程。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),dbFile:':memory:',selfApi:true,turnHost:'',turnSecret:''});
  const origin = 'http://127.0.0.1:' + server.port, errors = [], shots = process.env.PH_CAMERA_SHOTS;
  let browser;
  try {
    const ctxOpts = {viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'};
    browser = await chromium.launch({headless:true,...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});
    });
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const api=async (route, method='GET', body) => {
      const r=await ctx.request.fetch(origin+'/api/'+route,{method,data:body}); assert(r.ok(),route+': '+r.status()); return r.json();
    };
    const id='camqa', name='测试配置', base={camZoom:1.48,l1_rpCamZ:5,l1_rpCamMid:0.7,t3_cvHeight:9,t5_cam2kH:13,l1_stLow:19,
      t3_rpView:1,t3_rpBaseAng:-42,t3_rpBaseNear:19.2,t3_rpBaseLens:1.95,t5_rpLens:1.2,t5_rpLift:1.4};
    const data=async()=> (await api('profiles')).profiles.find(p=>p.id===id).data;
    await api('profiles/'+id,'PUT',{name,data:base}); await api('default','POST',{id});
    const page=await ctx.newPage(); page.setDefaultTimeout(7500); page.on('pageerror',e=>errors.push(e.message));
    const btn=k=>page.getByTestId(k);
    const shot=async tag=>{if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,tag+'.png')});}};
    const visit=async q=>{await page.goto(origin+'/'+q);await page.waitForFunction(()=>window.PH?.CS?.S.ready&&window.PH?.frontend&&!!window.advanceTime&&document.querySelector('#front-solo'));};
    const menu=async()=>{await page.locator('button[data-tool="set"]').click();await btn('btn-cam').click();};
    const mode=x=>btn('cam-mode-'+x).click(), tab=x=>btn('cam-tab-'+x).click(), key=x=>btn('cam-'+x);
    const set=async(k,v)=>key(k).fill(String(v));
    const val=k=>page.evaluate(k=>PH.TUNE.get(k),k);
    const save=async()=>{await btn('cam-save').click();await page.waitForFunction(()=>!PH.CS.S.busy && document.querySelector('#cam-save').classList.contains('saved'));};
    await visit('');
    if (await page.locator('#form-dialog').isVisible()) await page.locator('#form-done').click();
    await menu();
    const optics=prefix=>page.evaluate(p=>['Angle','Anchor','Distance','Height','Lens'].map(k=>+PH.TUNE.get(p+'_rp'+k).toFixed(8)),prefix);
    await mode('1v1');
    const target=id=>btn('cam-target-'+id);
    assert.equal(await target('self').getAttribute('aria-pressed'),'true','旧存档默认跟自己');
    await target('ball').click();assert.equal(await val('camTrackBall'),1);
    await btn('cam-reset').click();assert.equal(await val('camTrackBall'),0);
    await target('ball').click();
    await set('camZoom',2.1);await shot('menu-after');await tab('rp');
    assert.deepEqual(await optics('l1'),[28,0,11.2,7.5,1.6]);
    await set('l1_rpHeight',4);await set('l1_rpAngle',166);await set('l1_rpLens',1.75);await set('l1_rpCamMid',0.6);
    await mode('t3');assert.equal(await val('t3_rpCamZ'),5,'旧档保留原来的3V3回放高度');
    assert.deepEqual(await optics('t3'),[222,1,19.2,2,1.95]);assert(await btn('cam-save').isDisabled());
    assert.equal(await key('t3_rpView').count(),0);
    await set('t3_rpAngle',38);await set('t3_rpDistance',16);
    await key('t3_camReplayOn').click();
    await tab('play');assert.equal(await target('self').count(),0);await set('t3_cvLens',0.85); await mode('t5');assert(await btn('cam-save').isDisabled());
    await btn('cam-preset-broadcast').click();await set('t5_camBcH',8);await tab('rp');
    assert.equal(await key('t5_rpLens').inputValue(),'1.2');assert.equal(await key('t5_rpAngle').count(),0);
    await set('t5_rpLens',1.45);
    await mode('t3');await tab('play');
    // 模拟另一个客户端在相同云档中改了非镜头值，分区保存时应保留。
    await api('profiles/'+id,'PUT',{name,data:{...(await data()),l1_stLow:23}});
    await save();
    let db=await data();assert.equal(db.t3_cvLens,0.85);assert.equal(db.t3_camReplayOn,0);assert.equal(db.camZoom,1.48);assert.equal(db.l1_rpCamZ,5);
    assert.equal(db.camTrackBall,undefined);assert.equal(db.t5_camBc,undefined);assert.equal(db.t5_rpLens,1.2);assert.equal(db.l1_stLow,23);
    assert.equal(db.t3_rpAngle,38);assert.equal(db.l1_rpAngle,undefined);assert.equal(db.l1_rpHeight,undefined);
    assert.equal(await val('l1_stLow'),23,'未改过的非镜头值与云端同步，不产生本地假草稿');
    await mode('1v1');assert(!await btn('cam-save').isDisabled());await save();
    db=await data();assert.equal(db.l1_rpHeight,4);assert.equal(db.l1_rpCamZ,5);assert.equal(db.t3_rpCamZ,undefined);assert.equal(db.camZoom,2.1);
    assert.equal(db.l1_rpCamMid,0.6);assert.equal(db.t3_rpCamMid,0.7,'只展开确实需要解除继承的旧键');
    await mode('t5');await tab('rp');assert.equal(await key('t5_rpLens').inputValue(),'1.45');await save();
    const halfCourt=data=>Object.fromEntries(Object.entries(data).filter(([k])=>!k.startsWith('t5_')));
    assert.deepEqual(halfCourt(await data()),halfCourt(db),'保存 5V5 不改写 1V1 或 3V3 存档');
    await page.reload();await page.waitForFunction(()=>window.PH?.CS?.S.ready&&document.querySelector('#front-solo'));await menu();
    assert.equal(await val('camTrackBall'),1,'跟随目标单独存入 1V1 云档，刷新仍保留');
    const solo=[166,0,11.2,4,1.75], three=[38,1,16,2,1.95];
    assert.deepEqual(await optics('l1'),solo);assert.deepEqual(await optics('t3'),three);
    assert.equal(await page.evaluate(()=>PH.CS.dirty()),false);
    await mode('t5');await tab('play');assert.equal(await key('t5_camBcH').inputValue(),'8');
    await btn('cam-preset-2k').click();assert.equal(await key('t5_cam2kH').inputValue(),'13');
    await btn('cam-reset').click();assert.equal(await key('t5_cam2kH').inputValue(),'10');
    assert.equal(await val('t5_rpLens'),1.45);assert.equal(await val('camZoom'),2.1);assert.equal(await val('t3_cvLens'),0.85);
    await btn('cam-preset-broadcast').click();await set('t5_camBcH',8);await save();
    // 上面测试的参数各自进入实际比赛镜头，暂停菜单锁定模式。
    for(const [link,modeId,title] of [['duel','1v1','1V1'],['t3','t3','3V3'],['t5','t5','5V5']]) {
      await visit('?menu='+link);await btn('btn-start').click();
      await page.evaluate(()=>{if(PH.game.G.intro)PH.game.introEnd();advanceTime(1150);});
      assert.equal(await page.evaluate(()=>PH.game.replayFlow.enabled()),modeId!=='t3','自动回放开关属于本场模式');
      await page.keyboard.press('Escape');await btn('btn-cam').click();
      assert.equal(await page.locator('#campanel .thead b').textContent(),'镜头 · '+title);
      assert.equal(await page.locator('#cam-body [data-mode]').count(),0);
      assert.equal(await key(({ '1v1':'camZoom',t3:'t3_cvLens',t5:'t5_camBcH' })[modeId]).inputValue(),({'1v1':'2.1',t3:'0.85',t5:'8'})[modeId]);
      await page.evaluate(()=>advanceTime(16.667));
      const pose=()=>page.evaluate(()=>{const c=PH.render.cam;return [c.F,c.z,c.fy,c.fz,c.yaw];});
      const before=await pose();
      if(modeId==='1v1')assert.equal(before[0],840);
      if(modeId==='t3')assert.equal(before[0],340);
      if(modeId==='t5')assert.equal(before[1],12);
      // 外部调整另一模式的参数，也不能瞬间改写当前使用的投影对象。
      if(modeId!=='1v1') {
        await page.evaluate(()=>PH.TUNE.set('camZoom',1.05));assert.deepEqual(await pose(),before);
        await page.evaluate(()=>{advanceTime(16.667);PH.TUNE.set('camZoom',2.1);});assert.deepEqual(await pose(),before);
      }
      if (modeId==='1v1') {
        await target('self').click();
        const checks=await page.evaluate(()=>{
          const src=PH.game.G,r=PH.render;
          const g={...src,players:src.players.map(p=>({...p})),ball:{...src.ball}},[a,b]=g.players;
          // 同一份比赛状态分别以房主和客机身份渲染，防守端不能追着对手跑。
          g.phase='live';g.camK=0;
          const f={cx:-1.4,cy:6-r.CAMV.dist};g.focus={...f};
          Object.assign(a,{x:-2,y:6,z:0});Object.assign(b,{x:2,y:6,z:0});
          Object.assign(g.ball,{state:'held',holder:0,x:-1.7,y:6,z:.9});
          r.setCam({zoom:1.12,follow:.7});
          function view(slot) {
            for(let i=0;i<40;i++) r.render(g,.05,null,0,0,false,null,0,slot);
            return r.cam.x;
          }
          const host=view(0),guest=view(1);
          Object.assign(g.ball,{state:'shot',holder:-1,x:-1.6,z:3});
          const shot=view(1);
          Object.assign(a,{x:-6,y:3});Object.assign(b,{x:6,y:9});
          Object.assign(g.ball,{x:-6,y:4,z:4});
          r.setCam({zoom:2.1});
          view(1);
          const points=[...g.players.flatMap(p=>[r.proj(p.x,p.y,0),r.proj(p.x,p.y,p.h)]),r.proj(-6,4,4)];
          const margin=Math.min(...points.map(q=>Math.min(q.x,q.y,r.W-q.x,r.H-q.y)));
          const untouched=g.focus.cx===f.cx&&g.focus.cy===f.cy;
          r.setCam({zoom:1.12,trackBall:1});
          const ball=view(1);
          r.setCam(r.camTuned());
          return {host,guest,shot,margin,untouched,ball};
        });
        assert(checks.host < -.5 && checks.guest > .5 && checks.shot > .5 && checks.margin>0 &&
          checks.untouched && Math.abs(checks.ball+1.4)<.01, JSON.stringify(checks));
        console.log('1V1 本机跟人、远端出手、两侧底角、跟球',checks);
        await target('ball').click();
      } else assert.equal(await target('self').count(),0);
      await shot('game-'+modeId);
      await tab('rp');assert(await key(modeId==='t5'?'t5_rpLens':modeId==='t3'?'t3_rpHeight':'l1_rpHeight').isVisible());
      if(modeId!=='t5') {
        // 用本场真实录制的帧和高光目标走预览入口；同一段回放里跨过两侧和底线。
        const prefix=modeId==='t3'?'t3':'l1', initial=modeId==='t3'?three:solo;
        const frames=await page.evaluate(()=>{
          const g=PH.game.G,fr=g.rec.slice(),f=fr.at(-1);
          g.lastHL={mode:g.mode,fr,q:{pid:0,t:f.t,x:f.p[0].x,y:f.p[0].y,z:1.5,s:100}};
          return fr.length;
        });
        assert(frames>=30, title+' recorded frames: '+frames);
        await tab('rp');await btn('cam-rp-preview').click();
        await page.waitForFunction(()=>PH.game.G.replay?.view?.rc&&PH.game.G.replay.lowCam);
        for(const angle of [initial[0],89,90,91,179,180,181,270,360,0]) {
          await set(prefix+'_rpAngle',angle);
          const c=await page.evaluate(()=>{
            const g=PH.game.G,r=g.replay;PH.render.render(g,0);
            const cam=PH.render.cam,side=r.fr[r.planI].p[r.view.rc.pid].x<0?1:-1;
            return [Math.round(side*cam.yaw*180/Math.PI)||0,r.lowCam.anchor,r.lowCam.near,cam.z,cam.F/400];
          });
          assert.deepEqual(c.map(x=>+x.toFixed(8)),[angle,...initial.slice(1)],title+' 回放 '+angle+'°');
        }
        await btn('cam-anchor-rim').click();
        const depth=await page.evaluate(()=>{
          const R=PH.render;R.render(PH.game.G,0);
          return R.HOOP.y-R.cam.y;
        });
        assert(Math.abs(depth-initial[2])<1e-8,'零度时也可以独立选择以篮筐为距离基准');
        await btn('cam-anchor-player').click();
        assert.deepEqual(await optics(prefix),[0,0,...initial.slice(2)]);
      }
      await btn('cam-close').click();assert(await btn('btn-resume').isVisible());
    }
    // 每次只重置、保存一个赛制的精彩回放，刷新检查其余赛制及同赛制的比赛页。
    await visit('');await menu();await tab('rp');
    for(const id of ['t3','t5','1v1']) {
      await mode(id);await btn('cam-reset').click();await save();
      await visit('');await menu();await tab('rp');
      assert.deepEqual(await optics('l1'),id==='1v1'?[28,0,11.2,3.4,1.6]:solo);
      assert.deepEqual(await optics('t3'),[0,0,14,3.4,1.6]);assert.equal(await val('t3_camReplayOn'),1);
      assert.equal(await val('t5_rpLens'),id==='t3'?1.45:1);assert.equal(await val('t5_rpLift'),id==='t3'?1.4:0);
      assert.equal(await val('camZoom'),2.1);assert.equal(await val('t3_cvLens'),0.85);assert.equal(await val('t5_camBcH'),8);
      assert.equal(await page.evaluate(()=>PH.CS.dirty()),false);
    }
    db=await data();assert.equal(db.t3_rpView,1);assert.equal(db.t3_rpBaseAng,-42);assert.equal(db.l1_rpCamZ,5);
    // 官方默认另存时，也只收录这一模式；另一模式的本地草稿仍可继续编辑。
    await visit('');await page.evaluate(()=>PH.CS.select('official'));await menu();
    await mode('t3');await set('t3_cvLens',1.9);await mode('1v1');await tab('rp');await set('l1_rpHeight',3);await set('l1_rpCamMid',0.8);
    await save();await page.waitForFunction(()=>PH.CS.S.cur===PH.CS.S.def&&!PH.CS.S.busy);
    const state=await api('profiles'), fresh=state.profiles.find(p=>p.id===state.default);
    assert.notEqual(fresh.id,id);assert.equal(fresh.data.l1_rpHeight,3);assert.equal(fresh.data.t3_rpHeight,undefined);
    assert.equal(fresh.data.t3_rpCamMid,await page.evaluate(()=>PH.TUNE.def('t3_rpCamMid')));
    assert.equal(fresh.data.t3_cvLens,undefined);assert.equal(await val('t3_cvLens'),1.9);
    await mode('t3');assert(!await btn('cam-save').isDisabled());
    // 从首页实测同一名球员持球横移，检查保存、刷新和开场后的实际投影。
    await page.addInitScript(()=>{
      let seed=24240;
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    });
    const views=[];
    for (const follow of [0,0.7,1]) {
      await visit('');await menu();await mode('1v1');await tab('play');
      await set('camFollow',follow);await save();
      await visit('');
      await page.locator('#front-solo').click();await btn('solo-1v1').click();
      await page.evaluate(()=>{advanceTime(16.67);PH.game.seed(1280);});
      await btn('btn-start').click();
      await page.evaluate(()=>{
        if(PH.game.G.intro) PH.game.introEnd();
        advanceTime(1300);
      });
      await page.keyboard.down('d');
      const view=await page.evaluate(()=>{
        for(let i=0;i<45;i++) advanceTime(1000/60);
        const g=PH.game.G,r=PH.render;
        return {key:g.players[0].arch.key,holder:g.ball.holder,x:g.players[0].x,follow:r.CAMV.follow,
          camera:r.cam.x,hoop:r.proj(0,r.HOOP.y,r.HOOP.z).x};
      });
      await page.keyboard.up('d');
      assert.equal(view.follow,follow);assert.equal(view.holder,0);
      assert(view.x>2);await shot('follow-'+follow);views.push(view);
    }
    const [fixed,normal,full]=views;
    for(const v of views){assert.equal(v.key,fixed.key);assert(Math.abs(v.x-fixed.x)<0.01);}
    assert(Math.abs(fixed.camera)<0.01 && full.camera>1);
    assert(Math.abs(normal.camera/full.camera-0.7)<0.01);
    assert(fixed.hoop>normal.hoop && normal.hoop>full.hoop);
    console.log('横向跟随 [设置, 持球人, 镜头, 篮筐投影]',views.map(v=>[v.follow,v.x,v.camera,v.hoop]));
    // 同一套近景配置下，检查越过三分线时人物、脚和整颗球是否仍在屏幕里。
    async function runToEdge(dir) {
      await page.keyboard.down('Shift');
      for (const key of [dir, 's']) {
        await page.keyboard.down(key);
        const sample=await page.evaluate(()=>{
          const g=PH.game.G,r=PH.render;
          // 带球横移的第一步可能触发贴防碰撞，硬直时同样逐帧查边界，再跑足 56 帧可控移动。
          let frames=0, margin=Infinity, arc=0, active=0;
          for(let i=0;i<116 && active<56;i++){
            advanceTime(1000/60);
            const p=g.players[0],b=g.ball;
            if(g.phase!=='live'||b.holder!==0||b.state!=='held')break;
            const feet=r.proj(p.x,p.y,p.z), head=r.proj(p.x,p.y,p.z+p.h), ball=r.proj(b.x,b.y,b.z);
            const edge=q=>Math.min(q.x,r.W-q.x);
            margin=Math.min(margin,edge(feet)-.45*feet.s,edge(head)-.45*head.s,head.y,r.H-feet.y,
              Math.min(edge(ball),ball.y,r.H-ball.y)-ball.s*r.BALL_R);
            if(PH.game.t5.isThree(p.x,p.y))arc++;
            if(g.mode!=='t3'||!(p.stun>0))active++;
            frames++;
          }
          return {mode:g.mode,frames,active,margin,arc,x:g.players[0].x,y:g.players[0].y};
        });
        await page.keyboard.up(key);
        assert(sample.arc>0 && sample.frames>=40 && sample.margin>0, key+' '+JSON.stringify(sample));
        if (sample.mode==='t3')assert.equal(sample.active,56,'全程保持球权并完成侧翼路线 '+JSON.stringify(sample));
        if (key!=='s') assert(Math.abs(sample.x)>3, '实际横移至侧翼 '+JSON.stringify(sample));
        await shot(sample.mode+'-edge-'+key);
      }
      await page.keyboard.up('Shift');
    }
    async function startFromHome(id, waitForLive = true){
      await visit('');
      await page.locator('#front-solo').click();await btn('solo-'+id).click();
      if(id==='1v1')for(const [side,arch,name] of [[0,'harden','哈登'],[1,'pjhall','霍尔']]){
        await page.locator('[data-ma-side="'+side+'"]').click();await page.locator('#ma-search').fill(name);
        await page.locator('[data-ma-pick="'+arch+'"]').click();
      }
      await page.evaluate(()=>{advanceTime(16.67);PH.game.seed(1280);});await btn('btn-start').click();
      await page.evaluate(wait=>{if(PH.game.G.intro) PH.game.introEnd(); if(wait) advanceTime(1300);},waitForLive);
    }
    await page.setViewportSize({width:1194,height:750});
    await visit('');await menu();await mode('1v1');await tab('play');
    for (const [k,v] of Object.entries({camZoom:1.58,camHeight:4.5,camDist:8,camFollow:0.3,l1_camFolK:4})) await set(k,v);
    await save();await startFromHome('1v1');
    assert.equal(await page.evaluate(()=>PH.render.CAMV.follow),.3);
    await runToEdge('a');
    await visit('');await menu();await mode('t3');await tab('play');
    for (const [k,v] of Object.entries({t3_cvLens:2.43,t3_cvHeight:10.1,t3_cvDist:18,t3_cvPitch:24.5,t3_cvSide:.55,t3_cvMe:.6,t3_cvDepth:.45,t3_cvLag:.35})) await set(k,v);
    await save();await startFromHome('t3');
    await page.keyboard.press('Escape');await btn('btn-cam').click();
    const playerHeight=()=>page.evaluate(()=>{
      advanceTime(16.67);
      const r=PH.render,p=PH.game.G.players[0];
      return r.proj(p.x,p.y,p.z).y-r.proj(p.x,p.y,p.z+p.h).y;
    });
    const baseHeight=await playerHeight();
    await set('t3_cvLens',4);
    assert(await playerHeight()>baseHeight*1.55,'近景应明显拉近，不能自动缩回原焦距');
    await save();await startFromHome('t3');
    assert.equal(await val('t3_cvLens'),4);assert.equal(await page.evaluate(()=>PH.render.cam.F),1600);
    assert.equal(await val('camFollow'),.3);
    await runToEdge('d');
    // 开场、进攻超时、进球后换边，用弧顶附近的固定地标检查取景连续性。
    for (const lens of [2.7,4]) {
      await startFromHome('t3',false);
      const checks=await page.evaluate(lens=>{
        const r=PH.render,g=PH.game.G;
        r.setCamTuned({lens,height:8.5,dist:18,pitch:18.5,side:.55,me:.6,depth:.45,lag:1.5},'t3');
        const result=[];
        let prev;
        for(let round=0;round<3;round++){
          if(round===1) g.shotClock=.002;
          if(round===2) PH.game.t5.scoreBy(g.ball.holder,2,'lay');
          let peak=0, checkFrames=0, ballMargin=Infinity;
          for(let i=0;i<160;i++){
            advanceTime(1000/60);
            const mark=r.proj(0,6,0), who=g.players[g.chk?.o ?? g.ball.holder];
            const feet=who && r.proj(who.x,who.y,0);
            const move=prev ? Math.hypot(mark.x-prev.x,mark.y-prev.y) : 0;
            prev=mark;
            if(g.phase==='check'){
              checkFrames++;
              peak=Math.max(peak,move);
              const b=g.ball,q=r.proj(b.x,b.y,b.z);
              ballMargin=Math.min(ballMargin,q.x,r.W-q.x,q.y,r.H-q.y);
            }
            if(checkFrames && g.phase==='live'){
              result.push({checkFrames,peak,move,F:r.cam.F,team:g.off,margin:r.H-feet.y,ballMargin});
              break;
            }
          }
        }
        return result;
      },lens);
      assert.deepEqual(checks.map(x=>x.team),[0,1,0]);
      for(const q of checks) {
        assert(q.checkFrames>45 && q.F===400*lens && q.margin>=31 && q.ballMargin>0,'人球入画，保留近景焦距 '+JSON.stringify(q));
        assert(q.peak<10 && q.move<4,'开球及换边不得单帧跳变 '+JSON.stringify(q));
      }
    }
    // 短平滑时间下，侧翼接球、得分回放和归位都不能把取景偏移一帧清零。
    await startFromHome('t3',false);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>{
      PH.render.setCamTuned({lens:2.87,height:8.9,dist:18,pitch:20.5,side:.55,me:.45,depth:.75,lag:.2},'t3');
      for(let i=0;i<78;i++) advanceTime(1000/60);
      PH.game.seed(17);
    });
    await page.keyboard.down('o');
    const flow=await page.evaluate(()=>{
      const g=PH.game.G,r=PH.render,from=g.ball.holder,mark=()=>r.proj(0,6,0);
      const diff=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
      let prev=mark(),passPeak=0,margin=Infinity;
      for(let i=0;i<64;i++){
        advanceTime(1000/60);
        const b=g.ball,q=r.proj(b.x,b.y,b.z),p=mark();
        margin=Math.min(margin,Math.min(q.x,r.W-q.x,q.y,r.H-q.y)-q.s*r.BALL_R);
        passPeak=Math.max(passPeak,diff(p,prev));prev=p;
      }
      const to=g.ball.holder;
      if(to<0 || to===from) return {from,to};
      // 用真实传球的录像触发精彩回放。只比较直播画面，跳过被遮罩覆盖的回放机位。
      g.vopt.replay=PH.T3.T.replay=true;
      g.hlQ={t:g.time-.3,pid:to,k:'lay'};
      PH.game.t5.scoreBy(to,2,'lay');
      g.players[to].hasBall=false;
      Object.assign(g.ball,{state:'loose',holder:-1,x:0,y:r.HOOP.y,z:2.8,vx:0,vy:0,vz:-2});
      let enter,back,played=false,checkPeak=0;
      for(let i=0;i<1000;i++){
        advanceTime(1000/60);
        if(g.replay?.view){played=true;continue;}
        const p=mark(),move=diff(p,prev);
        if(g.replay && !played) enter ??= move;
        if(played) back ??= move;
        if(g.phase==='check') checkPeak=Math.max(checkPeak,move);
        prev=p;
        if(g.phase==='live') return {from,to,passPeak,margin,enter,back,checkPeak};
      }
    });
    await page.keyboard.up('o');
    console.log('3V3 传球、回放和换边',flow);
    assert(flow && flow.to>=0 && flow.to!==flow.from && flow.margin>0 && flow.passPeak<16,'侧翼接球连续且球在画内');
    assert(flow.enter<2 && flow.back<2 && flow.checkPeak<10,'精彩回放前后保留实战机位，换边不急拉');
    assert.deepEqual(errors,[]);console.log('PASS: 按模式编辑、分区云保存、旧回放继承、重置、另存、刷新加载和三种实际比赛投影。');
  }finally{await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
