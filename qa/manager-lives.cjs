// 全新的本地经理人档案。广州模式只读同源静态文件，不向服务器提交对局、录像或设置。
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const path = require('node:path'), assert = require('node:assert/strict');
(async () => {
  const live = process.env.PH_GUANGZHOU === '1';
  const server = live ? null : await (await import('../tencent/server.mjs')).startServer({
    host:'127.0.0.1', port:0, dbFile:':memory:', staticDir:path.resolve(__dirname,'..'), selfApi:true
  });
  const site = live ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768}, serviceWorkers:'block'});
    const errors = [];
    page.on('pageerror', e=>{errors.push(e.message); console.log(e.message,e.stack.split('\n')[1]?.slice(-34));});
    page.setDefaultTimeout(live ? 90000 : 12000);
    await page.routeWebSocket('**/*', ws=>ws.close());
    await page.route('**/*', r=>new URL(r.request().url()).origin===site && ['GET','HEAD'].includes(r.request().method()) ? r.continue() : r.abort());
    await page.addInitScript(()=>{
      // 手柄导航另测，避免本机实际按键在测试中额外翻牌。
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
      localStorage.setItem('ph_autofs','off');
      if (!localStorage.getItem('ph_manager_v1')) localStorage.setItem('ph_manager_v1', JSON.stringify({
        team:['curry','giannis','sengun'], reserves:[], pack:null, wins:[], losses:0, last:null, coachId:6,
        exhibitions:0, plan:{attack:'auto',defense:'auto',core:-1}
      }));
    });
    const click = sel=>page.locator(sel).first().click();
    const state = ()=>page.evaluate(()=>PH.manager.get());
    const shot = async name=>{
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png'),animations:'disabled'});
    };
    const start = async ()=>{
      await click('[data-act=start]');
      await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); });
      await page.waitForFunction(()=>PH.game.G.phase==='live');
      assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(3).map(p=>p.arch.key)),saved.rivals[0]);
    };
    const reward = async n=>{
      await page.waitForSelector('.md-top');
      assert.match(await page.textContent('.md-top h2'),/第 1 站 · 再战补强/);
      const r = await state();
      assert.equal(r.lives,n); assert.equal(r.losses,3-n); assert.equal(r.wins.length,0);
      assert.equal(new Set(r.pack).size,3);
      assert.equal(await page.locator('.mg-head .mg-lives i:not(.x)').count(),n);
      await shot('reward-'+n);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('.md-top');
      assert.deepEqual(await state(),r,'刷新不补命，也不更换卡包');
      await click('[data-reveal="0"]');
      await click('.mg-sign:enabled'); await click('[data-act=swap]');
      await page.waitForSelector('[data-act=start]');
      assert.equal((await state()).reserves.at(-1),r.pack[0]);
    };
    await page.goto(site+'/?mode=manager&opening=0&form=0&qa='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.equal(await page.evaluate(()=>window.__API_BASE__),site);
    const saved = await state(); assert.equal(saved.lives,3);
    await shot('start'); await start();
    await click('#gm-change'); await click('#gm-break [data-act=forfeit]');
    const time = await page.evaluate(()=>PH.game.G.time);
    await shot('confirm'); await page.keyboard.press('Escape');
    await page.waitForSelector('#gm-break:not(.hidden)');
    assert.equal(await page.evaluate(()=>PH.game.G.time),time); assert.deepEqual(await state(),saved);
    await click('#gm-break [data-act=resume]');
    await click('#btn-pause'); await click('#gm-forfeit'); await click('#gm-forfeit-back');
    await page.waitForSelector('#gm-forfeit:visible'); assert.deepEqual(await state(),saved);
    await click('#gm-forfeit');
    await page.evaluate(()=>{const b=document.querySelector('#gm-forfeit-ok');b.click();b.click();});
    assert.equal((await state()).last.forfeit,true);
    await reward(2);
    console.log('PASS 两处取消不罚，连续确认只扣一次，首败补强刷新保留，再战原关');
    // 给对手赛点，保留真实投篮、入球和自然终场结算。
    await start();
    await page.evaluate(()=>{
      const g=PH.game.G;
      g.score[0]=0; g.score[1]=20;
      for (let i=0;i<150 && g.phase!=='over';i++) {window.advanceTime(5000);PH.managerCutin.skip();}
      window.advanceTime(2400);
    });
    await page.waitForSelector('#over.gm-scoreboard:not(.gm-score-live):visible');
    assert.equal((await state()).last.win,false);
    assert.equal(await page.textContent('#btn-again'),'抽卡再战');
    assert.equal(await page.locator('#over-title .mg-lives i:not(.x)').count(),1);
    await shot('normal-loss');
    await click('#btn-again'); await reward(1);
    console.log('PASS 第二败自然结算，剩一命，签下第二名替补');
    await page.setViewportSize({width:844,height:390});
    await start(); await click('#gm-change');
    await click('#gm-break [data-act=forfeit]');
    assert.match(await page.textContent('#gm-forfeit-note'),/最后一条命/);
    await shot('last-life'); await click('#gm-forfeit-ok');
    await page.waitForSelector('.mg-ended');
    const ended=await state();
    assert.equal(ended.lives,0); assert.equal(ended.losses,3); assert.equal(ended.pack,null);
    await shot('ended');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('.mg-ended');
    assert.deepEqual(await state(),ended); assert.equal(await page.locator('[data-act=start]').count(),0);
    await page.setViewportSize({width:390,height:844});
    await shot('ended-phone');
    assert.ok(await page.evaluate(()=>document.querySelector('#menu').scrollWidth<=innerWidth));
    await click('[data-act=reset]'); await page.waitForSelector('.md-top');
    const fresh=await state();
    assert.equal(fresh.losses,0);assert.equal(fresh.lives,3);assert.equal(fresh.team.length,0);
    assert.equal(fresh.pack.length,3);
    assert.notDeepEqual(fresh.rivals[0],saved.rivals[0]);
    await shot('new-draft');
    assert.deepEqual(errors,[]);
    console.log('PASS '+site+' 第三败结束本届，没有卡包或重试，刷新后保留战绩，重选恢复三命');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
