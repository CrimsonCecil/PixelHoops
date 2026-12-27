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
    assert((await page.locator('#form-comparison').innerText()).includes('每周 ±1 · 累计 ±6'));
    const issue=await page.evaluate(()=>({end:PH.RX.recent.end,base:PH.RX.season.asOf,players:PH.RX.recent.players,games:PH.RX.recent.games}));
    console.log(site,issue.end,issue.games,'games',await page.locator('#form-all').innerText());
    await page.evaluate(()=>document.fonts.ready);
    const checkColors = async () => {
      const colors = await list.locator('.fw-stat').evaluateAll(stats => stats.map(stat => {
        const color = selector => getComputedStyle(stat.querySelector(selector)).color;
        return [color('.fw-pair b'),color('em'),color('.fw-pair')];
      }));
      assert(colors.length && colors.every(([after, delta, before]) => after === delta && after !== before));
      assert.equal(new Set(colors.map(([color]) => color)).size, 2);
    };
    await checkColors();
    await shot('stars');
    const first=list.locator('summary').first();
    if(await first.count()) { await first.click(); assert(await list.locator('details[open] .fw-extra').isVisible()); await first.click(); }
    const detail=page.locator('#pd-dialog');
    if (await first.count()) {
      await first.locator('.fw-values').click();
      const key=await first.evaluate(el=>el.parentElement.dataset.player);
      await first.locator('canvas').click();
      await detail.waitFor();
      assert.equal(await detail.locator('#pd-name').innerText(),await page.evaluate(k=>PH.game.ARCH[k].full,key));
      assert.equal(await detail.locator('.pd-back').innerText(),'返回调整表');
      await detail.locator('#pd-tab-attributes').click();
      await detail.locator('[data-attr="5"]').click();
      assert.deepEqual(await detail.locator('.pd-stat > span').allTextContents(),['前板','后板']);
      await detail.locator('[data-attr="2"]').click();
      assert((await detail.locator('.pd-stat > span').allTextContents()).includes('传球'));
      assert(!/5V5/.test(await detail.locator('.pd-stats').innerText()));
      await shot('attributes');
      await page.keyboard.press('Escape');
      await detail.waitFor({state:'hidden'});
      assert(await list.locator('details[open] .fw-extra').isVisible());
    }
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
    await checkColors();
    const total=Number(await page.locator('#form-all span').innerText());
    assert.equal(await list.locator('[data-player]').count(),total);
    const key=await list.locator('[data-player]').first().getAttribute('data-player');
    for(const width of [320,390,720,725,820,1280]){
      await page.setViewportSize({width,height:width===820?390:800});
      assert(await list.evaluate(l=>l.scrollWidth<=l.clientWidth && Array.from(l.querySelectorAll('.fw-values')).every(v=>v.scrollWidth<=v.clientWidth+1)),'horizontal overflow at '+width);
    }
    await page.locator('#form-search').fill(key);
    assert(await page.locator('[data-player="'+key+'"]').isVisible());
    await list.locator('[data-player="'+key+'"] strong').tap();
    await detail.locator('.pd-back').tap();
    assert(await box.isVisible());
    assert.equal(await page.locator('#form-search').inputValue(),key);
    await page.keyboard.press('Escape'); await box.waitFor({state:'hidden'});
    assert(await home.isVisible());
    await page.setViewportSize({width:390,height:844});
    await home.click();
    await page.getByTestId('solo-king').click();
    const tile=page.locator('#front-grid [data-pk]:not(.on)').first();
    const who=await tile.getAttribute('data-pk');
    await tile.tap();
    await shot('king-mobile');
    for (const target of ['#front-grid .pkc.on','#front-player-detail','#pick0']) {
      // Read both boxes in one frame, including while focus scrolls the roster.
      const [gap,offset]=await page.locator('#front-roster-title').evaluate(el=>{
        const title=el.getBoundingClientRect(), link=el.nextElementSibling.getBoundingClientRect();
        return [link.left-title.right, Math.abs(title.top+title.height/2-link.top-link.height/2)];
      });
      assert(gap>=0 && gap<=14 && offset<3, JSON.stringify({gap,offset}));
      // 经典队选择器包裹了名单。收起时，详情入口仍须紧挨名单上方。
      assert(await page.locator('#front-roster > .front-target + #king-flow > #king-classic[hidden] + #front-grid').isVisible());
      await page.locator(target).click();
      await detail.waitFor();
      assert.equal(await detail.locator('#pd-name').innerText(),await page.evaluate(k=>PH.game.ARCH[k].full,who));
      assert.equal(await detail.locator('#pd-context').innerText(),'斗牛之王');
      assert(!await page.locator('#picker').isVisible());
      await detail.locator('.pd-back').click();
      assert(await page.locator('#front-grid [data-pk="'+who+'"].on').count());
      await page.setViewportSize({width:1280,height:800});
    }
    await shot('king');
    await goto('opening=0&form=0');
    const checkDetail=async()=>{
      await page.getByTestId('home-train').click();
      await page.locator('#ma-search').fill('jokic');
      await page.locator('[data-ma-pick="jokic"]').click();
      await page.locator('#ma-detail').click();
      const line=page.locator('#pd-dialog .pd-form').first();
      await line.waitFor();
      const text=await line.innerText();
      assert(text.includes('近 14 天') && !text.includes('赛季基准'));
      await shot('form-detail');
      return text;
    };
    await checkDetail();
    if(!online) {
      // New week. Change only Jokic. A player returning to baseline must appear too.
      const baseline=await page.evaluate(()=>PH.game.ARCH.jokic.close);
      const before={...issue,schema:1,previous:{},previousEnd:null};
      const evidence=Object.fromEntries(Object.entries(issue.players).map(([k,[g,m]])=>[k,[g,m,{}]]));
      evidence.jokic[2]={close:0,oreb:0,dreb:0,pac:-1};
      next=require('./form/advance.cjs')(require('./replay-record.cjs').load(),{
        before,evidence,end:'2026-12-13',gameIds:Array.from({length:75},(_,i)=>String(i+1))});
      await goto('menu=train');assert(!await box.isVisible());
      await goto('opening=0');await box.waitFor();
      assert.equal(await list.locator('[data-player]').count(),1);
      const item=list.locator('[data-player=jokic]');
      assert.equal(await item.locator('.fw-stat').count(),4);
      assert((await item.innerText()).includes('−1'));
      assert((await page.locator('#form-comparison').innerText()).includes('对比 12.11 期'));
      assert(Math.abs(await page.evaluate(()=>PH.game.ARCH.jokic.close)-baseline+.01)<.0001);
      assert.equal(await page.evaluate(()=>PH.game.ARCH.jokic.recent.changes.pac),-3);
      await page.keyboard.press('Enter');await box.waitFor({state:'hidden'});
      await goto('opening=0');assert(!await box.isVisible());
      assert((await checkDetail()).includes('-3'));
      next={...next,end:'2026-12-20'};
      next.players.jokic[2].pac=-4; // Two-point jump from the supplied previous -2 is invalid.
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
