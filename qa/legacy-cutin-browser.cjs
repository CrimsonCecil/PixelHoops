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
    const panel = page.locator('#cutin.ci2');
    const left = () => panel.evaluate(el=>el.getBoundingClientRect().left);
    const entry = await left();
    await tick(450);
    assert(entry < await left());
    assert.match(await panel.innerText(),/阿里纳斯[\s\S]*零号远投/);
    const dimensions = () => panel.evaluate(el=>{
      const st=document.getElementById('stage');
      return [el.offsetWidth/st.clientWidth,el.offsetHeight/st.clientHeight];
    });
    const size=await dimensions();
    assert(size[0]>.35 && size[1]>.21);
    for (const id of ['ci-face','ci-eyes']) {
      assert(await page.locator('#'+id).evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)));
    }
    assert(await page.evaluate(()=>{
      const {G}=PH.game;
      return G.stats[0].sk===1 && G.players[0].sk.cd>23 && G.cutin.pid===0 &&
        G.fx.rings.length>=3 && G.fx.parts.length>0 && +document.getElementById('cifx').style.opacity>0;
    }));
    assert.equal(await page.getByTestId('skill-cue').count(),0);
    await shot('arenas');
    const duration=await page.evaluate(()=>PH.ci.dur(PH.game.G.cutin));
    await tick((duration-.65)*1000);
    assert(await panel.isVisible());
    await tick(300);
    assert(!await panel.isVisible());
    console.log('PASS',origin,'Arenas three, full cut-in, eyes, portrait, rings, glow, cooldown, exit',size,duration);
    if (!online) {
      // 仅本地构造同站位的库里与新传奇专属对照，同一组技能触发前后不改变球权。
      await page.setViewportSize({width:812,height:375});
      await page.goto(origin+'/?form=0&opening=0',{waitUntil:'domcontentloaded'});
      await page.getByTestId('home-solo').click();
      await page.getByTestId('solo-t3').click();
      await page.getByTestId('btn-start').click();
      const trigger = key=>page.evaluate(key=>{
        const {game:g,T3}=PH;
        g.seed(23);
        T3.start({target:11,diff:1,clock:24,replay:false,local:0,
          slots:['jordan','reggiemiller',key,'booker','sga','hmikange01'].map((arch,i)=>({arch,role:i?'cpu':'human'}))});
        g.introEnd(); advanceTime(1600);
        const p=g.G.players;
        g.t5.fireSkill(p[2]); advanceTime(510);
        return [g.G.cutin.skill,PH.ci.dur(g.G.cutin)];
      },key);
      const ref=await trigger('curry'), oldSize=await dimensions();
      await shot('curry');
      const actual=await trigger('hpaulch01');
      assert.equal(actual[0],'蜂群穿针');
      assert.equal(actual[1],ref[1]);
      assert.deepEqual(await dimensions(),oldSize);
      await shot('paul');
      await page.evaluate(()=>{
        const g=PH.game;
        g.t5.fireSkill(g.G.players[5],null,false,'转身后仰');
        g.t5.fireSkill(g.G.players[0]);
        advanceTime(450);
      });
      assert.match(await panel.innerText(),/麦肯勾手[\s\S]*转身后仰/);
      assert.match(await page.getByTestId('skill-cue').innerText(),/飞人滞空/);
      await shot('mikan');
      await page.evaluate(()=>{
        const g=PH.game;
        g.t5.fireSkill(g.G.players[1],'米勒时刻 · 跑空',true,'接应质量↑'); advanceTime(470);
      });
      assert.match(await panel.innerText(),/米勒时刻[\s\S]*接应质量↑/);
      console.log('PASS mobile 3V3 Curry vs Paul',oldSize,ref,actual,'post cue, simultaneous defense and catch');
    }
    assert.deepEqual(errors,[]);
  } finally { await browser?.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
