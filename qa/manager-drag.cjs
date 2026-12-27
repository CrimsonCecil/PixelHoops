// 球队、赛前与暂停的鼠标和触屏拖动。使用本地内存服，不写入正式存档。
const assert=require('node:assert/strict'), path=require('node:path');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),
    selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',hasTouch:true});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const team=['curry','giannis','sengun'],reserves=['naw','yao'];
    await page.addInitScript(({team,reserves})=>{
      localStorage.setItem('ph_autofs','off');
      if(!localStorage.getItem('ph_manager_v1')) localStorage.setItem('ph_manager_v1',JSON.stringify({
        team,reserves,pack:null,coachId:6,wins:[],losses:0,exhibitions:0,last:null,
        rivals:[['jerome','coward','edey'],['cade','drobinson','tolusmith'],['amen','durant','jsmith'],
          ['y1986BOS_hjohnsde01','y1986BOS_bird','y1986BOS_mchale'],['y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01']],
        plan:{core:2,attack:'auto',defense:'auto',matchups:[2,0,1]}
      }));
    },{team,reserves});
    const shot=async name=>{
      if(process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'drag-'+name+'.png'),animations:'disabled'});
    };
    const click=s=>page.locator(s).click();
    const state=()=>page.evaluate(()=>PH.manager.get());
    const cards=()=>page.locator('[data-slot] canvas').evaluateAll(cs=>cs.map(c=>c.dataset.gmFace));
    const center=async sel=>{
      const box=await page.locator(sel).boundingBox();
      return {x:box.x+box.width/2,y:box.y+box.height/2};
    };
    const move=async sel=>{
      const p=await center(sel); await page.mouse.move(p.x,p.y,{steps:8});
    };
    const drag=async (source,target,check)=>{
      await move(source); await page.mouse.down(); await move(target);
      if(check) await check();
      await page.mouse.up();
      assert.equal(await page.locator('.mdr-active,.mdr-ghost,.mdr-over').count(),0);
    };
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('.mg-squad [data-slot]');
    const original=await state(), yao='[data-mb-reserve=yao]', big='[data-slot="2"]', point='[data-slot="0"]';
    assert.deepEqual(original.plan.matchups,[2,0,1]);
    await page.evaluate(()=>document.fonts.ready);
    const home=async()=>page.locator('.mg-squad:not(.mg-opponent) [data-detail]').evaluateAll(bs=>bs.map(b=>b.dataset.detail));
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
    await shot('home');
    await drag(point,'.mg-opponent [data-detail]:first-of-type');
    await drag(point,big,async()=>{await page.keyboard.press('Escape');await page.waitForSelector('.mdr-ghost',{state:'detached'});});
    assert.deepEqual(await state(),original);
    await drag(point,big,async()=>{await shot('home-swap');});
    assert.deepEqual(await home(),['sengun','giannis','curry']);
    assert.equal((await state()).plan.core,0);
    assert.deepEqual((await state()).plan.matchups,[1,0,2]);
    assert.equal(await page.locator('#pd-dialog[open]').count(),0);
    await click('[data-act=undo-office]');
    assert.deepEqual(await state(),original);
    await touch('touchStart',await center(yao));
    await touch('touchMove',await center(big));
    await touch('touchCancel');
    assert.deepEqual(await state(),original);
    await touch('touchStart',await center(yao));
    await touch('touchMove',await center(big));
    await page.waitForSelector('.mdr-over');
    await shot('home-touch');
    await touch('touchEnd');
    await page.waitForSelector('[data-act=undo-office]');
    assert.deepEqual(await home(),['curry','giannis','yao']);
    assert.equal((await state()).plan.core,-1);
    assert.deepEqual((await state()).reserves,['naw','sengun']);
    await shot('home-done');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('.mg-squad [data-slot]');
    assert.deepEqual(await home(),['curry','giannis','yao']);
    await drag(big,'[data-mb-reserve=sengun]');
    assert.deepEqual(await home(),team);
    await click(point);
    await page.waitForSelector('#pd-dialog[open]');
    await page.locator('.pd-back').click();
    await page.waitForSelector('#pd-dialog[open]',{state:'detached'});
    await click('[data-act=lineup]');
    await click('[data-lead="2"]'); await click('[data-act=apply]');
    assert.deepEqual(await state(),original);
    await click('[data-act=lineup]');
    await shot('ready');
    await drag(yao,'.mb-guide');
    await drag(yao,'[data-mb-reserve=naw]');
    await drag(point+' canvas',point+' .mb-name');
    await drag(yao,big,async()=>{await page.keyboard.press('Escape');await page.waitForSelector('.mdr-ghost',{state:'detached'});});
    assert.deepEqual(await cards(),team);
    assert.ok(await page.isDisabled('[data-act=undo]'));
    await drag(yao+' canvas',big+' canvas',async()=>{
      assert.deepEqual(await cards(),team);
      assert.match(await page.textContent('.mdr-ghost small'),/姚明.*申京.*93 → 94/);
      assert.equal(await page.locator('[data-slot="2"].mdr-over').count(),1);
      await shot('hover');
    });
    assert.deepEqual(await cards(),['curry','giannis','yao']);
    assert.deepEqual(await state(),original);
    assert.equal(await page.locator('[data-slot][aria-pressed=true]').count(),0);
    await shot('swapped');
    await drag(point,'[data-slot="1"]');
    assert.deepEqual(await cards(),['giannis','curry','yao']);
    await click('[data-act=undo]'); await click('[data-act=undo]');
    assert.deepEqual(await cards(),team);
    assert.deepEqual(await state(),original);
    await drag(big,yao);
    assert.deepEqual(await cards(),['curry','giannis','yao']);
    await page.locator('[data-act=cancel-plan]').first().click();
    assert.deepEqual(await state(),original);
    await click('[data-act=tactics]');
    assert.equal(await page.locator('.mb-lineup [data-slot]:visible').count(),3);
    assert.equal(await page.locator('[data-plan=attack]:visible').count(),5);
    await drag('[data-plan=core][data-choice="0"]','[data-plan=core][data-choice="1"]');
    assert.deepEqual(await state(),original);
    await page.locator('[data-act=cancel-plan]').first().click();
    await click('[data-act=lineup]');
    await page.emulateMedia({reducedMotion:'reduce'});
    for (const [width,height] of [[1280,720],[844,390],[320,620],[390,844]]) {
      await page.setViewportSize({width,height});
      await shot(width);
      const overflow=await page.evaluate(()=>[document.querySelector('#menu'),...document.querySelectorAll('.mb-lineup button,.mg-go,.mg-acts')]
        .filter(b=>b.clientWidth && b.scrollWidth>b.clientWidth+1).map(b=>b.className));
      assert.deepEqual(overflow,[],width+' 横向溢出');
    }
    await touch('touchStart',await center(yao));
    await touch('touchMove',await center(big));
    await touch('touchCancel');
    assert.deepEqual(await cards(),team);
    await touch('touchStart',await center(yao));
    await touch('touchMove',await center('[data-slot="2"]'));
    await page.waitForSelector('.mdr-over');
    assert.ok(await page.locator('.mdr-ghost').evaluate(g=>g.getBoundingClientRect().right<=innerWidth));
    await shot('touch');
    await touch('touchEnd');
    await page.waitForSelector('[data-mb-reserve=sengun]');
    assert.deepEqual(await cards(),['curry','giannis','yao']);
    await click('[data-act=undo]');
    await page.locator(yao).tap(); await page.locator(big).tap();
    await click('[data-act=apply]');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=lineup]');
    assert.deepEqual((await state()).team,['curry','giannis','yao']);
    assert.equal((await state()).plan.core,-1);
    await click('[data-act=lineup]');
    await click(point); await click(big);
    await click('[data-act=apply]');
    assert.deepEqual((await state()).plan.matchups,[1,0,2]);
    await page.setViewportSize({width:1366,height:768});
    await click('[data-act=start]');
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd()});
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    await click('#gm-change');
    await page.waitForSelector('#gm-break .mg-rotation');
    const liveA='[data-mb-slot="0"]', liveB='[data-mb-slot="1"]', spare='#gm-break [data-mb-reserve=naw]';
    const pending=()=>page.evaluate(()=>PH.T3.T.manager.rotation.pending);
    await click('#gm-break [data-mt-tab=matchups]');
    await drag(liveA,liveB);
    assert.equal(await pending(),null);
    await drag(spare,liveA,async()=>{await page.keyboard.press('Escape');await page.waitForSelector('.mdr-ghost',{state:'detached'});});
    assert.equal(await pending(),null);
    await click(liveB);
    await drag(liveA,spare,async()=>{await shot('timeout-drag');});
    assert.deepEqual(await pending(),[{slot:0,key:'naw'}]);
    assert.equal(await page.locator('#gm-break [data-defender="0"] canvas').getAttribute('data-gm-face'),'naw');
    assert.equal(await page.locator('#gm-break [data-mt-tab=matchups]').getAttribute('aria-pressed'),'true');
    await drag(spare,liveB);
    assert.deepEqual(await pending(),[{slot:0,key:'naw'}]);
    await touch('touchStart',await center('#gm-break [data-mb-reserve=sengun]'));
    await touch('touchMove',await center(liveB));
    await page.waitForSelector('.mdr-over');
    await touch('touchEnd');
    await page.waitForFunction(()=>PH.T3.T.manager.rotation.pending?.length===2);
    assert.deepEqual(await pending(),[{slot:0,key:'naw'},{slot:1,key:'sengun'}]);
    await click('[data-mb-cancel]');
    assert.equal(await pending(),null);
    assert.deepEqual(errors,[]);
    console.log('PASS 首发卡与替补拖放，预览、撤销、取消、保存、触屏及窄屏布局。');
  } finally {await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
