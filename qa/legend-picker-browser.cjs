// Read-only front-end test. Set PH_GUANGZHOU=1 to verify the production entry after deployment.
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path');
(async()=>{
  const online = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = online ? null : await startServer({port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:''});
  const origin = online ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const errors = [];
  let browser;
  try {
    browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
    const page = await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
    page.on('pageerror', e=>errors.push(e.message));
    await page.route('**/*', r=>{
      const req = r.request(), url = new URL(req.url());
      if (url.origin !== origin || !['GET','HEAD'].includes(req.method()) || url.pathname.endsWith('.mp4')) return r.abort();
      return r.continue();
    });
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    page.setDefaultTimeout(online?180000:18000);
    const shot = async key => { if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,key+'.png')}); };
    await page.goto(origin+'/?form=0&opening=0&verify='+Date.now(), {waitUntil:'domcontentloaded'});
    assert.equal(new URL(page.url()).origin,origin);
    if (online) assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
    await page.getByTestId('home-train').click();
    await page.locator('#ma-pool [data-pool="LEG"]').click();
    const cards = page.locator('#ma-list [data-ma-pick]');
    const keys = await cards.evaluateAll(items=>items.map(x=>x.dataset.maPick));
    console.log(origin,keys.length,'legend cards',keys.join(' '));
    if (online) await shot('guangzhou-pool');
    assert.equal(new Set(keys).size,197);
    assert.equal(keys.length,197);
    await page.locator('[data-ma-pick="wilt"]').click();
    await shot('legend-pool');
    const people = await page.evaluate(()=>PH.game.ROSTER.map(k=>PH.game.ARCH[k])
      .filter(a=>PH.history.legend(a)).map(a=>({key:a.key,name:a.full,skill:a.skill.name,condition:a.skill.cond,season:a.peakSeason})));
    assert.equal(people.length,197);
    for (const a of people) {
      assert(keys.includes(a.key),a.key);
      if (!['iverson','rodman','kidd','wilt','russell','melo'].includes(a.key)) continue;
      await page.locator('[data-ma-pick="'+a.key+'"]').click();
      await page.locator('#ma-detail').click();
      const dialog=page.locator('#pd-dialog');
      await dialog.waitFor();
      assert((await dialog.textContent()).includes(a.name),a.name);
      await dialog.locator('.pd-skill summary').click();
      const skillText=await dialog.locator('.pd-skill').innerText();
      assert(skillText.includes(a.skill) && skillText.includes(a.condition),a.name+' '+skillText);
      await shot('skill-'+a.key);
      if (a.season) {
        await page.locator('#pd-tab-career').click();
        const history=await dialog.textContent();
        assert(!history.includes('NaN') && history.includes('生涯') && history.includes('场均'),a.key);
        await shot('career-'+a.key);
      }
      await dialog.locator('.pd-close').click();
    }
    if (!online) {
      // Inject the cue only in the isolated local test, never on a production client.
      await page.locator('[data-ma-pick="jordan"]').click();
      await page.locator('#btn-start').click();
      await page.waitForFunction(()=>PH.game.G.mode==='train' && PH.game.G.phase==='live');
      await page.evaluate(()=>{
        const p=PH.game.G.players[0];
        if (p.arch.key!=='jordan') throw Error(p.arch.key);
        PH.game.t5.fireSkill(p);
      });
      const cue=page.getByTestId('skill-cue');
      await cue.waitFor({timeout:3000});
      assert((await cue.innerText()).includes('飞人滞空'));
      await shot('skill-cue');
      await cue.waitFor({state:'hidden',timeout:4500});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS legend picker, six skill panels and career tabs');
  } finally { await browser?.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
