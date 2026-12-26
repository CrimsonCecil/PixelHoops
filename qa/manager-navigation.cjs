// 本机内存服，或只读验证广州正式服。用实际方向键、模拟标准手柄及触屏交替操作，不直接调用界面事件。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const production = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = production ? null : await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),
    selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin = production ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port, errors = [];
    const page = await browser.newPage({viewport:{width:1280,height:720},hasTouch:true,
      serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(production ? 90000 : 6000);
    page.on('pageerror', e => errors.push(e.message));
    if (production) await page.routeWebSocket('**/*', socket => socket.close());
    await page.route('**/*', r => new URL(r.request().url()).origin === origin && ['GET','HEAD'].includes(r.request().method()) ? r.continue() : r.abort());
    await page.addInitScript(() => {
      localStorage.setItem('ph_autofs','off');
      localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],reserves:[],
        pack:null,coachPack:[23,14,6],wins:[],losses:0,plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0}));
      window.pad = {connected:true,index:0,id:'QA',mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad,null,null,null]});
    });
    const frame = () => page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const key = async code => { await page.keyboard.press(code); await frame(); };
    const pad = async name => {
      const i = {A:0,B:1,Y:3,Up:12,Down:13,Left:14,Right:15}[name];
      for (const pressed of [true,false]) {
        await page.evaluate(([i,pressed])=>{window.pad.buttons[i]={pressed,value:+pressed};},[i,pressed]);
        await frame();
      }
    };
    const focus = async selector => {
      const visible = await page.evaluate(()=>[...document.querySelectorAll('.pf,:focus-visible')]
        .filter(b=>b.offsetParent !== null).map(b=>b.id || b.outerHTML.slice(0,100)));
      assert.equal(visible.length,1,selector+' '+JSON.stringify(visible));
      assert.ok(await page.evaluate(s=>document.activeElement.matches(s) && document.activeElement.classList.contains('pf'),selector),
        selector+' '+JSON.stringify(visible));
    };
    const tap = selector => page.locator(selector).tap();
    const scroll = () => page.locator('#over .bx-wrap').evaluate(el=>el.scrollLeft);
    await page.goto(origin+'/?opening=0&form=0',{waitUntil:'domcontentloaded'});
    if (production) assert.equal(await page.evaluate(() => window.__API_BASE__), origin);
    await page.waitForSelector('#front-solo');
    // 首页默认选中本地开打，第一次向下就应移动到在线对战。
    await key('ArrowDown'); await focus('#front-online');
    await key('ArrowUp'); await focus('#front-solo'); await key('Enter');
    for (let i=0;i<3;i++) await pad('Down');
    await focus('#front-manager'); await pad('A');
    await focus('[data-hire="23"]'); await pad('Right'); await focus('[data-hire="14"]');
    await key('ArrowRight'); await focus('[data-hire="6"]'); await pad('A');
    assert.equal(await page.evaluate(()=>PH.manager.get().coachId),6);
    await focus('[data-act=start]');
    await key('ArrowUp'); await focus('[data-act=tactics]'); await key('Enter');
    await focus('[data-slot="0"]'); await pad('Right'); await focus('[data-slot="1"]');
    await pad('Down'); await pad('Down'); await focus('[data-choice=pick]');
    await key('Enter');
    assert.equal(await page.getAttribute('[data-choice=pick]','aria-pressed'),'true');
    await tap('button[data-token="0"]'); await key('Enter');
    assert.equal(await page.getAttribute('[data-slot="0"]','aria-pressed'),'false');
    assert.equal(await page.evaluate(()=>PH.manager.get().plan.attack),'auto');
    await pad('B'); await focus('[data-act=tactics]'); await key('Enter');
    await tap('[data-choice=pick]'); await tap('[data-act=apply]');
    assert.equal(await page.evaluate(()=>PH.manager.get().plan.attack),'pick');
    await key('ArrowDown'); await focus('[data-act=start]'); await key('Enter');
    await page.evaluate(()=>{ if (PH.game.G.intro) PH.game.introEnd(); });
    await page.waitForFunction(()=>PH.game.G.phase==='live');

    await key('Tab'); await focus('[data-act=resume]'); await key('ArrowUp');
    await focus('#gm-break [data-plan=defense]');
    await tap('#gm-break [data-mt-tab=matchups]'); await tap('#gm-break [data-mark="0"]');
    await pad('A'); await focus('#gm-break [data-mark="0"]');
    await tap('#gm-break [data-mark="0"]'); await tap('#gm-break [data-threat="1"]');
    await key('Enter'); await focus('#gm-break [data-mt-tab=matchups]');
    await pad('B');
    await page.waitForFunction(()=>!PH.managerCutin.active);
    await key('4'); await focus('#gm-stats-close');
    const time = await page.evaluate(()=>PH.game.G.time);
    await key('ArrowUp'); await focus('[data-bv="11cat"]');
    // 让开场就有空接统计列，确保高阶表可横滚，无需等待 AI 随机触发空接。
    const original = await page.evaluate(()=>{const s=PH.game.G.stats[0], old=s.alleyPass; s.alleyPass=1; return old;});
    await key('ArrowRight'); await key('Enter'); await focus('[data-bo=adv]');
    await page.evaluate(old=>{PH.game.G.stats[0].alleyPass=old;},original);
    const table = page.locator('#over .bx-wrap');
    const max = await table.evaluate(el=>el.scrollWidth-el.clientWidth);
    assert.ok(max>74,'高阶表未横向溢出');
    await key('ArrowDown'); await focus('#over .bx-wrap');
    await key('ArrowRight'); const x = await scroll(); assert.ok(x>0);
    await pad('Right'); assert.ok(await scroll()>x);
    await key('Enter'); await focus('#over .bx-wrap');
    await pad('Up'); await focus('#bx-bar button');
    for (const direction of [-1,1]) {
      await page.evaluate(x=>{window.pad.axes[2]=x;},direction);
      await page.waitForFunction(x=>Math.abs(document.querySelector('#over .bx-wrap').scrollLeft-x)<1,direction<0?0:max);
      await page.evaluate(()=>{window.pad.axes[2]=0;});
    }
    assert.equal(await page.evaluate(()=>PH.game.G.time),time);
    await pad('Y'); await page.waitForSelector('#over.hidden',{state:'attached'});
    await page.evaluate(()=>{
      for(let i=0;i<200 && PH.game.G.phase!=='over';i++) {
        if (PH.managerCutin.active) PH.managerCutin.skip();
        window.advanceTime(5000);
      }
      window.advanceTime(2500);
    });
    await page.waitForSelector('#over.gm-scoreboard:not(.gm-score-live):visible');
    await key('ArrowUp'); await focus('#btn-again');
    await key('ArrowUp'); await focus('[data-bv="9cat"]'); await key('Enter');
    await focus('[data-bv="9cat"].on');
    await pad('Right'); await pad('A'); await focus('[data-bv="11cat"].on');
    await key('ArrowDown'); await focus('#btn-again'); await key('Enter');
    await page.waitForSelector('#menu[data-view=manager]:visible');
    assert.deepEqual(errors,[]);
    console.log('PASS 经理人单焦点、触屏与手柄切换、赛中与终场导航、高阶表横滚 '+max+'px、返回球队');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
