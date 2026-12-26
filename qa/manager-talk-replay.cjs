// 让一回合实际打完。只调用计分回调会绕过投篮语音、死球、精彩回放和换发球。
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{
  const online=process.env.PH_GUANGZHOU==='1';
  const server=online?null:await (await import('../tencent/server.mjs')).startServer({
    port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const origin=online?'https://106.52.182.254':'http://127.0.0.1:'+server.port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1558,height:864},serviceWorkers:'block'});
  const errors=[];
  try {
    page.setDefaultTimeout(online?45000:9000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.routeWebSocket('**/*',s=>s.close());
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin &&
      ['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
    const shot=async name=>{
      if(process.env.PH_SHOTS)await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png')});
    };
    // 经理人每次新档会随机抽队，固定一份实际抽出的对阵才能复现首球回放。
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],pack:null,coachId:4,
        rivals:[['jerome','coward','edey'],['cade','drobinson','tolusmith'],['amen','durant','jsmith'],
          ['y1986BOS_hjohnsde01','y1986BOS_bird','y1986BOS_mchale'],['y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01']],
        wins:[],losses:0,plan:{core:0,attack:'pick',defense:'auto'},last:null,exhibitions:0}));
    });
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
    await page.evaluate(()=>{
      window.advanceTime(17);
      PH.game.seed(4);
      // 以驱动口型的实际音源为准，避免把同时播放的球员声或音效算作教练。
      window.spoken=[];
      const draw=PH.managerBubble.draw;
      PH.managerBubble.draw=(canvas,id,team,label)=>{
        const animate=draw(canvas,id,team,label);
        return src=>{
          const box=canvas.closest('#ml-call');
          const item={id,team,label,text:box.querySelector('p').textContent,score:PH.game.G.score.slice(),
            replay:!!PH.game.G.replay,cutin:PH.managerCutin.active,duration:src.buffer.duration,
            audible:src.context.state==='running' && src.buffer.getChannelData(0).some(x=>Math.abs(x)>.07)};
          window.spoken.push(item);
          animate(src);
        };
      };
    });
    await page.click('[data-act=start]');
    // 广州使用线上球员近况。两边选各自首球即触发回放的回合，保持同样的比分和声音断言。
    await page.evaluate(seed=>{
      if(PH.game.G.intro)PH.game.introEnd();
      PH.game.seed(seed);
      window.advanceTime(200);
    },online?4:6);
    const expectLine=async (count,name)=>{
      await page.waitForFunction(n=>spoken.length>=n,count,{timeout:8000});
      await page.waitForTimeout(200);
      const result=await page.evaluate(()=>{
        const box=document.querySelector('#scorebar > #ml-call.ml-comic[data-side="0"]');
        const bar=document.getElementById('scorebar').getBoundingClientRect();
        if(!box || getComputedStyle(box).visibility!=='visible')throw Error('气泡不可见');
        const r=box.getBoundingClientRect();
        const stage=document.getElementById('stage').getBoundingClientRect();
        return {calls:spoken,gap:r.top-bar.bottom,anchor:(r.left+r.width/2-stage.left)/stage.width,ratio:r.width/stage.width};
      });
      console.log(origin,name,JSON.stringify(result));
      assert.equal(result.calls.length,count);
      const call=result.calls.at(-1);
      assert.ok(call.audible && !call.replay && !call.cutin && call.id===4 && call.team===0);
      assert.ok(result.gap>0 && result.gap<=24 && Math.abs(result.anchor-.28)<.025 && result.ratio>.17 && result.ratio<.18);
      await shot(name);
      return call;
    };
    assert.equal((await expectLine(1,'coach-tipoff')).label,'抬头！');
    await page.waitForSelector('#ml-call',{state:'detached'});
    const play=await page.evaluate(()=>{
      const g=PH.game.G;
      for(let i=0;i<200&&!g.replay;i++)window.advanceTime(200);
      return [g.score,!!g.replay,PH.T3.T.manager.signature.info.id];
    });
    assert.deepEqual(play,[[2,0],true,4]);
    await shot('coach-replay');
    // 停在真实回放内，跨过球员喊话、技能提示和旧的单次播报时机。
    await page.waitForTimeout(3800);
    assert.equal(await page.locator('#ml-call').count(),0);
    assert.equal(await page.evaluate(()=>spoken.length),1);
    await page.evaluate(()=>{
      const g=PH.game.G;
      for(let i=0;i<180&&(g.replay||g.phase==='dead');i++)window.advanceTime(100);
    });
    const praise=await expectLine(2,'coach-return');
    assert.deepEqual(praise.score,[2,0]);
    assert.equal(praise.label,'够硬！');
    await page.waitForSelector('#ml-call',{state:'detached'});
    assert.equal(await page.evaluate(()=>spoken.length),2);
    assert.deepEqual(errors,[]);
    console.log('PASS 直接开赛、真实进球、回放中静默、回场后喊话一次及比分牌下方位置');
  }finally{await browser.close();await server?.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
