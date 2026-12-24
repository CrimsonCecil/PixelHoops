const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// Reproduce a moving 1V1 camera. Measure browser callbacks independently of the HUD.
// PH_RENDER_BASELINE may point to an older render.js for a paired test on the same engine.
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname,'..') });
  const origin = 'http://127.0.0.1:' + server.port;
  const wk = process.env.PH_WEBKIT === '1';
  let browser;
  try {
    browser = wk ? await webkit.launch() : await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
    async function run(baseline) {
      const page = await browser.newPage({...devices['iPhone 13 Pro Max landscape'],
        viewport:{width:822,height:370}, reducedMotion:'reduce'});
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
      let intercepted = false;
      if (baseline) await page.route('**/js/render.js*', r => {
        intercepted = true;
        return r.fulfill({path:baseline, contentType:'text/javascript'});
      });
      await page.goto(origin+'/?perf=1&court=rooftop');
      const p = await require('./mobile-frame.cjs')(page);
      assert.equal(intercepted,!!baseline);
      await p.tap('#front-solo');
      await p.tap('[data-ma-pick="dirk"]');
      await p.tap('[data-ma-side="1"]');
      await p.fill('#ma-search','多尔特');
      await p.locator('#ma-search').blur();
      await p.tap('[data-ma-pick="dort"]');
      await p.tap('#btn-start');
      await p.waitForFunction(() => PH.game.G.phase === 'live' && PH.game.G.time > .65);
      assert.deepEqual(await p.evaluate(() => [PH.mobile, PH.render.scene, ...PH.game.G.players.map(pl=>pl.arch.key)]),
        [true,'rooftop','dirk','dort']);
      assert.equal(await p.textContent('#netstat-ping'),'本地');
      const stats = await p.evaluate(async () => {
        const times = [], xs = [], start = performance.now();
        let last = start, dir = '';
        const key = (type,code) => window.dispatchEvent(new KeyboardEvent(type, {code,key:code.slice(3).toLowerCase(),bubbles:true}));
        while (last - start < 5200) {
          const k = Math.floor((last - start) / 850) % 2 ? 'KeyA' : 'KeyD';
          if (k !== dir) { if (dir) key('keyup',dir); key('keydown',k); dir = k; }
          await new Promise(resolve => requestAnimationFrame(resolve));
          const now = performance.now();
          times.push(now-last); last = now; xs.push(PH.game.G.players[0].x);
        }
        key('keyup',dir);
        times.sort((a,b) => a-b);
        return {fps:+(1000 * times.length / (last-start)).toFixed(1), medianMs:times[Math.floor(times.length*.5)],
          p95Ms:times[Math.floor(times.length*.95)], distance:Math.max(...xs)-Math.min(...xs)};
      });
      assert(stats.distance > .25, 'player must move');
      console.log(wk ? 'WebKit' : 'Chromium', baseline ? 'baseline' : 'current', stats);
      if (process.env.PH_SHOTS) await page.screenshot({scale:'css',path:path.join(process.env.PH_SHOTS,baseline ? 'before.png' : 'after.png')});
      await page.setViewportSize({width:428,height:926});
      await p.waitForFunction(() => innerWidth === 926 && innerHeight === 428 && PH.render.W > 480);
      await page.setViewportSize({width:822,height:370});
      await p.waitForFunction(() => innerWidth === 822 && innerHeight === 370 && PH.render.W > 480);
      await p.tap('#btn-pause'); await p.tap('#btn-quit'); await p.waitForSelector('#front-solo');
      assert.deepEqual(errors,[]);
      await page.close();
    }
    if (process.env.PH_RENDER_BASELINE) await run(process.env.PH_RENDER_BASELINE);
    await run();
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
