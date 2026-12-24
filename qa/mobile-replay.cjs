const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname,'..')});
  const url = 'http://127.0.0.1:' + server.port + '/?perf=1&court=rooftop';
  const wk = process.env.PH_WEBKIT === '1';
  let browser;
  try {
    browser = wk ? await webkit.launch() : await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
    async function run(baseline) {
      const page = await browser.newPage({...devices['iPhone 13 Pro Max landscape'],viewport:{width:910,height:350}});
      const errors = [];
      page.on('pageerror',e => {errors.push(e.message);console.error(e.stack);});
      page.setDefaultTimeout(9000);
      if (baseline) await page.route('**/js/render.js*',r => r.fulfill({path:baseline,contentType:'text/javascript'}));
      await page.goto(url);
      const p = await require('./mobile-frame.cjs')(page);
      await p.tap('#front-solo'); await p.tap('#btn-start');
      await p.waitForFunction(() => PH.game.G.phase === 'live');
      const stats = await p.evaluate(async () => {
        const gm = PH.game, G = gm.G, R = PH.render;
        gm.seed(10);
        gm.newGame({mode:'cpu',arch0:'curry',arch1:'lebron',target:11,intro:'off'});
        for (let i=0;i<230;i++) gm.tick(1/60,() => ({...gm.t5.zeroInp(),mx:i<135?.7:-.6,my:.5}));
        const clip = G.rec.slice(), q = {t:G.time-1,pid:0,k:'fall',x:0,y:8,z:1};
        if (!gm.rpPreview.start(clip,q) || !gm.rpPreview.tick(0)) throw Error('Missing clip');
        const samples = [];
        let last = 0, begin = 0;
        while (last-begin < 2200) {
          await new Promise(r => requestAnimationFrame(r));
          if (!G.replay?.view?.rc) throw Error('No replay camera after '+samples.length+' frames');
          const now = performance.now();
          if (last) samples.push(now-last); else begin = now;
          last = now;
        }
        const fps = 1000*samples.length/(last-begin);
        samples.sort((a,b) => a-b);
        return {fps:+fps.toFixed(1), p95:samples[Math.floor(samples.length*.95)], yaw:R.cam.yaw};
      });
      console.log(baseline?'before':'after',stats);
      assert(Math.abs(stats.yaw)>.1);
      if (process.env.PH_SHOTS) await page.screenshot({scale:'css',path:path.join(process.env.PH_SHOTS,baseline?'rp-old.png':'rp-new.png')});
      if (!baseline) {
        const result = await p.evaluate(() => {
          const R=PH.render, G=PH.game.G, hashes=[];
          for (const angle of [0,28,90,180,270,332,28]) {
            PH.TUNE.set('l1_rpAngle',angle); R.render(G,0);
            const a=R.getCtx().getImageData(0,0,R.W,R.H).data;
            let hash=13;
            for (let i=0;i<a.length;i+=4) {
              if (a[i+3] !== 255) throw Error('unpainted pixel');
              hash=Math.imul(hash^a[i],16777619);
            }
            hashes.push(hash);
          }
          return hashes;
        });
        assert.equal(new Set(result.slice(0,6)).size,6);
        assert.equal(result[1],result[6]);
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
    if (process.env.PH_RENDER_BASELINE) await run(process.env.PH_RENDER_BASELINE);
    await run();
  } finally { await browser?.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
