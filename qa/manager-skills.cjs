// 浏览器验收：旧档补签、断点续选、手机和桌面卡片、场上触发、补强重抽。
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',reducedMotion:'reduce'});
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
    page.setDefaultTimeout(8000);
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const shot=async name=>{
      if(process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'mh-'+name+'.png'),animations:'disabled'});
    };
    const click=sel=>page.locator(sel).click(), resize=(width,height)=>page.setViewportSize({width,height});
    const state=()=>page.evaluate(()=>PH.manager.get());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      if(!localStorage.getItem('ph_manager_v1')) localStorage.setItem('ph_manager_v1',JSON.stringify({
        team:['curry','giannis','sengun'],reserves:['naw','yao'],wins:[],losses:2,pack:null,exhibitions:0,last:null,
        plan:{core:0,attack:'pick',defense:'arc'}
      }));
    });
    const url=origin+'/?mode=manager&form=0&opening=0';
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-hire]');
    const old=await state();
    assert.equal(old.losses,2);assert.deepEqual(old.team,['curry','giannis','sengun']);
    assert.deepEqual(old.reserves,['naw','yao']);assert.equal(new Set(old.coachPack).size,3);
    assert.ok(await page.evaluate(()=>PH.manager.begin()===null&&!PH.manager.hire(PH.managerSkills.staff.find(d=>!PH.manager.get().coachPack.includes(d.id)).id)));
    await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('[data-hire]');
    assert.deepEqual(await state(),old);
    await page.evaluate(()=>{
      const m=PH.manager;
      localStorage.setItem(m.key,JSON.stringify({...m.get(),coachPack:[23,14,10]}));PH.managerView.open();
    });
    await page.evaluate(()=>document.fonts.ready);
    for(const [w,h] of [[1366,768],[1920,1080],[390,844],[320,640],[844,390],[1280,720]]){
      await resize(w,h);
      const rect=await page.evaluate(()=>{
        const cards=[...document.querySelectorAll('.mh-card')];
        return {scroll:document.querySelector('#menu').scrollWidth,buttons:cards.map(c=>c.querySelector('button').getBoundingClientRect().bottom),
          correct:cards.every(c=>c.classList.contains(PH.vcl(PH.managerSkills.get(+c.dataset.coachCard).ovr))&&c.querySelector('[data-coach-face]')&&c.scrollWidth<=c.clientWidth+1)};
      });
      await shot('draft-'+w);
      assert.ok(rect.scroll<=w+1&&rect.correct&&rect.buttons.length===3&&(w===320||Math.max(...rect.buttons)<=h),JSON.stringify({w,...rect}));
    }
    await click('[data-hire="23"]');
    await page.waitForSelector('.mh-signed');
    assert.equal((await state()).coachId,23);
    await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('.mh-signed');
    await page.mouse.move(0,0);await shot('team');
    await resize(390,844);await shot('team-mobile');
    await resize(1366,768);
    // 使用会命中三分的回合，检验专属提示期间不会被场边喊话盖住。
    await page.evaluate(()=>{PH.game.seed(1);window.advanceTime(17)});
    await click('[data-act=start]');
    const match=await page.evaluate(()=>{
      const g=PH.game.G;
      if(g.intro) PH.game.introEnd();
      for(let i=0;i<400 && g.winner<0 && !document.getElementById('mh-trigger');i++){
        window.advanceTime(500);PH.managerCutin.skip();
      }
      return {score:g.score,triples:g.stats.slice(0,3).reduce((n,s)=>n+s.tp,0)};
    });
    assert.ok(match.score[0]>=3&&match.triples>0,JSON.stringify(match));
    await page.waitForTimeout(1100);
    await page.waitForSelector('#mh-trigger');
    assert.equal(await page.locator('#ml-call.ml-comic').count(),0);
    assert.match(await page.textContent('#mh-trigger'),/三分返现/);
    await shot('live');
    await click('#gm-change');
    await page.waitForSelector('#gm-break .mh-live');
    assert.match(await page.textContent('#gm-break .mh-live'),/生效中/);
    await shot('pause');
    await click('.mh-live summary');
    assert.ok(await page.locator('.mh-live p').isVisible());
    assert.match(await page.textContent('.mh-live p'),/持球速度/);
    await click('.mh-live summary');
    await resize(390,844);await shot('pause-mobile');
    await resize(1366,768);await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    await page.evaluate(()=>{
      const m=PH.manager;
      localStorage.setItem(m.key,JSON.stringify({...m.get(),coachId:14}));m.sync();m.begin();m.finish(0,[21,14]);PH.managerView.open();
    });
    const pack=(await state()).pack;
    await page.waitForSelector('[data-act=redraw]');
    await click('[data-reveal=all]');await page.waitForTimeout(650);await shot('redraw');
    await resize(390,844);await shot('redraw-mobile');
    await click('[data-act=redraw]');
    assert.equal(await page.locator('[data-act=redraw]').count(),0);
    assert.equal(await page.locator('.mg-card[data-state=sealed]').count(),3,'重抽后须手动翻牌');
    const newer=await state();
    assert.ok(newer.pack.every(k=>!pack.includes(k)));
    await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('[data-card]',{state:'attached'});
    assert.deepEqual(await state(),newer);
    assert.equal(await page.locator('[data-act=redraw]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('经理人存档、签约、触发和补强通过');
  } finally {await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
