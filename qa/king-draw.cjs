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
    await page.goto(origin+'/?opening=0&form=0', {waitUntil:'domcontentloaded'});
    await click('#front-solo'); await click('[data-testid=solo-king]');
    await click('#btn-start');
    await page.waitForSelector('.kd-stage.drawing');
    assert.equal(await page.locator('.kd-pack canvas').count(),9);
    await page.waitForTimeout(580);
    await shot('draw');
    await page.waitForSelector('.kd-stage.impact');
    await page.waitForTimeout(470);
    await shot('enter');
    await page.waitForSelector('.kd-center br',{state:'attached'});
    assert.equal(await page.locator('.kd-slot').count(),5);
    assert.equal(await page.locator('.kd-slot b').allTextContents().then(a=>a.filter(x=>x==='?').length),4);
    await page.waitForTimeout(1050);
    for (const [w,h] of [[1440,810],[844,390],[390,844],[2560,1440]]) {
      await resize(w,h);
      await page.waitForTimeout(120);
      await shot('vs'+w);
      const go=await rect('#kv-go');
      assert(go.y+go.height<=h+1);
      const full = await page.locator('.kd-floor > canvas').evaluateAll(list=>list.map(c=>{
        const px=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        return px.some((v,i)=>i%4===3&&v) && !px.some((v,i)=>i%4===3&&v&&(i<4*c.width || i>=px.length-4*c.width));
      }));
      assert.deepEqual(full,[true,true]);
    }
    await click('#kv-go');
    await page.waitForFunction(()=>PH.game.G.state==='play');
    // 从击地传球推进到实际接球，比较两个固定场地点，不把球员移动算成镜头抖动。
    const camera = await page.evaluate(() => {
      const {game,render:r}=PH, G=game.G;
      if (!G.king) throw Error('未进入斗牛之王');
      if (G.intro) game.introEnd();
      const mark=()=>[r.proj(0,12.425,3.05),r.proj(0,5,0)].flatMap(q=>[q.x,q.y]);
      const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
      const starts=[], returns=[], retreats=[];
      function check() {
        let prev, wash=0;
        for(let n=0;n<90 && G.phase==='check';n++) {
          advanceTime(1000/60);
          const next=mark();
          if(G.phase==='live' && prev) {
            starts.push({off:G.off,follow:r.CAMV.trackBall,wash,catch:gap(next,prev)});
            return;
          }
          if(n>35 && prev) wash=Math.max(wash,gap(next,prev));
          prev=next;
        }
        throw Error('洗球没有进入活球');
      }
      check();
      const live={...r.CAMV};
      // 再从篮下死球回到弧顶。上次进攻结束时的跟球焦点有明显横向偏移。
      for(const trackBall of [0,1]) {
        r.setCam({zoom:1.69,dist:10,height:4.7,follow:.5,trackBall});
        Object.assign(G,{phase:'dead',phaseT:1/60,lastScorer:0,cel:null,cz:null});
        G.focus={cx:2.4,cy:-1};
        G.ball.dead=true;
        r.render(G,.3);
        const dead=mark();
        advanceTime(1000/60);
        returns.push(gap(dead,mark()));
        check();
        // 固定站位，速度从零突变为后撤，给运球留空间时也不能一帧拉远。
        const p=G.players[G.off], before=mark();
        p.vy=-8;
        r.render(G,1/60);
        retreats.push(gap(before,mark()));
      }
      return {api:window.__API_BASE__,live,starts,returns,retreats};
    });
    console.log('king camera',camera);
    assert.equal(camera.api,origin);
    assert.deepEqual(camera.starts.map(q=>q.off),[0,1,1]);
    assert(camera.starts.every(q=>q.wash<1 && q.catch<1),'击地、接稳都不应切换机位');
    assert(camera.returns.every(d=>d<3),'从上次进攻平滑转回弧顶');
    assert(camera.retreats.every(d=>d<5),'后撤预留逐帧变化');
    assert.deepEqual(errors,[]);
    console.log('PASS king reveal, five stages, taunt, full bodies, start');
  } finally { await browser.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
