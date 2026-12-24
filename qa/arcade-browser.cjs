// 新建浏览器会话，仅允许同源读取。PH_GUANGZHOU=1 用于广州发布验收。
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const production = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = production ? null : await startServer({ port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:'' });
  const origin = production ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport:{width:1440,height:810}, serviceWorkers:'block' });
    page.setDefaultTimeout(production ? 120000 : 8000);
    await page.routeWebSocket('**/*', ws => ws.close());
    await page.route('**/*', route => {
      const req = route.request();
      if (!['GET','HEAD'].includes(req.method()) || new URL(req.url()).origin !== origin) return route.abort();
      return route.continue();
    });
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await page.addInitScript(() => localStorage.setItem('ph_autofs', 'off'));
    const shot = async name => {
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png')});
    };
    const click = s => page.locator(s).first().click();
    const resize = (width,height) => page.setViewportSize({width,height});
    const rect = s => page.locator(s).first().boundingBox();
    const color = s => page.locator(s).first().evaluate(el => getComputedStyle(el).color);
    const purple = 'rgb(218, 148, 255)';
    await page.goto(origin+'/?opening=0&form=0', {waitUntil:'domcontentloaded'});
    await page.waitForSelector('#home-live');
    await page.waitForFunction(() => PH.render.scene === 'sunset' && PH.game.G.mode === 'demo');
    const version = await page.evaluate(() => window.__V__);
    const lens = await page.evaluate(() => JSON.stringify(PH.render.CAMV));
    for (const loc of ['rooftop','bay','park','sunset']) {
      await click('#home-place'); await page.waitForFunction(id => PH.render.scene === id, loc);
    }
    for (let i=0; i<3; i++) await click('#home-lens');
    assert.equal(await page.evaluate(() => JSON.stringify(PH.render.CAMV)), lens);
    await page.waitForFunction(() => PH.game.G.time > 2);
    await click('#home-motion'); await page.waitForTimeout(90);
    const stop = await page.evaluate(() => PH.game.G.time);
    await page.waitForTimeout(130);
    assert.equal(await page.evaluate(() => PH.game.G.time),stop);
    await shot('01-落日天台'); await click('#home-motion');
    await click('#front-solo'); await click('[data-testid=solo-king]');
    // Simulate discarded 2D backing stores on a background tab, including a scrolled list.
    await resize(2560,1440);
    const grid = page.locator('#front-grid');
    const tile = grid.locator('.pkc').nth(90);
    if (!await tile.evaluate(c => c.classList.contains('on'))) await tile.click();
    else await tile.scrollIntoViewIfNeeded();
    assert(await grid.evaluate(g => {
      const cards = g.querySelectorAll('.pkc'), face = cards[90].querySelector('canvas');
      for (let n=0; n<16; n++) cards[91+n%3].click();
      cards[90].click();
      return face.isConnected && g.querySelector('.on') === cards[90] && g.querySelectorAll('[aria-haspopup=dialog]').length === 1;
    }));
    await page.evaluate(() => {
      const grid = document.querySelector('#front-grid');
      window.kingSnapshot = [grid.scrollTop, grid.querySelector('.on').dataset.pk];
      window.kingImages = () => {
        const box = grid.getBoundingClientRect();
        return [document.querySelector('#pick0 .fighter-body'), ...Array.from(grid.querySelectorAll('canvas')).filter(c => {
          const r = c.getBoundingClientRect();
          return r.top < box.bottom && r.bottom > box.top;
        })];
      };
      window.kingPainted = () => kingImages().length > 3 && kingImages().every(c =>
        c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i) => i%4 === 3 && v));
    });
    await page.waitForFunction(() => kingPainted());
    for (const event of ['visibilitychange','contextrestored','pageshow','focus']) {
      await page.evaluate(name => {
        for (const c of kingImages()) {
          c.getContext('2d').clearRect(0,0,c.width,c.height);
          if (name === 'contextrestored') c.dispatchEvent(new Event(name));
        }
        if (name !== 'contextrestored') (name === 'visibilitychange' ? document : window).dispatchEvent(new Event(name));
      }, event);
      await page.waitForFunction(() => kingPainted(), null, {timeout:2000});
      assert(await page.evaluate(() => {
        const g = document.querySelector('#front-grid');
        return g.scrollTop === kingSnapshot[0] && g.querySelector('.on').dataset.pk === kingSnapshot[1];
      }));
    }
    await shot('king-restored');
    await grid.evaluate(g => g.scrollTop=0);
    await page.waitForFunction(() => kingPainted());
    console.log('PASS king portraits after scroll, visibility, context restoration, pageshow and focus');
    await resize(1440,810);
    await click('#rating-button'); assert.equal(await page.locator('.rating-bands > div').count(),7);
    await shot('rating-guide');
    assert.deepEqual(await page.locator('.rating-bands span').allTextContents(),['紫','金','橙','蓝','绿','白','灰']);
    const classes = await page.evaluate(() => Array.from({length:100}, (_,n) => PH.vcl(n)));
    for (let n=0;n<100;n++) {
      const tier = [55,64,72,80,88,95].filter(start => n>=start).length;
      assert.equal(classes[n],'rating-'+['grey','white','green','blue','orange','gold','purple'][tier]);
    }
    await click('#rating-guide button');
    await click('#king-filters');await page.waitForSelector('#front-positions');await click('#king-filters');
    await click('[data-scope=leg]'); assert.equal(await page.locator('#front-grid [data-pk]').count(),50);
    await click('[data-scope=all]');
    await page.fill('#king-search','curry');
    const curry = '#front-grid [data-pk=curry]';
    if (!await page.locator(curry).evaluate(el => el.classList.contains('on'))) await click(curry);
    assert.equal(await color(curry+' .pko'),purple);
    await page.fill('#king-search','');
    await page.locator(curry).scrollIntoViewIfNeeded();
    assert.equal(await color('#pick0 .fighter-stats b'),purple);
    await shot('02-斗牛之王');
    for (const [w,h] of [[844,390],[390,844]]) {
      await resize(w,h); await page.waitForTimeout(200);
      const start = await rect('#btn-start'), link = await rect('#front-player-detail');
      assert(start.y+start.height<=h+1 && start.x+start.width<=w+1);
      assert(link.x+link.width<=start.x+1 || link.y+link.height<=start.y+1);
      await click('#front-player-detail');await page.waitForSelector('#pd-dialog[open]');
      await click('#pd-tab-attributes');await shot('03-属性-'+w);
      assert.equal(await page.locator('#pd-page [data-attr]').count(),6);
      await click('.pd-back');
    }
    await resize(1440,810);await click('#pick0');
    assert.equal(await page.locator('#pd-dialog [role=tab]').count(),5);
    await click('#pd-tab-attributes'); await shot('04-属性');
    await click('#pd-tab-badges'); await click('#pd-tab-moves'); await click('#pd-tab-career');
    await page.waitForSelector('.pd-season-scroll table'); await click('.pd-back');
    await click('#front-back'); await click('[data-testid=solo-1v1]');
    for (const [i,k] of [[0,'curry'],[1,'harden']]) {
      await click('[data-ma-side="'+i+'"]');
      await page.fill('#ma-search',k);
      const t = page.locator('[data-ma-pick="'+k+'"]');
      if (await t.getAttribute('aria-pressed')!=='true') await t.click();
    }
    await page.fill('#ma-search','');await click('#pick1 .fighter-name .pk-n');
    assert.match(await page.textContent('#pd-name'),/哈登/);await click('.pd-back');
    await shot('05-单挑选人');
    await click('#btn-start');
    await page.waitForFunction(() => PH.game.G.mode==='cpu');
    await page.evaluate(() => { if (PH.game.G.intro) PH.game.introEnd(); });
    await page.waitForSelector('#pc0 .pc-face');
    assert.notEqual(await page.evaluate(() => PH.render.scene),'sunset');
    await page.waitForTimeout(1100);
    assert.equal(await color('#pc0 .pc-id em'),purple);
    for (const id of ['#pc0','#pc1']) {
      assert.equal(await page.locator(id+' .pcg i').count(),9);
      assert(await page.locator(id+' .pcg i').evaluateAll(cells => cells.every(el => el.classList.contains(PH.vcl(parseInt(el.textContent))))));
    }
    await shot('06-场内卡片');
    for (const [id,pattern] of [['#pc0',/库里/],['#pc1',/哈登/]]) {
      await click(id+' .pc-face');await page.waitForSelector('#pd-dialog[open]');
      assert.match(await page.textContent('#pd-name'),pattern);
      const t = await page.evaluate(() => PH.game.G.time);
      await page.waitForTimeout(180);
      assert.equal(await page.evaluate(() => PH.game.G.time),t);
      await click('.pd-back');
      await page.waitForFunction(old => PH.game.G.time>old,t);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',origin,version.slice(0,41),'日落、镜头隔离、选人、五页签、七档、对局双卡和暂停返回');
  } finally { await browser.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
