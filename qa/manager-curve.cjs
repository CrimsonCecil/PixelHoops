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
    const versions={'/js/manager.js':'manager-odds-v2','/js/managerview.js':'curve-v2','/js/managerdraft.js':'manager-odds-v2'};
    page.on('response',r=>{
      const u=new URL(r.url());
      if (r.ok() && versions[u.pathname] && u.search.includes(versions[u.pathname])) files.add(u.pathname);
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
    assert.ok(files.has('/js/manager.js') && files.has('/js/managerdraft.js') && files.has('/js/managerview.js'));
    if (await page.locator('#gm-profile[open]').count()) await click('#gm-profile [data-cancel]');
    assert.match(await page.locator('.md-top p').innerText(),/每组三人至少一名现役/);
    const counts=[];
    const griffin=await page.evaluate(()=>{
      const p=PH.game.ARCH.hgriffbl01, pack=PH.game.dunkPkg(p);
      return [p.ovr,Math.round(p.dunk*99),Math.round(p.vert*99),pack.cls,pack.S.poster,pack.S.tomahawk];
    });
    assert.deepEqual(griffin,[92,97,96,'ath',true,true]);
    for (let i=0;i<3;i++) {
      counts.push(await page.evaluate(()=>PH.manager.get().pack.filter(k=>PH.history.active(PH.game.ARCH[k])).length));
      assert.ok(counts[i]>=1,'选秀三人中至少一名现役');
      assert.equal(await page.locator('.mg-card .md-position').filter({hasText:'现役'}).count(),counts[i]);
      assert.equal(await page.locator('.mg-card .md-position').filter({hasText:'历史'}).count(),3-counts[i]);
      await click('[data-reveal="0"]');
      const cards=await page.evaluate(()=>PH.manager.get().pack.map(k=>PH.game.ARCH[k].ovr));
      assert.ok(cards.every(v=>v>=74 && v<=78));
      await click('[data-card]');
    }
    console.log({counts,griffin});
    await click('[data-hire]');
    await page.waitForSelector('[data-act=start]');
    const first=await lineups(), sum=r=>r.reduce((a,b)=>a+b,0);
    assert.deepEqual(first.route,['总评 '+Math.round(sum(first.away)/3),'待定','待定','待定','待定']);
    if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'首站.png')});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.deepEqual(await lineups(),first);
    const ratings=[];
    for (let i=0;i<5;i++) {
      const r=await lineups();
      ratings.push(r.away);
      assert.equal(r.route[i],'总评 '+Math.round(sum(r.away)/3));
      if (i<2) {
        const margin=sum(r.home)-sum(r.away);
        assert.ok(margin>0 && Math.abs(margin-[6,3][i])<=3,JSON.stringify({i,margin,r}));
        assert.ok(r.away.every(v=>v<80));
      } else {
        assert.ok(r.away.every(v=>v>=[80,83,86][i-2]));
        assert.ok(Math.abs(sum(r.away)-[86,89,92][i-2]*3)<=1);
      }
      await click('[data-act=start]');
      await page.waitForFunction(()=>PH.game.G.mode==='t3' && PH.game.G.players.length===6);
      assert.deepEqual(await page.evaluate(()=>PH.game.G.players.map(p=>p.arch.key)),r.team.concat(r.vs));
      if (i===4) break;
      // 仅在新建的浏览器本地档案模拟晋级，故意跳过所有补强，保证末三站不受低分首发拖累。
      assert.ok(await page.evaluate(()=>{
        const m=PH.manager;
        return m.finish(0,[21,18])?.win && m.get().pack.some(k=>PH.history.active(PH.game.ARCH[k])) && m.choose(null);
      }));
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('[data-act=start]');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',origin,JSON.stringify({home:first.home,ratings}),'同源、三轮选秀、刷新锁定、五站进场六人');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
