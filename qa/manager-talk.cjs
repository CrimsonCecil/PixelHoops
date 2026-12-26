// 本机内存服。真实语音解码与技术罚球，固定随机种子只用于复现判罚。
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{
 const {startServer}=await import('../tencent/server.mjs');
 const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  const origin='http://127.0.0.1:'+server.port,errors=[];
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  const shot=async name=>{if(process.env.PH_SHOTS)await page.screenshot({path:path.join(process.env.PH_SHOTS,'talk-'+name+'.png')})};
  const click=selector=>page.locator(selector).first().click();
  await page.addInitScript(()=>{
    localStorage.setItem('ph_autofs','off');
    localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],reserves:[],pack:null,coachPack:[23,4,10],wins:[],losses:0,plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0}));
    window.calls=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      const box=document.getElementById('ml-call');
      if(box && this.buffer && this.buffer.duration>.3 && !args.length)window.calls.push(box.dataset.role+':'+box.querySelector('p').textContent);
      return start.apply(this,args);
    };
  });
  await page.goto(origin+'/?mode=manager&form=0&opening=0',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('[data-hire]');
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('.mh-risk').count(),1);
  const foil=()=>page.locator('.mh-card.rating-purple .purple-foil').evaluate(el=>getComputedStyle(el).animationName);
  assert.equal(await foil(),'none');
  assert.equal(await page.locator('.mh-card.rating-gold .purple-foil').count(),0);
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
  await click('[data-act=start]');
  await page.evaluate(()=>{
    if(PH.game.G.intro)PH.game.introEnd();
    window.advanceTime(1500);
  });
  await click('#gm-change');
  await click('#gm-break [data-plan=attack][data-choice=pick]');
  await click('[data-act=resume]');
  await page.evaluate(()=>window.advanceTime(17));
  await page.waitForTimeout(250);
  await page.waitForFunction(()=>calls.some(c=>c.includes('压上去')));
  await shot('cutin');
  await page.evaluate(()=>{PH.managerCutin.skip();window.advanceTime(17)});
  const foul=await page.evaluate(()=>{
    const gm=PH.game,g=gm.G;
    gm.seed(1);
    gm.awardFreeThrows(3,2,false,{foulDef:0});
    window.advanceTime(660);
    return [g.ft.total,g.ft.coachTechnical,g.stats[0].pf,g.score[1],g.banner?.text];
  });
  assert.deepEqual(foul.slice(0,4),[3,true,1,0]);
  await page.waitForSelector('#ml-call[data-role=hot]:has-text("抗议过激")');
  await shot('protest');
  await page.waitForFunction(()=>calls.some(c=>c.startsWith('ref:教练技术犯规')));
  await shot('referee');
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
  await click('[data-hire="4"]');
  await page.evaluate(()=>{PH.audio.setVo(false)});
  await click('[data-act=tactics]');
  await page.waitForSelector('#ml-call');
  await page.waitForTimeout(350);assert.equal(await page.evaluate(()=>calls.length),0);
  await click('[data-act=cancel-plan]');
  await page.evaluate(()=>{PH.audio.setVo(true);window.advanceTime(17)});
  await click('[data-act=start]');
  await page.evaluate(()=>{
    if(PH.game.G.intro)PH.game.introEnd();
    window.advanceTime(1900);
    PH.managerStaff.clear();
    const g=PH.game.G;g.h5.score(g.players[3],2,'lay','上篮',false);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('防谁')));
  await shot('lost');
  await page.waitForTimeout(5300);
  await page.evaluate(()=>{
    const g=PH.game.G;g.h5.score(g.players[0],2,'lay','上篮',false);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('这么硬')));
  await shot('praise');
  // 第三次接近比分的进球。验证真实回调按进球方顺序播放两种声线。
  await page.waitForTimeout(5300);
  await page.evaluate(()=>{
    const g=PH.game.G;g.h5.score(g.players[0],2,'lay','上篮',false);
  });
  await page.waitForSelector('#ml-call[data-scene=duel][data-side="0"][data-role=hot]');
  const first=await page.locator('#ml-call p').textContent();
  await page.waitForFunction(t=>calls.includes('hot:'+t),first);
  assert.match(await page.locator('#ml-call strong').textContent(),/严主任 · 我方教练/);
  await shot('duel-home');
  await page.waitForSelector('#ml-call[data-scene=duel][data-side="1"][data-role=comic]');
  const reply=await page.locator('#ml-call p').textContent();
  await page.waitForFunction(t=>calls.includes('comic:'+t),reply);
  assert.match(await page.locator('#ml-call strong').textContent(),/对方教练/);
  assert.deepEqual(await page.evaluate(()=>PH.game.G.score),[4,2]);
  await shot('duel-away');
  console.log('PASS duel',first,reply);
  await page.reload({waitUntil:'domcontentloaded'});
  await click('[data-hire="10"]');
  await page.evaluate(()=>window.advanceTime(17));
  await click('[data-act=start]');
  await page.evaluate(()=>{
    if(PH.game.G.intro)PH.game.introEnd();window.advanceTime(1400);
    const g=PH.game.G;g.stats[0].fga=(g.stats[0].fg||0)+1;window.advanceTime(34);
  });
  await page.waitForFunction(()=>calls.some(c=>c.includes('织件球衣')));
  await shot('comic');
  await click('#gm-change');
  await page.evaluate(()=>window.advanceTime(17));
  assert.equal(await page.locator('#ml-call').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS mute, score, concede, flavor, pause');
 }finally{await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
