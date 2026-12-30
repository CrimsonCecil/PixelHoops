// 经理人和常规 3V3 用同一个比赛引擎。检查两套镜头保存后真正进入各自的比赛、入场和回放。
const assert = require('node:assert/strict'), path = require('node:path');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),
    selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const origin = 'http://127.0.0.1:'+server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
    const ctx = await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await ctx.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    const api = async (route, method='GET', data) => {
      const res = await ctx.request.fetch(origin+'/api/'+route,{method,data});
      assert(res.ok(),route+' '+res.status()); return res.json();
    };
    const id='gmcamqa', name='经理人镜头测试', base={camZoom:1.48,l1_stLow:19,l1_camIn3Z:2.2,t5_cam2kH:13,
      t3_cvLens:0.92,t3_cvHeight:9.2,t3_cvMe:0.35,t3_camImpactOn:0,t3_camReplayOn:1,
      t3_rpAngle:37,t3_rpAnchor:0,t3_rpHeight:3.8,t3_rpDistance:12,t3_rpLens:1.4,t3_rpPitch:2.5,t3_rpCamFollow:1.2};
    const data=async()=> (await api('profiles')).profiles.find(p=>p.id===id).data;
    await api('profiles/'+id,'PUT',{name,data:base}); await api('default','POST',{id});
    const page=await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    const visit=async(q='')=>{
      await page.goto(origin+'/?opening=0&form=0'+q,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.PH?.CS?.S.ready&&window.advanceTime&&document.querySelector('#front-solo'));
    };
    const btn=k=>page.getByTestId(k), click=k=>btn(k).click(), mode=k=>click('cam-mode-'+k);
    const menu=async()=>{await page.locator('button[data-tool=set]').click(); await click('btn-cam');};
    const tab=k=>click('cam-tab-'+k), key=k=>btn('cam-'+k), set=(k,v)=>key(k).fill(String(v));
    const read=k=>page.evaluate(k=>PH.TUNE.get(k),k);
    const shot=async name=>{if(process.env.PH_SHOTS)await page.screenshot({path:path.join(process.env.PH_SHOTS,'manager-camera-'+name+'.png')});};
    const save=async()=>{
      await click('cam-save');
      await page.waitForFunction(()=>!PH.CS.S.busy&&document.querySelector('#cam-save').classList.contains('saved'));
    };
    const unchanged=d=>{for(const [k,v] of Object.entries(base))assert.equal(d[k],v,'其他模式配置被改动 '+k);};
    await visit();await menu();
    await mode('t3');await set('t3_cvLens',.88);
    await mode('manager');await tab('play');
    assert(await btn('cam-save').isDisabled());
    assert.equal(await key('manager_cvMe').count(),0);
    assert.equal(await key('t3_cvMe').count(),0);
    await set('manager_cvLens',1.23);await set('manager_cvHeight',7.6);
    await click('cam-impact-off');assert.equal(await read('manager_camImpactOn'),0);
    await click('cam-impact-dolly');assert.equal(await read('manager_camDollyOn'),1);
    const duration=page.locator('#manager-dolly-times');
    await set('manager_camDollyPace',.5);
    assert.match(await duration.innerText(),/扣篮 0.32 秒.*盖帽 0.24 秒.*抢断 0.17 秒/);
    await set('manager_camDollyPace',1.5);
    await set('manager_camDollySteal',0);
    assert.match(await duration.innerText(),/扣篮 0.96 秒.*盖帽 0.72 秒.*抢断 关/);
    await set('manager_camDollySteal',6);
    assert.match(await duration.innerText(),/抢断 0.51 秒/);
    await set('manager_camDollyPace',6);
    for(const kind of ['Steal','Dunk','Block'])await set('manager_camDolly'+kind,18);
    assert.match(await duration.innerText(),/扣篮 3.84 秒.*盖帽 2.88 秒.*抢断 2.04 秒/);
    await shot('dolly');
    await click('cam-impact-zoom');await set('manager_camImpactDunk',16);await shot('play');
    assert.equal(await duration.count(),0);
    await set('manager_camImpactPace',6);await set('manager_camImpactSteal',60);
    assert.match(await page.locator('#manager-zoom-times').innerText(),/扣篮 2.40 秒.*盖帽 1.92 秒.*抢断 1.44 秒/);
    await set('manager_camImpactPace',1);
    await tab('intro');await set('manager_camIn3Z',3.5);
    await tab('rp');await set('manager_rpAngle',149);await click('cam-anchor-rim');
    assert.equal(await read('manager_rpPitch'),0,'旧档默认自动取景');
    await set('manager_rpPitch',-3.5);await set('manager_rpCamFollow',1.65);
    for(const k of ['rpSpN','rpSpH','rpSpM','rpLens'])assert(+await key('manager_'+k).getAttribute('min')>0,k+' 下限必须大于零');
    await set('manager_rpHeight',4.2);await set('manager_rpDistance',16);await set('manager_rpLens',1.75);
    if(await read('manager_camReplayOn'))await key('manager_camReplayOn').click();
    // 模拟另一窗口同时写入非镜头参数，保存时不能回滚这项更改。
    base.l1_stLow=24;await api('profiles/'+id,'PUT',{name,data:base});await save();
    const expected={manager_cvLens:1.23,manager_cvHeight:7.6,manager_camImpactOn:1,manager_camDollyOn:0,
      manager_camImpactDunk:16,manager_camImpactSteal:60,manager_camDollyPace:6,manager_camDollySteal:18,manager_camDollyBlock:18,manager_camDollyDunk:18,
      manager_camIn3Z:3.5,manager_camReplayOn:0,
      manager_rpAngle:149,manager_rpAnchor:1,manager_rpHeight:4.2,manager_rpDistance:16,manager_rpLens:1.75,
      manager_rpPitch:-3.5,manager_rpCamFollow:1.65};
    const saved=await data();unchanged(saved);
    // 云档只写差值。恢复为默认值的开关可以省略，不应影响重读结果。
    for(const [k,v] of Object.entries(expected))assert.equal(saved[k]??await page.evaluate(k=>PH.TUNE.def(k),k),v,'云档 '+k);
    assert.equal(await read('t3_cvLens'),.88,'普通模式未保存的草稿仍可继续编辑');
    await visit();
    for(const [k,v] of Object.entries({...base,...expected}))assert.equal(await read(k),v,'刷新 '+k);
    for(const manager of [true,false]) {
      const title=manager?'经理人':'3V3',prefix=manager?'manager_':'t3_';
      await visit(manager?'&mode=manager':'&menu=t3');
      await page.evaluate(()=>{advanceTime(17); PH.game.seed(1280);});
      if(manager){
        await page.evaluate(()=>{
          const m=PH.manager;
          while(m.get().pack)if(!m.choose(m.get().pack[0]))throw Error('选秀失败');
          if(m.get().coachPack) m.hire(m.get().coachPack[0]);
          if(!m.begin()||!m.finish(0,[21,16])||!m.choose(m.get().pack[0],'reserve'))throw Error('签约替补失败');
          PH.managerView.open();
        });
        await page.locator('[data-act=start]').click();
      } else await click('btn-start');
      if(manager){
        // 经理人开局先跳球，接稳后才有入场对话所用的盯防关系。
        const tip=await page.evaluate(()=>{
          const {game:{G},render:r}=PH,frames=[];
          for(let i=0;i<210&&G.phase==='tip';i++){
            advanceTime(1000/60);
            const {x,y,z}=G.ball,q=r.proj(x,y,z);
            frames.push({phase:G.phase,height:r.cam.z,yaw:r.cam.yaw,lens:r.cam.F/400,
              margin:Math.min(q.x,r.W-q.x,q.y,r.H-q.y)-q.s*r.BALL_R});
          }
          return frames;
        });
        assert(tip.length>100 && tip.every(f=>f.margin>0),'跳球全程球在画面内');
        assert(tip[35].height<1 && tip[90].yaw>.3,'低机位推进并侧转');
        assert(tip.some(f=>f.height>3 && f.height<6),'拨球后连续升起');
        assert.equal(tip.at(-1).phase,'live');
        for(const f of tip.slice(-2))assert.deepEqual([f.height,f.yaw,f.lens],[7.6,0,1.23],'接稳前恢复自定义比赛镜头');
      }
      const view=await page.evaluate(()=>{
        const {game:g,render:r}=PH,G=g.G;
        if(!G.intro)g.introStart();
        // 同一段真实开场，切至说话者的瞬间机位，排除插值。
        G.intro.foc={mode:'talk',id:0,side:0,toward:0,x:G.players[0].x,y:G.players[0].y,far:false};
        r.render(G,1/60);const talk=r.cam.z;
        g.introEnd();advanceTime(1400);
        return {talk,height:r.cam.z,lens:r.cam.F/400,replay:g.replayFlow.enabled(),manager:!!PH.T3.T.manager};
      });
      assert.equal(view.manager,manager);
      assert(Math.abs(view.talk-(manager?3.9:2.6))<1e-6,title+' 入场 '+view.talk);
      assert.equal(view.height,manager?7.6:9.2);assert.equal(view.lens,manager?1.23:.92);
      assert.equal(view.replay,!manager,title+' 自动回放');
      await page.locator('#btn-pause').click();await click('btn-cam');
      assert.equal(await page.locator('#campanel .thead b').textContent(),'镜头 · '+title);
      assert.equal(await page.locator('#cam-body [data-mode]').count(),0);
      await tab('play');assert.equal(+await key(prefix+'cvLens').inputValue(),view.lens);
      await tab('intro');assert.equal(+await key(manager?'manager_camIn3Z':'l1_camIn3Z').inputValue(),manager?3.5:2.2);
      const impact=await page.evaluate(()=>{
        const {game:{G},render:R}=PH;
        const c={...R.cam},point={id:0,x:1,y:9,z:2.5};
        try {
          Object.assign(R.cam,{x:0,y:0,z:2,F:410,ox:0,oy:0,yaw:0,ca:1,sa:0,fy:1,fz:0,uy:0,uz:1});
          const players=G.players.map(p=>({...p,x:1,y:9,z:0,h:2}));
          const t=PH.TUNE.get('manager_camImpactTime')*PH.CAM_IMPACT.pace.Dunk*.24;
          R.actionCamera({...G,phase:'live',hero:null,cz:null,cutin:null,players,
            ball:{...point,state:'loose'},fx:{actionZoom:[{...point,kind:'Dunk',t}]}});
          return R.cam.F/410;
        } finally {Object.assign(R.cam,c);}
      });
      assert(Math.abs(impact-(manager?1.16:1))<1e-6,title+' 触点缩放 '+impact);
      // 利用这局实际录制的帧。即使底层比赛都标作 t3，也不能预览另一模式的高光。
      await page.evaluate(camera=>{
        const g=PH.game.G,fr=g.rec.slice(),last=fr.at(-1);
        g.lastHL={mode:g.mode,camera,fr,q:{pid:0,t:last.t,x:last.p[0].x,y:last.p[0].y,z:1.5,s:100}};
      },manager?'t3':'manager');
      await tab('rp');assert.equal(await btn('cam-rp-preview').count(),0,title+' 不显示另一模式的高光');
      await page.evaluate(camera=>PH.game.G.lastHL.camera=camera,manager?'manager':'t3');
      await tab('rp');await click('cam-rp-preview');
      await page.waitForFunction(()=>{advanceTime(17);return PH.game.G.replay?.lowCam;});
      const replay=await page.evaluate(()=>{
        const R=PH.render,g=PH.game.G;R.render(g,0);const lens=g.replay.lowCam;
        return [lens.angle,lens.anchor,lens.near,R.cam.z,R.cam.F/400].map(x=>+x.toFixed(5));
      });
      assert.deepEqual(replay,manager?[149,1,16,4.2,1.75]:[37,0,12,3.8,1.4]);
      assert.equal(await key(prefix+'rpCamFollow').getAttribute('max'),'2');
      await shot(title);
      await click('cam-rp-center');
      for(const [k,v] of Object.entries({rpAnchor:0,rpCamMid:0,rpCamFollow:2,rpPitch:0,
        rpAngle:replay[0],rpDistance:replay[2],rpHeight:replay[3],rpLens:replay[4]}))
        assert.equal(await read(prefix+k),v,title+' 居中 '+k);
      // 在同一回放帧改变主角位置，让显示帧与平滑轨迹不同，验证投影而不只读参数。
      const offsets=await page.evaluate(prefix=>{
        const {game:{G},render:R,TUNE:T}=PH,r=G.replay,v=r.view,id=v.rc.pid,p=v.players[id];
        const saved=T.over(),out=[];
        try {
          for(const angle of [0,90,149,180,270])for(const side of [-1,1]){
            T.set(prefix+'rpAngle',angle);
            const actor={...p,x:side*6.3,y:10+side,z:side>0?1.2:0};
            r.view={...v,players:v.players.map((a,i)=>i===id?actor:a)};
            const test=(follow,mid)=>{
              T.set(prefix+'rpCamMid',mid);T.set(prefix+'rpCamFollow',follow);R.render(G,0);
              const q=R.proj(actor.x,actor.y,actor.z+actor.h*.55);
              return [(q.x-R.W/2)/q.s,q.y-R.H/2];
            };
            const first=test(1,.5),half=test(1.5,.5),full=test(2,.5),center=test(2,0);
            out.push(half[0]-first[0]/2,full[0],...center);
          }
        } finally {r.view=v;T.load(saved);R.render(G,0);}
        return out;
      },prefix);
      assert(offsets.every(x=>Math.abs(x)<1e-6),title+' 横向跟随和起跳居中');
      // 预览一直在播放，同一帧内拖动滑块，避免把自动跟随产生的角度差算入调节量。
      const [up,down,high,low,auto]=await key(prefix+'rpPitch').evaluate(input=>{
        const {render:R,game:{G}}=PH;
        return [4.5,-4.5,90,-90,0].map(n=>{
          input.value=n;input.dispatchEvent(new Event('input',{bubbles:true}));R.render(G,0);
          return Math.atan2(R.cam.fz,R.cam.fy)*180/Math.PI;
        });
      });
      assert(Math.abs(up-auto-4.5)<1e-6&&Math.abs(down-auto+4.5)<1e-6,title+' 预览即时俯仰');
      assert(Math.abs(high-Math.min(89.9,auto+90))<1e-6&&Math.abs(low-Math.max(-89.9,auto-90))<1e-6,title+' 俯仰角可调至两端且镜头不倒转');
      await shot(title+'居中');await click('cam-close');assert(await btn('btn-resume').isVisible());
      if(manager){
        const checks=await page.evaluate(()=>{
          const {TUNE:T,game:g,render:r}=PH,G=g.G,old=T.over(),{fr,q}=G.lastHL;
          const clip=(side,dist)=>{
            T.set('t3_cvSide',side);T.set('t3_cvDist',dist);
            g.rpPreview.start(fr,{...q,pid:1});
            const start=G.replay.rt;
            g.rpPreview.tick(.1);r.render(G,0);
            const result={focus:G.replay.view.focus,moved:G.replay.rt>start,lens:r.cam.F/400};
            g.rpPreview.stop();return result;
          };
          try {
            T.load({...old,manager_rpSpN:0,manager_rpSpH:-1,manager_rpSpM:0,manager_rpLens:0,manager_cvLens:0});
            const repaired=['rpSpN','rpSpH','rpSpM','rpLens','cvLens'].every(k=>T.get('manager_'+k)>0);
            const a=clip(0,3),b=clip(1,18);T.set('manager_cvDist',4);const c=clip(1,18);
            return {a,b,c,repaired};
          } finally {T.load(old);}
        });
        assert(checks.repaired&&checks.a.moved&&checks.a.lens>0,'旧档非法速度和焦距不得卡住回放或让画面消失');
        assert.deepEqual(checks.a,checks.b,'普通 3V3 修改不影响经理人回放焦点');
        assert.notEqual(checks.a.focus.cy,checks.c.focus.cy,'经理人回放焦点使用本模式距离');
        // 在暂停中执行实际轮换，再用原引擎追加一秒多的换人后录像，固定槽位和切换点。
        await page.evaluate(()=>{
          const {game:{G,t5},T3:{T:{manager:{rotation}}}}=PH;
          const incoming=rotation.reserves[0],outgoing=G.players[0].arch.key;
          if(!rotation.request(0,incoming)||!rotation.check())throw Error('轮换失败');
          for(let i=0;i<84;i++){G.time+=1/60;t5.trackReplay();}
          if(G.rec[0].p[0].key!==outgoing||G.rec.at(-1).p[0].key!==incoming)throw Error('即时回放槽位串人');
        });
      }
      await page.locator('#replay-save-pause').click();await page.locator('#replay-input').fill(title);
      await page.locator('#replay-ok').click();await page.waitForSelector('#replay-save-pause.saved');
      await visit();
      const row=(await api('replays')).replays.find(r=>r.name===title);
      assert.equal(row.meta.mode,'t3');assert.equal(row.meta.camera,manager?'manager':undefined);
      const playback=await page.evaluate(async id=>{
        const {tapeView:v,game:g,render:r}=PH;
        await v.load(id,0,false);
        if(!v.row)throw Error(document.querySelector('#tape-list-status').textContent);
        const draw=r.render,frames=[];
        try {
          r.render=(G,...args)=>{
            const p=G.players[0];
            frames.push([p.key,p.arch.key,p.name,p.arch.name,p.col.jerseyNo,p.arch.num==null?null:String(p.arch.num)]);
            return draw(G,...args);
          };
          for(const t of [0,999,0]){tapeSeek(t);v.render(0);}
        } finally {r.render=draw;}
        const live=[r.cam.z,r.cam.F/400];
        tapeSeek(999);v.hlStart();v.render(.1);
        const hl=[g.G.replay.lowCam.angle,r.cam.F/400];
        const names=[g.G.replay.fr[0].p[0].name,g.G.replay.fr.at(-1).p[0].name];
        v.hlStop();
        return {frames,live,hl,names,bench:!!PH.T3.T.manager};
      },row.id);
      assert(!playback.bench,'录像不能创建经理人指挥席');
      assert.deepEqual(playback.live,[view.height,view.lens]);assert.deepEqual(playback.hl,[replay[0],replay[4]]);
      if(manager){
        const [before,after,back]=playback.frames;
        assert.notEqual(before[0],after[0]);assert.deepEqual(before,back);
        for(const f of [before,after]){assert.equal(f[0],f[1]);assert.equal(f[2],f[3]);assert.equal(f[4],f[5]);}
        assert.deepEqual(playback.names,[before[2],after[2]],'录像高光保留换人前后身份');
      }
      console.log(title,view,'动作倍率',impact,'回放',replay);
    }
    for(const section of ['rp','intro','play']) {
      await visit();await menu();await mode('manager');await tab(section);
      await click('cam-reset');await save();await visit();unchanged(await data());
      for(const [k,v] of Object.entries(expected)){
        const reset=section==='play'||/_rp|camReplay/.test(k)||section==='intro'&&k.includes('camIn3');
        assert.equal(await read(k),reset?await page.evaluate(k=>PH.TUNE.def(k),k):v,'分区重置 '+section+' '+k);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: 经理人独立云档、刷新、暂停、入场、动作缩放、分区重置、非法值修复、回放焦点、录像机位与轮换前后球员身份。');
  } finally {await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
