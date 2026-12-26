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
    page.on('pageerror', e=>errors.push(e.stack));
    await page.route('**/*', r=>{
      const req = r.request(), url = new URL(req.url());
      if (url.origin !== origin || !['GET','HEAD'].includes(req.method()) || url.pathname.endsWith('.mp4')) return r.abort();
      return r.continue();
    });
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      // 固定为键盘输入，避免宿主机外接手柄改变对战控制权。
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
    });
    page.setDefaultTimeout(online?180000:18000);
    const shot = async key => { if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,key+'.png')}); };
    await page.goto(origin+'/?form=0&opening=0&verify='+Date.now(), {waitUntil:'domcontentloaded'});
    assert.equal(new URL(page.url()).origin,origin);
    if (online) assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
    await page.getByTestId('home-train').click();
    await page.locator('#ma-pool [data-pool="LEG"]').click();
    await page.locator('[data-ma-pick="harenagi01"]').click();
    await page.locator('#btn-start').click();
    await page.waitForFunction(()=>PH.game.G.mode==='train' && PH.game.G.phase==='live');
    await page.locator('#train').getByText('无人',{exact:true}).click();
    const tick = ms=>page.evaluate(ms=>advanceTime(ms),ms);
    // 弧顶稍早出手。完美出手已经必进，不触发概率加成。
    await tick(30);
    await page.keyboard.down('j');
    await tick(400);
    await page.keyboard.up('j');
    await tick(50);
    const mini = page.locator('.mini-cutin');
    const left = () => mini.evaluate(el=>el.getBoundingClientRect().left);
    const entry = await left();
    await tick(450);
    assert(entry < await left());
    assert.match(await mini.innerText(),/阿里纳斯[\s\S]*零号远投/);
    assert(await mini.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(0,0,128,128).data.some(v=>v>0)));
    assert(await page.evaluate(()=>{const {G}=PH.game;return G.stats[0].sk===1 && G.players[0].sk.cd>23 && !G.cutin;}));
    await shot('arenas');
    if (!online) {
      // 模拟投篮条进入插屏区。退回文字后即使腾出空间也不会二次滑入。
      await page.evaluate(()=>{
        const pts=PH.ci.pts;
        try { PH.ci.pts=()=>[[0,0,1,1]]; advanceTime(30); } finally { PH.ci.pts=pts; }
        advanceTime(30);
      });
      assert.equal(await mini.count(),0);
      assert.match(await page.getByTestId('skill-cue').innerText(),/零号远投/);
    }
    await tick(800);
    assert.equal(await mini.count(),0);
    console.log('PASS',origin,'Arenas three, slide, portrait, skill count, cooldown and exit');
    if (!online) {
      // 仅本地构造同帧攻防和主招冲突。线上只用正常输入。
      await page.setViewportSize({width:812,height:375});
      await page.goto(origin+'/?form=0&opening=0',{waitUntil:'domcontentloaded'});
      await page.getByTestId('home-solo').click();
      await page.getByTestId('solo-t3').click();
      await page.getByTestId('btn-start').click();
      await page.evaluate(()=>{
        const {game:g,T3}=PH;
        g.seed(23);
        T3.start({target:11,diff:1,clock:24,replay:false,local:0,
          slots:['curry','jordan','hpaulch01','booker','sga','hmikange01'].map((arch,i)=>({arch,role:i?'cpu':'human'}))});
        g.introEnd(); advanceTime(3500);
        const p=g.G.players;
        g.t5.fireSkill(p[2]);g.t5.fireSkill(p[5],null,false,'转身后仰');
        advanceTime(520);
      });
      await shot('duo');
      assert.match(await page.locator('#bcol0 .mini-cutin').innerText(),/蜂群穿针/);
      assert.match(await page.locator('#bcol1 .mini-cutin').innerText(),/转身后仰/);
      await page.evaluate(()=>{const g=PH.game;g.t5.fireSkill(g.G.players[1]);advanceTime(200);});
      assert.equal(await mini.count(),2);
      assert.match(await page.locator('#bcol0 .mini-cutin').innerText(),/飞人滞空/);
      await page.evaluate(()=>{const g=PH.game;g.t5.fireSkill(g.G.players[0]);advanceTime(150);});
      assert.equal(await mini.count(),0);
      assert(await page.locator('#cutin').isVisible());
      assert.equal(await page.getByTestId('skill-cue').count(),3);
      console.log('PASS dual sides, action cue, same-side priority, full cut-in precedence');
    }
    assert.deepEqual(errors,[]);
  } finally { await browser?.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
