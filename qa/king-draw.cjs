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
    assert.deepEqual(errors,[]);
    console.log('PASS king reveal, five stages, taunt, full bodies, start');
  } finally { await browser.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
