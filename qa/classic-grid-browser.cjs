// 通过游戏自己的 Gamepad API 轮询验证。线上模式禁止写请求。
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path');
(async () => {
  const online = process.env.PH_GUANGZHOU === '1';
  const {startServer} = await import('../tencent/server.mjs');
  const server = online ? null : await startServer({port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:''});
  const origin = online ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  const errors = [];
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(online ? 90000 : 10000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{ if (r.status()>=400 && r.url().includes('/assets/teams/')) errors.push(r.url()); });
    await page.routeWebSocket('**/*',s=>s.close());
    await page.route('**/*',r=>{
      const req = r.request(), u = new URL(req.url());
      return u.origin === origin && ['GET','HEAD'].includes(req.method()) && !u.pathname.endsWith('.mp4') ? r.continue() : r.abort();
    });
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      const pad = {index:0,id:'Standard',connected:true,mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
      window.pressPad = async i=>{
        pad.buttons[i].pressed = true;
        await new Promise(requestAnimationFrame);
        pad.buttons[i].pressed = false;
        await new Promise(requestAnimationFrame);
      };
    });
    const press = async (key,selector)=>{
      await page.evaluate(i=>pressPad(i),{a:0,u:12,d:13,l:14,r:15}[key]);
      const result=await page.locator('#menu .pf').evaluate(b=>{
        const r=b.getBoundingClientRect(),box=b.closest('.classic-flow')?.getBoundingClientRect();
        return {html:b.outerHTML.slice(0,128), onscreen:r.width>0 && r.top>=-1 && r.bottom<=innerHeight+1 &&
          (!box?.height || r.top>=box.top-1 && r.bottom<=box.bottom+1)};
      });
      assert(result.onscreen && await page.locator('#menu .pf').evaluate((b,s)=>b.matches(s),selector),selector+' '+JSON.stringify(result));
    };
    const open=async (mode,width,height)=>{
      await page.setViewportSize({width,height});
      await page.goto(origin+'/?opening=0&form=0&menu='+mode,{waitUntil:'domcontentloaded'});
      await page.waitForSelector('#padtag:not(.hidden)',{state:'attached'});
      if (online) assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
      assert.equal(await page.locator('.classic-picker select').count(),0);
    };
    const shot=async name=>{
      if (!process.env.PH_SHOTS) return;
      await page.waitForSelector('#padtoast',{state:'hidden'});
      await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png')});
    };
    await open('king',1366,768);
    await press('d','[data-scope=pro]');
    await press('r','[data-scope=classic]');
    await press('a','[data-era="1990"]');
    await press('a','[data-season="1996"]');
    await press('a','[data-club="1996CHI"]');
    await press('r','[data-club="1996CLE"]');
    await press('l','[data-club="1996CHI"]');
    await press('a','[data-pk=y1996CHI_jordan]');
    await press('a','[data-pk=y1996CHI_jordan].on');
    await shot('king-bulls');
    const counts=await page.evaluate(()=>{
      let ids=[];
      for (const era of document.querySelectorAll('#king-era button')) {
        era.click();
        for (const year of document.querySelectorAll('#king-season button')) {
          year.click();
          const grid=document.querySelector('#king-club'), clubs=Array.from(grid.children);
          if (grid.scrollWidth>grid.clientWidth+1 || clubs.some(b=>!b.querySelector('img,.ma-monogram') ||
              b.title!==PH.history.describe(b.dataset.club) || b.dataset.club.slice(0,4)!==year.dataset.season))
            throw Error('bad grid '+year.dataset.season);
          ids.push(...clubs.map(b=>b.dataset.club));
        }
      }
      return [new Set(ids.map(k=>k.slice(0,4))).size,ids.length,new Set(ids).size,ids.every(k=>PH.history.historic(k))];
    });
    assert.deepEqual(counts,[80,1724,1724,true]);
    console.log('PASS',origin,'king, 80 seasons and 1724 badges');
    await open('duel',844,390);
    await page.focus('[data-pool=pro]');
    await press('r','[data-pool=classic]');
    await press('a','[data-era=best]');
    await press('r','[data-era="2020"]');
    await press('a','[data-season="2026"]');
    await press('r','[data-season="2025"]');
    await press('a','[data-club="2025CHI"]');
    await press('r','[data-club="2025CHO"]');
    await press('r','[data-club="2025CLE"]');
    await press('a','[data-ma-pick^=y2025CLE_]');
    await press('a','[data-ma-pick^=y2025CLE_][aria-pressed=true]');
    for (const k of 'dduuuu') await press(k,'#ma-flow button');
    await shot('landscape');
    await open('train',390,844);
    await page.click('[data-pool=classic]');
    await page.click('[data-era="1940"]');
    await page.click('[data-season="1947"]');
    await page.click('[data-club="1947CHS"]');
    const keys=await page.locator('#ma-list [data-ma-pick]').evaluateAll(list=>list.map(b=>b.dataset.maPick));
    assert(keys.length>=5 && keys.every(k=>k.startsWith('y1947CHS_')));
    assert(await page.locator('#ma-flow').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert(await page.locator('#ma-club button').evaluateAll(teams=>teams.every(b=>b.scrollWidth<=b.clientWidth+1)));
    await shot('first-season');
    assert.deepEqual(errors,[]);
    console.log('PASS gamepad, small screens, 1947 Chicago Stags');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
