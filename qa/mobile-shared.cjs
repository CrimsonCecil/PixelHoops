const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// No account, cloud saves, online rooms or configuration writes, including on the public preview.
(async () => {
  const live = process.env.PH_GUANGZHOU_MOBILE === '1';
  const server = live ? null : await (await import('../tencent/server.mjs')).startServer({
    port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname, '..')
  });
  const origin = live ? 'https://106.52.182.254:8443' : 'http://127.0.0.1:' + server.port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
    const page = await browser.newPage({ ...devices['iPhone 13'], reducedMotion:'reduce', serviceWorkers:'block' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', r => ['GET','HEAD'].includes(r.request().method()) &&
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await page.routeWebSocket('**/*', ws => ws.close());
    await page.goto(origin + '/?opening=0&form=0', { waitUntil:'domcontentloaded', timeout:60000 });
    const p = await require('./mobile-frame.cjs')(page);
    await p.waitForSelector('#front-solo');
    const data = await p.evaluate(() => {
      const { ARCH, lookOf } = PH.game;
      return {
        site:location.origin, api:window.__API_BASE__, mobile:PH.mobile, compare:!!PH.playerCompare,
        careers:Object.keys(PH.careerData.players).length, castle:lookOf(ARCH.castle).tiedLocks,
        amen:lookOf(ARCH.amen).style
      };
    });
    console.log(data);
    assert.equal(data.site, origin);
    assert.equal(data.api, origin);
    assert(data.mobile && data.compare && data.careers >= 566 && data.castle && data.amen === 'twists');
    const tap = s => p.locator(s).first().tap({timeout:5500});
    await tap('#front-solo');
    await p.fill('#ma-search','amen');
    await tap('[data-ma-pick=amen]');
    await tap('[data-ma-side="1"]');
    await p.fill('#ma-search','castle');
    await tap('[data-ma-pick=castle]');
    await p.fill('#ma-search','');
    for (const [width,height] of [[393,852],[320,568],[568,320],[667,375],[844,390]]) {
      await page.setViewportSize({width,height});
      await p.waitForFunction(() => ['ma-compare','ma-detail','ma-random','btn-start'].every(id => {
        if (innerWidth < innerHeight) return false;
        const e = document.getElementById(id), b = e.getBoundingClientRect();
        return b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 &&
          e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      }), null, {timeout:3000});
    }
    await tap('#ma-compare');
    assert.deepEqual(await p.locator('#pc-head canvas').evaluateAll(ns => ns.map(n => n.dataset.face)), ['castle','amen']);
    await tap('#pc-compare [data-group="2"]');
    assert.match(await p.locator('#pc-compare').innerText(), /跑扣[\s\S]*92/);
    await page.setViewportSize({width:375,height:667});
    await tap('#pc-compare [data-group="0"]');
    assert.match(await p.locator('#pc-compare').innerText(), /终结[\s\S]*89/);
    await tap('#pc-compare [data-exit]');
    await tap('[data-ma-side="0"]');
    await tap('#ma-detail');
    await tap('#pd-tab-attributes');
    const stat = p.locator('#pd-page [data-tip]').first();
    await stat.tap();
    assert.equal(await p.locator('#pd-dialog .pd-tip:visible').innerText(), await stat.getAttribute('data-tip'));
    await tap('#pd-tab-career');
    assert(await p.locator('#pd-page tr').count() >= 3);
    assert.deepEqual(errors, []);
    console.log('PASS mobile player comparison, touch hints, career data and orientation');
  } finally {
    await browser?.close();
    await server?.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
