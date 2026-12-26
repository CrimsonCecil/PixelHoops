// 选人页、卡面、英文检索与语音实测。线上仅允许同源只读请求。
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
    const picks = page.locator('#ma-list [data-ma-pick]');
    const results = () => picks.evaluateAll(items => items.map(t => t.dataset.maPick));
    const query = page.locator('#ma-search');
    const pool = name => page.locator('#ma-pool [data-pool="' + name + '"]').click();
    await pool('all');
    const keys = await results();
    assert.equal(new Set(keys).size,581);
    if (process.env.PH_SHOTS) {
      const portraits = await page.evaluate(()=>Object.fromEntries(PH.game.ROSTER.map(k=>{
        const cv = document.createElement('canvas');
        cv.width = cv.height = 32;
        window.__portrait(cv,k);
        return [k,cv.toDataURL()];
      })));
      require('node:fs').writeFileSync(path.join(process.env.PH_SHOTS,'portraits.json'),JSON.stringify(portraits));
    }
    const snapshot = await page.evaluate(() => {
      const G = PH.game;
      const names = G.ROSTER.map(k => PH.arcade.english(G.ARCH[k]));
      const errors = G.ROSTER.filter((k,i) => {
        const a = G.ARCH[k], term = PH.arcade.normalize(names[i]);
        return !term || !PH.arcade.searchFields(a).map(PH.arcade.normalize).includes(term) ||
          Math.abs(a.h - PH.measurements[k][0]*.0254) > .005;
      });
      return { size:names.length, errors, teams:PH.T5.teamList().length, roster:
        PH.T5.teamList().flatMap(t => { const r=PH.T5.lineup(t); return r.start.concat(r.bench); }) };
    });
    assert.deepEqual(snapshot.errors,[]);
    assert.equal(snapshot.teams,30);
    assert.equal(new Set(snapshot.roster).size,528);
    await pool('LEG'); assert.equal((await results()).length,50);
    await pool('rook'); assert.equal((await results()).length,74);
    await shot('rookies');
    await page.locator('#ma-team-filter').selectOption('FA');
    assert.deepEqual((await results()).sort(),['drewpeterson','kevinmccullarjr','orlandorobinson']);
    await shot('clubless');
    for (const [name,k] of [['LeBron James','lebron'],['Luka Doncic','luka'],['泰里克·基','tyrekekey'],
                            ['德鲁彼得森','drewpeterson'],['Drew Peterson','drewpeterson'],['Tyreke Key','tyrekekey']]) {
      await query.fill(name);
      assert((await results()).includes(k), name);
      if (name.startsWith('Drew') || name.startsWith('Tyreke')) {
        await page.locator('[data-ma-pick="'+k+'"]').click();
        await page.locator('#ma-detail').click();
        const dialog = page.locator('#pd-dialog');
        await dialog.waitFor();
        const text = await dialog.innerText();
        assert(text.includes(k === 'tyrekekey' ? '猛龙' : '离队球员'),text.slice(0,120));
        assert(!/NaN|undefined/.test(text));
        await shot('card-'+k);
        await page.locator('#pd-tab-career').click();
        assert((await dialog.innerText()).includes('场均'));
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
      }
    }
    await page.locator('#ma-clear').click();
    await page.waitForFunction(()=>document.querySelector('#ma-search').value === '' &&
      document.querySelector('#ma-team-filter').value === 'FA' &&
      document.querySelectorAll('#ma-list [data-ma-pick]').length === 3);
    assert.deepEqual((await results()).sort(),['drewpeterson','kevinmccullarjr','orlandorobinson']);
    const checks = await page.evaluate(async()=>{
      const data = await (await fetch('/vo/manifest.json?verify='+Date.now())).json();
      const ac = new OfflineAudioContext(1,24000,24000), out = {};
      for (const k of ['tyrekekey','drewpeterson']) {
        const v = data.voices[k], buf = await (await fetch('/vo/'+v.s)).arrayBuffer();
        let count = 0;
        for (const line of Object.values(v.lines).flat()) {
          const sound = await ac.decodeAudioData(buf.slice(line.o*120,(line.o+line.n)*120));
          if (sound.getChannelData(0).some(s=>Math.abs(s)>.01)) count++;
        }
        out[k] = count;
      }
      return out;
    });
    assert.deepEqual(checks,{tyrekekey:9,drewpeterson:9});
    assert.deepEqual(errors,[]);
    console.log('PASS', origin, keys.length, 'players, 50 legends, 74 rookies, 528 on 30 teams, 3 clubless, 2 profiles and 18 voice clips');
  } finally { await browser?.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
