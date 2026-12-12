// Live mode only reads Guangzhou assets. Synthetic update, storage and failure cases run locally.
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path');
(async () => {
  const online = process.env.PH_GUANGZHOU === '1';
  const server = online ? null : await (await import('../tencent/server.mjs')).startServer({
    port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),dbFile:':memory:',selfApi:true});
  const site = online ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const errors = [];
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1320,height:820},serviceWorkers:'block',hasTouch:true});
    page.setDefaultTimeout(online ? 150000 : 9000);
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    page.on('pageerror',e=>errors.push(e.message));
    let next;
    await page.route('**/*',r=>{
      const req=r.request(), u=new URL(req.url());
      if(u.origin!==site || !['GET','HEAD'].includes(req.method()))return r.abort();
      if(!online && u.pathname==='/api/player-form' && next) return r.fulfill({json:next});
      return r.continue();
    });
    const box=page.locator('#form-dialog'), list=page.locator('#form-list'), home=page.locator('#front-solo');
    const goto=async (query='')=>{
      await page.goto(site+'/?'+query,{waitUntil:'domcontentloaded'});
      await home.waitFor({state:'attached'});
      assert.equal(await page.evaluate(()=>window.__API_BASE__),site);
    };
    const shot=async name=>{ if(process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,(online?'gz-':'local-')+name+'.png')}); };
    await goto(online?'opening=0&verify='+Date.now():'');
    if(!online) {
      await page.locator('#opening').waitFor();assert(!await box.isVisible());
      await page.locator('#opening-skip').click();
    }
    await box.waitFor();
    assert.equal(await list.locator('[data-player]').count(),6);
    assert(!/T00/.test(await page.locator('#form-period').innerText()));
    const issue=await page.evaluate(()=>({end:PH.RX.recent.end,base:PH.RX.season.asOf,players:PH.RX.recent.players,games:PH.RX.recent.games}));
    console.log(site,issue.end,issue.games,'games',await page.locator('#form-all').innerText());
    await page.evaluate(()=>document.fonts.ready);
    await shot('stars');
    const first=list.locator('summary').first();
    if(await first.count()) { await first.click(); assert(await list.locator('details[open] .fw-extra').isVisible()); await first.click(); }
    await page.locator('#form-done').click();
    await box.waitFor({state:'hidden'});
    await home.waitFor();
    assert(await page.locator('#btn-form').isVisible());
    if(!online) {
      await goto('opening=0');assert(!await box.isVisible());
    }
    await page.locator('#btn-form').click(); await box.waitFor();
    await page.setViewportSize({width:390,height:844});await shot('phone');
    await page.locator('#form-all').tap();
    const total=Number(await page.locator('#form-all span').innerText());
    assert.equal(await list.locator('[data-player]').count(),total);
    const key=await list.locator('[data-player]').first().getAttribute('data-player');
    for(const width of [320,390,720,725,820,1280]){
      await page.setViewportSize({width,height:width===820?390:800});
      assert(await list.evaluate(l=>l.scrollWidth<=l.clientWidth && Array.from(l.querySelectorAll('.fw-values')).every(v=>v.scrollWidth<=v.clientWidth+1)),'horizontal overflow at '+width);
    }
    await page.locator('#form-search').fill(key);
    assert(await page.locator('[data-player="'+key+'"]').isVisible());
    await page.keyboard.press('Escape'); await box.waitFor({state:'hidden'});
    assert(await home.isVisible());
    if(!online) {
      // New week. Change only Jokic. A player returning to baseline must appear too.
      const baseline=await page.evaluate(()=>PH.game.ARCH.jokic.close);
      const {players,end}=issue;
      const previous=Object.fromEntries(Object.entries(players).map(([k,row])=>[k,row[2]]));
      next={...issue,schema:1,previous,previousEnd:end,end:'2026-12-13',players:structuredClone(players)};
      next.players.jokic[2]={close:-2};
      await goto('menu=train');assert(!await box.isVisible());
      await goto('opening=0');await box.waitFor();
      assert.equal(await list.locator('[data-player]').count(),1);
      const item=list.locator('[data-player=jokic]');
      assert.equal(await item.locator('.fw-stat').count(),4);
      assert((await item.innerText()).includes('−3'));
      assert(Math.abs(await page.evaluate(()=>PH.game.ARCH.jokic.close)-baseline+.03)<.0001);
      await page.keyboard.press('Enter');await box.waitFor({state:'hidden'});
      await goto('opening=0');assert(!await box.isVisible());
      next={...next,end:'2026-12-20',players:{jokic:[1,2,{close:99}]}};
      await goto('opening=0');assert(!await box.isVisible());
      assert.equal(await page.evaluate(()=>PH.RX.recent.end),'2026-12-13');
      await goto('form=1');await box.waitFor();await page.locator('#form-close').click();
      await page.evaluate(()=>localStorage.clear());next=null;
      await goto('menu=t3');assert(!await box.isVisible());
      await goto('opening=0');await box.waitFor();
      await page.evaluate(()=>{const buttons=Array.from({length:17},(_,i)=>({pressed:i===1,value:i===1?1:0}));
        Object.defineProperty(navigator,'getGamepads',{value:()=>[{index:0,id:'Test',connected:true,mapping:'standard',axes:[0,0,0,0],buttons}]});});
      await box.waitFor({state:'hidden'});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS weekly ratings, highlights, expansion, filters, keyboard, touch, dismissal and home re-entry');
  }finally{await browser.close();await server?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
