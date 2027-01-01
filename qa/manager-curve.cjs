// 新浏览器本地存档，静音，只读同源。PH_GUANGZHOU=1 时复测广州。
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const path = require('node:path'), assert = require('node:assert/strict');
(async()=>{
  const live = process.env.PH_GUANGZHOU==='1';
  const server = live ? null : await (await import('../tencent/server.mjs')).startServer({
    port:0,host:'127.0.0.1',selfApi:true,staticDir:path.resolve(__dirname,'..'),dbFile:':memory:',turnSecret:'',turnHost:''
  });
  const origin = live ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const browser = await chromium.launch({headless:true,args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
    const errors=[], files=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{
      const u=new URL(r.url());
      if (r.ok() && u.search.includes('curve-v1')) files.add(u.pathname);
    });
    page.setDefaultTimeout(live?90000:18000);
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin &&
      ['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
    });
    const click = s=>page.locator(s).first().click();
    const lineups = ()=>page.evaluate(()=>{
      const m=PH.manager,r=m.get(),vs=m.opponent(r).keys,score=k=>PH.game.ARCH[k].ovr;
      return {team:r.team,vs,home:r.team.map(score),away:vs.map(score),
        route:[...document.querySelectorAll('.mg-route small')].map(n=>n.textContent)};
    });
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-reveal="0"]');
    assert.deepEqual(await page.evaluate(async()=>[window.__API_BASE__,(await (await fetch('/api/health')).json()).ok]),[origin,true]);
    assert.ok(files.has('/js/manager.js') && files.has('/js/managerview.js'));
    if (await page.locator('#gm-profile[open]').count()) await click('#gm-profile [data-cancel]');
    for (let i=0;i<3;i++) {
      await click('[data-reveal="0"]');
      const cards=await page.evaluate(()=>PH.manager.get().pack.map(k=>PH.game.ARCH[k].ovr));
      assert.ok(cards.every(v=>v>=74 && v<=78));
      await click('[data-card]');
    }
    await click('[data-hire]');
    await page.waitForSelector('[data-act=start]');
    const first=await lineups(), sum=r=>r.reduce((a,b)=>a+b,0);
    assert.ok(first.away.every(v=>v<80));
    assert.ok(Math.abs(sum(first.away)-sum(first.home))<=3);
    assert.deepEqual(first.route,['总评 '+Math.round(sum(first.away)/3),'待定','待定','待定','待定']);
    if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'首站.png')});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.deepEqual(await lineups(),first);
    await click('[data-act=start]');
    await page.waitForFunction(()=>PH.game.G.mode==='t3' && PH.game.G.players.length===6);
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.map(p=>p.arch.key)),first.team.concat(first.vs));
    assert.deepEqual(errors,[]);
    console.log('PASS',origin,JSON.stringify(first),'同源、三轮选秀、锁定首站、刷新、实战六人');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
