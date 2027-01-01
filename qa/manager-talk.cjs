// 本机使用内存服，PH_GUANGZHOU=1 时只读广州同源资源。固定随机种子只用于复现判罚。
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{
 const {startServer}=await import('../tencent/server.mjs');
 const online=process.env.PH_GUANGZHOU==='1';
 const server=online?null:await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
 const browser=await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH||undefined});
 try{
  const origin=online?'https://106.52.182.254':'http://127.0.0.1:'+server.port,errors=[];
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'});
  await page.routeWebSocket('**/*',s=>s.close());
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin &&
    ['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  page.setDefaultTimeout(online?45000:8500);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  const shot=async name=>{if(process.env.PH_SHOTS)await page.screenshot({path:path.join(process.env.PH_SHOTS,'talk-'+name+'.png')})};
  const click=selector=>page.locator(selector).first().click();
  // 宽屏对齐标注的两翼，窄屏避开球员卡。
  const checkCall=async side=>{
    const r=await page.evaluate(i=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect();
      const bar=rect('scorebar'),call=rect('ml-call'),left=rect('pc0'),right=rect('pc1');
      const canvas=document.querySelector('#ml-call canvas'),ctx=canvas.getContext('2d');
      // 在标题与声波之间取样，确认队色和镜像方向。下方短句使用深色底。
      const rgb=(x,y)=>Array.from(ctx.getImageData((i?136-x:x)*2,y*2,1,1).data.slice(0,3));
      const stage=rect('stage'),center=call.left+call.width/2;
      return {gap:call.top-bar.bottom,span:stage.width,width:call.width,
        anchor:(i?stage.right-center:center-stage.left)/stage.width,
        clear:call.bottom<=left.top || (call.left>=left.right && call.right<=right.left),
        header:rgb(104,10),body:rgb(46,21),click:getComputedStyle(document.getElementById('ml-call')).pointerEvents};
    },side);
    assert.ok(r.gap>0 && r.gap<=24 && r.clear && r.width>=136 && r.anchor>0 && r.anchor<.45,JSON.stringify(r));
    if(r.span>=1100){
      assert.ok(Math.abs(r.anchor-.28)<.025 && r.width>=Math.min(272,r.span*.17),JSON.stringify(r));
    }
    assert.equal(r.click,'none');
    assert.deepEqual(r.header,side?[167,45,44]:[38,88,181]);
    assert.deepEqual(r.body,[16,23,43]);
    assert.equal(await page.locator('#scorebar > #ml-call.ml-comic[data-side="'+side+'"]').count(),1);
  };
  // 等开场跳球完成再造犯规和进球，否则跳球仍在接管比赛，判罚不会进入宣判阶段。
  const startLive=async()=>{
    await click('[data-act=start]');
    assert.equal(await page.evaluate(()=>{
      const g=PH.game.G;
      if(g.intro)PH.game.introEnd();
      for(let i=0;i<80 && (g.phase!=='live'||PH.T3.T.jump?.active());i++)window.advanceTime(100);
      return g.phase;
    }),'live');
  };
  const statPops=()=>page.evaluate(()=>{
    const g=PH.game.G;
    g.spops=['pts','reb','ast','stl','blk'].map((k,i)=>({pid:i%2,k,n:i?1:3,t0:g.time}));
    window.advanceTime(17);
    return [g.spops.length,...Array.from(document.querySelectorAll('#spops .spop'),el=>el.textContent)];
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
    localStorage.setItem('ph_autofs','off');
    localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],reserves:[],pack:null,coachPack:[23,4,10],
        // 与回放回归使用同一组对阵，避免随机队名和球员卡宽度改变气泡位置。
        rivals:[['jerome','coward','edey'],['cade','drobinson','tolusmith'],['amen','durant','jsmith'],
          ['y1986BOS_hjohnsde01','y1986BOS_bird','y1986BOS_mchale'],['y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01']],
        wins:[],losses:0,plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0}));
  });
  const observe=async()=>{
    await page.waitForSelector('[data-hire]');
    assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
    await page.evaluate(()=>{
      // 只记录教练和裁判音轨真正起播的那一刻，不把同时响起的其他音效算进去。
      window.calls=[];
      const play=PH.audio.coachVoice;
      PH.audio.coachVoice=(role,n,valid,casual,onStart)=>play(role,n,valid,casual,src=>{
        if(src.context.state==='running')calls.push(role+':'+PH.managerLines[role].lines[n].t);
        onStart?.(src);
      });
    });
  };
  await page.goto(origin+'/?mode=manager&form=0&opening=0',{waitUntil:'domcontentloaded'});
  await observe();
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('.mh-risk').count(),1);
  const foil=()=>page.locator('.mh-card.rating-purple .purple-foil').evaluate(el=>getComputedStyle(el).animationName);
  assert.equal(await foil(),'none');
  assert.equal(await page.locator('.mh-card:not(.rating-purple) .purple-foil').count(),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await foil(),'purpleFoil');
  await page.emulateMedia({reducedMotion:'reduce'});
  await shot('draft');
  for(const [width,height] of [[390,844],[844,390],[1280,720],[1366,768]]){
    await page.setViewportSize({width,height});await shot('draft-'+width);
    const rect=await page.evaluate(()=>({scroll:document.querySelector('#menu').scrollWidth,bottom:Math.max(...[...document.querySelectorAll('[data-hire]')].map(b=>b.getBoundingClientRect().bottom))}));
    assert.ok(rect.scroll<=width+1&&rect.bottom<=height+1,JSON.stringify({width,...rect}));
  }
  await click('[data-hire="4"]');
  await shot('office');
  await click('[data-act=tactics]');
  await page.waitForFunction(()=>calls.some(c=>c.startsWith('hot:都抬头')));
  await shot('plan');
  await click('[data-act=cancel-plan]');
  const count=await page.evaluate(async()=>{
    const ctx=new AudioContext();let n=0;
    for(const group of Object.values(PH.managerLines)){
      const bytes=await (await fetch('vo/'+group.s)).arrayBuffer();let pos=0;
      for(const it of group.lines){
        if(it.o!==pos)throw Error('offset');
        if(group!==PH.managerLines.ref && (!it.short||it.short.length>5))throw Error(it.t);
        const buf=await ctx.decodeAudioData(bytes.slice(it.o*120,(it.o+it.n)*120));
        if(buf.duration<.3||Math.abs(buf.duration-it.n*.024)>.04||!buf.getChannelData(0).some(x=>Math.abs(x)>.07))throw Error(it.t);
        pos+=it.n;n++;
      }
      if(bytes.byteLength!==pos*120)throw Error('extra bytes');
    }
    await ctx.close();return n;
  });
  assert.equal(count,56);
  await page.evaluate(()=>window.advanceTime(17));
  await startLive();
  await click('#gm-change');
  await click('#gm-break [data-plan=attack][data-choice=pick]');
  await click('[data-act=resume]');
  await page.evaluate(()=>window.advanceTime(17));
  await page.waitForTimeout(250);
  await page.waitForFunction(()=>calls.some(c=>c.includes('压上去')));
  await shot('cutin');
  await page.evaluate(()=>{PH.managerCutin.skip();window.advanceTime(17)});
  await page.setViewportSize({width:1132,height:509});
  const foul=await page.evaluate(()=>{
    const gm=PH.game,g=gm.G;
    gm.seed(1);
    gm.awardFreeThrows(3,2,false,{foulDef:0});
    window.advanceTime(660);
    return [g.ft.total,g.ft.coachTechnical,g.stats[0].pf,g.score[1],g.banner?.text];
  });
  assert.deepEqual(foul.slice(0,4),[3,true,1,0]);
  await page.waitForSelector('#ml-call[data-role=hot]:has-text("抗议过激")');
  await checkCall(0);
  await shot('protest');
  await page.waitForFunction(()=>calls.some(c=>c.startsWith('ref:教练技术犯规')));
  assert.equal(await page.locator('#spops #ml-call').count(),0);
  const ref=page.locator('#scorebar > #ml-call.ml-ref');
  assert.equal(await ref.textContent(),'教练技术犯规，加罚一球！');
  assert.equal(await ref.locator('*').count(),0);
  assert.equal(await ref.getAttribute('aria-label'),'裁判');
  for(const width of [1132,844,667,568,512]){
    if(width!==1132)await page.setViewportSize({width,height:width>=667?375:320});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const placement=await ref.evaluate(el=>{
      const r=el.getBoundingClientRect(),bar=el.parentElement.getBoundingClientRect();
      const clear=['pc0','pc1','poss','notice'].every(id=>{
        const b=document.getElementById(id).getBoundingClientRect();
        return r.bottom<=b.top || r.top>=b.bottom || r.left>=b.right || r.right<=b.left;
      });
      return {dx:(r.left+r.right-bar.left-bar.right)/2,gap:r.top-bar.bottom,clear};
    });
    assert.ok(Math.abs(placement.dx)<1 && placement.gap>0 && placement.clear,JSON.stringify({width,placement}));
    if(width===1132 || width===568)await shot(width===1132?'referee':'referee-phone');
  }
  await page.setViewportSize({width:1366,height:768});
  const after=await page.evaluate(()=>{
    const gm=PH.game,g=gm.G;
    for(let n=0;n<230 && g.ft;n++)window.advanceTime(100);
    const result=[g.stats[3].fta,g.stats[3].ftm,g.score[1],g.stats[0].pf,!!g.ft];
    gm.seed(1);gm.awardFreeThrows(3,2,false,{foulDef:0});
    return result.concat(g.ft.total);
  });
  assert.equal(after[0],3);assert.equal(after[1]||0,after[2]);
  assert.deepEqual(after.slice(3),[1,false,2]);
  await click('#gm-change');
  assert.match(await page.textContent('.mh-live'),/已吃技犯/);
  await click('.mh-live summary');await shot('timeout');
  console.log('PASS',count,'clips',foul,after,await page.evaluate(()=>calls));
  // 新一局通过实际计分回调触发场边语音，先后验证失分、叫好与趣味技能。
  await page.reload({waitUntil:'domcontentloaded'});
  await observe();
  await click('[data-hire="4"]');
  await page.evaluate(()=>{PH.audio.setVo(false)});
  await click('[data-act=tactics]');
  await page.waitForSelector('#ml-call');
  await page.waitForTimeout(350);assert.equal(await page.evaluate(()=>calls.length),0);
  await click('[data-act=cancel-plan]');
  await page.evaluate(()=>{PH.audio.setVo(true);window.advanceTime(17)});
  await startLive();
  await page.evaluate(()=>{
    PH.managerStaff.clear();
    const g=PH.game.G;g.h5.score(g.players[3],2,'lay','上篮',false);
    window.advanceTime(1100);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('防谁')));
  await checkCall(0);
  await shot('lost');
  await page.setViewportSize({width:844,height:390});
  await page.evaluate(()=>{for(let i=0;i<10;i++)window.advanceTime(17)});
  await checkCall(0);
  await shot('phone');
  for(const [width,height] of [[667,375],[568,320],[551,320],[512,320]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await checkCall(0);
    await shot('compact-'+width);
  }
  await page.setViewportSize({width:1132,height:509});
  await page.evaluate(()=>{for(let i=0;i<10;i++)window.advanceTime(17)});
  assert.deepEqual(await statPops(),[5],'经理人仅隐藏弹标，保留五类统计事件');
  await page.waitForTimeout(5300);
  await page.evaluate(()=>{
    const g=PH.game.G;g.h5.score(g.players[0],2,'lay','上篮',false);
    window.advanceTime(1100);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('这么硬')));
  await shot('praise');
  await page.emulateMedia({reducedMotion:'no-preference'});
  // 第三次接近比分的进球。验证真实回调按进球方顺序播放两种声线。
  await page.waitForTimeout(5300);
  await page.evaluate(()=>{
    const g=PH.game.G;g.h5.score(g.players[0],2,'lay','上篮',false);
    window.advanceTime(1100);
  });
  await page.waitForSelector('#ml-call[data-scene=duel][data-side="0"][data-role=hot]');
  const first=await page.locator('#ml-call p').textContent();
  await page.waitForFunction(t=>calls.includes('hot:'+t),first);
  assert.match(await page.locator('#ml-call strong').textContent(),/严主任 · 我方教练/);
  const frames=await page.locator('#ml-call canvas').evaluate(async el=>{
    const ctx=el.getContext('2d'),mouth=new Set(),wave=new Set();
    for(let i=0;i<9;i++){
      mouth.add(ctx.getImageData(36,44,16,12).data.join());
      wave.add(ctx.getImageData(216,6,36,28).data.join());
      await new Promise(ok=>setTimeout(ok,65));
    }
    return {mouth:mouth.size,wave:wave.size};
  });
  assert.ok(frames.mouth>1 && frames.wave>1,'口型与声波应随实际语音变化');
  await checkCall(0);
  await shot('duel-home');
  await page.waitForSelector('#ml-call[data-scene=duel][data-side="1"][data-role=comic]');
  const reply=await page.locator('#ml-call p').textContent();
  await page.waitForFunction(t=>calls.includes('comic:'+t),reply);
  assert.match(await page.locator('#ml-call strong').textContent(),/对方教练/);
  assert.deepEqual(await page.evaluate(()=>PH.game.G.score),[4,2]);
  await page.waitForTimeout(250);
  await checkCall(1);
  await shot('duel-away');
  console.log('PASS duel',first,reply);
  // 同一场结算多帧只能请求一次获胜录音，发言人必须是制胜球员。
  const wins=await page.evaluate(()=>{
    const g=PH.game.G,voices=[],vo=PH.audio.vo;
    PH.audio.vo=(k,e,...a)=>{if(e==='win')voices.push(k);return vo(k,e,...a)};
    g.score[0]=g.target-1;g.lastScorer=1;
    g.h5.score(g.players[1],2,'lay','上篮',false);
    window.advanceTime(3100);window.advanceTime(100);
    return voices;
  });
  assert.deepEqual(wins,['giannis']);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.reload({waitUntil:'domcontentloaded'});
  await observe();
  await click('[data-hire="10"]');
  await page.evaluate(()=>window.advanceTime(17));
  await startLive();
  await page.evaluate(()=>{
    const g=PH.game.G;g.stats[0].fga=(g.stats[0].fg||0)+1;window.advanceTime(34);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('织件球衣')));
  await shot('comic');
  await click('#gm-change');
  await page.evaluate(()=>window.advanceTime(17));
  assert.equal(await page.locator('#ml-call').count(),0);
  for(const menu of ['duel','t3']){
    await page.goto(origin+'/?menu='+menu+'&form=0&opening=0',{waitUntil:'domcontentloaded'});
    await click('#btn-start');
    await page.evaluate(()=>{if(PH.game.G.intro)PH.game.introEnd();window.advanceTime(1250)});
    assert.deepEqual((await statPops()).slice(1).sort(),['分+3','板+1','助+1','断+1','帽+1'].sort(),menu);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS mute, score, concede, flavor, pause, coach layout, 1V1 and 3V3 stat popups');
 }finally{await browser.close();await server?.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
