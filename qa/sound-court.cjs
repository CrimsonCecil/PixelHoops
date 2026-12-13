// Same-origin GET-only check. Instrument Web Audio only in the isolated local build.
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const online = process.env.PH_GUANGZHOU === '1';
  const server = online ? null : await (await import('../tencent/server.mjs')).startServer({
    host:'127.0.0.1', port:0, dbFile:':memory:', staticDir:path.resolve(__dirname,'..'), selfApi:true });
  const site = online ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
  try {
    for (const [mode,scene] of [['solo','menu'],['t3','p1'],['t5','p5'],['train','p1'],['duel','p1']]) {
      const page = await browser.newPage({serviceWorkers:'block'});
      page.setDefaultTimeout(online ? 110000 : 13000);
      const errors = [], soundRequests = [];
      page.on('pageerror', e=>errors.push(e.message));
      await page.route('**/*',r=>{
        const request = r.request(), u = new URL(request.url());
        if (u.origin !== site || !['GET','HEAD'].includes(request.method()) || u.pathname.endsWith('.mp4')) return r.abort();
        if (u.pathname.startsWith('/assets/sound/')) soundRequests.push(u.pathname);
        return r.continue();
      });
      await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
      if (!online) await page.addInitScript(()=>{
        window.played = [];
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function(...args) {
          played.push(this.type);
          return start.apply(this,args);
        };
      });
      await page.goto(site+'/?opening=0&form=0&menu='+mode,{waitUntil:'domcontentloaded'});
      await page.locator('#front-solo').waitFor({state:'attached'});
      assert.equal(await page.evaluate(()=>window.__API_BASE__),site);
      if (mode === 'solo') await page.getByTestId('solo-king').click();
      else await page.locator('#btn-start').click();
      await page.waitForFunction(s=>PH.audio.scene_ === s,scene);
      if (!online) {
        const result = await page.evaluate(() => {
          const play = name => {
            const n = played.length;
            PH.audio.play(name);
            return played.slice(n);
          };
          const bounce = play('bounce'), dunk = play('dunk'), pass = play('pass'), caught = play('catch');
          PH.audio.setSfx(false);
          return {bounce, dunk, pass, caught, muted: play('dunk').concat(play('bounce'))};
        });
        assert.deepEqual(result, {
          bounce: ['sine'], dunk: ['sine','sawtooth','square'], pass: ['sine'], caught: ['sine'], muted: []
        });
      }
      assert.deepEqual(soundRequests, []);
      assert.deepEqual(errors, []);
      console.log('PASS',site,mode,scene);
      await page.close();
    }
  } finally { await browser.close(); await server?.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
