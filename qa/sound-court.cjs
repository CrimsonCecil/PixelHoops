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
    for (const [mode,scene,score] of [['solo','menu','roof'],['t3','p3','corner'],['t5','p5','arena'],['train','train','training'],['duel','p1',null]]) {
      const page = await browser.newPage({serviceWorkers:'block'});
      page.setDefaultTimeout(online ? 110000 : 13000);
      const errors = [], ok = new Set();
      page.on('pageerror', e=>errors.push(e.message));
      page.on('response',r=>{if(r.ok()) ok.add(new URL(r.url()).pathname);});
      await page.route('**/*',r=>{
        const request = r.request(), u = new URL(request.url());
        if (u.origin !== site || !['GET','HEAD'].includes(request.method()) || u.pathname.endsWith('.mp4')) return r.abort();
        if (!online && mode === 'duel' && u.pathname.startsWith('/assets/sound/')) return r.abort();
        return r.continue();
      });
      await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
      if (!online) await page.addInitScript(()=>{
        window.played = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          played.push({d:this.buffer.duration,loop:this.loop,o:args[1]});
          return start.apply(this,args);
        };
      });
      await page.goto(site+'/?opening=0&form=0&menu='+mode,{waitUntil:'domcontentloaded'});
      await page.locator('#front-solo').waitFor({state:'attached'});
      assert.equal(await page.evaluate(()=>window.__API_BASE__),site);
      if (mode === 'solo') await page.getByTestId('solo-king').click();
      else await page.locator('#btn-start').click();
      await page.waitForFunction(s=>PH.audio.scene_ === s,scene);
      if (online) {
        await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/sound/kit.mp3')));
        if (score) await page.waitForFunction(id=>performance.getEntriesByType('resource').some(e=>e.name.includes('/sound/'+id+'.mp3')),score);
        for (const id of ['kit',score].filter(Boolean)) assert(ok.has('/assets/sound/'+id+'.mp3'),id);
      } else {
        if (score) await page.waitForFunction(()=>played.some(e=>e.loop && e.d>40));
        if (mode === 't3' || mode === 't5') {
          await page.waitForFunction(()=>played.some(e=>e.loop && Math.abs(e.d-11)<.07));
          await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/sound/roar.mp3')));
          await page.evaluate(()=>{
            PH.audio.play('pass'); PH.audio.play('catch'); PH.audio.play('cheer'); PH.audio.play('cheer2');
          });
          await page.waitForFunction(()=>played.some(e=>Math.abs(e.d-4.85)<.07));
          await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/sound/dunks.mp3')));
          const result=await page.evaluate(()=>{
            const before = played.length;
            for (const strength of [1,2,3]) PH.audio.play('dunk',strength);
            const offsets = played.slice(before).filter(e=>Math.abs(e.d-3)<.05).map(e=>e.o);
            const short=played.filter(e=>Math.abs(e.d-18)<.1);
            const count=played.length;
            PH.audio.setSfx(false); PH.audio.play('dunk',3); PH.audio.play('pass'); PH.audio.play('cheer2');
            return {short,offsets,muted:played.length===count,cheers:played.filter(e=>Math.abs(e.d-4.85)<.07).length};
          });
          assert.deepEqual(result.offsets,[.058,1.058,2.058]);
          assert(result.short.some(e=>[2,17].includes(Math.floor(e.o))) && result.short.some(e=>Math.floor(e.o)===3));
          assert(result.muted); assert.equal(result.cheers,1);
        }
        if (mode==='train') assert(!await page.evaluate(()=>played.some(e=>e.loop&&Math.abs(e.d-11)<.07)));
        if (mode==='duel') assert(await page.evaluate(()=>{
          const prior=played.length; PH.audio.play('pass'); return played.length>prior;
        }));
      }
      assert.deepEqual(errors,[]);
      console.log('PASS',site,mode,scene,[...ok].filter(x=>x.includes('assets/sound')).join(' '));
      await page.close();
    }
  } finally { await browser.close(); await server?.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
