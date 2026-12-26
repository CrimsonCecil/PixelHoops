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
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png'),animations:'allow'});
    };
    await page.goto(site+'/?mode=manager&opening=0&form=0&qa='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.equal(await page.evaluate(()=>window.__API_BASE__),site);
    // 本机档案准备前四站，决赛只设赛点，跑真实进球和终场。
    await page.evaluate(()=>{
      const m=PH.manager;
      for(let i=0;i<4;i++) { m.begin(); m.finish(0,[21,12+i]); m.choose(null); }
      PH.managerView.open();
    });
    await click('[data-act=start]');
    await page.evaluate(()=>{
      if(PH.game.G.intro) PH.game.introEnd();
      const g=PH.game.G;
      g.score[0]=20; g.score[1]=0;
      for(let i=0;i<150 && g.phase!=='over';i++) { window.advanceTime(5000); PH.managerCutin.skip(); }
      window.advanceTime(2500);
    });
    await page.waitForSelector('#gm-ceremony[open]');
    const champ=await state();
    assert.equal(champ.wins.length,5);
    assert.equal(champ.last.champion,true);
    assert.equal(await page.textContent('#gm-ceremony h2'),'恭喜通关');
    assert.ok((await page.textContent('#gm-ceremony p')).includes(champ.last.score.join(' – ')));
    assert.equal(await page.locator('#gm-ceremony canvas').count(),3);
    await page.waitForTimeout(3000);
    for(const [width,height] of [[1366,768],[390,844],[844,390],[320,568]]) {
      await page.setViewportSize({width,height});
      await shot('cup-'+width);
      assert.equal(await page.evaluate(()=>{
        const d=document.querySelector('#gm-ceremony');
        return d.scrollWidth<=innerWidth && d.scrollHeight<=innerHeight+1;
      }),true,'庆典完整可见 '+width);
    }
    await click('#gm-ceremony button');
    assert.equal(await page.textContent('#btn-again'),'查看冠军档案');
    await page.setViewportSize({width:1366,height:768});
    await click('#btn-again');
    await page.waitForSelector('.mc-archive');
    await shot('cup-record');
    assert.equal(await page.locator('[data-act=start]').count(),0);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('.mc-archive');
    assert.deepEqual(await state(),champ);
    await page.emulateMedia({reducedMotion:'reduce'});
    await click('[data-act=celebrate]');
    assert.equal(await page.locator('#gm-ceremony').evaluate(el=>el.getAnimations({subtree:true}).length),0);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#gm-ceremony',{state:'detached'});
    await click('[data-act=bonus]');
    await click('[data-reveal="0"]'); await click('.mg-sign:enabled'); await click('[data-act=swap]');
    await click('[data-act=start]');
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd();});
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    await click('#btn-pause'); await click('#gm-forfeit'); await click('#gm-forfeit-ok');
    await page.waitForSelector('.mc-archive');
    assert.equal((await state()).exhibitions,1);
    assert.deepEqual((await state()).wins,champ.wins);
    assert.equal(await page.locator('[data-act=bonus],[data-act=start]').count(),0);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('.mc-archive');
    assert.equal(await page.locator('[data-act=bonus],[data-act=start]').count(),0);
    await click('[data-act=ask]'); await click('[data-act=reset]');
    assert.equal((await state()).draftBoost,0);
    assert.deepEqual(errors,[]);
    console.log('PASS',site,'决赛自然终场，庆典四尺寸，战报，刷新，低动态重播，单场表演赛，保留冠军与新赛季');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
