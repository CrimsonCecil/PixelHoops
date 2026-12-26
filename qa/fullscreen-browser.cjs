// 用浏览器实际的整页全屏状态检查首次输入。PH_GUANGZHOU=1 时仅允许广州同源读取。
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const production = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = production ? null : await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:',
    staticDir:path.resolve(__dirname,'..'), selfApi:true, turnHost:'', turnSecret:'' });
  const origin = production ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
  const errors = [];
  let page;
  try {
    async function visit({ opening = true, off = false, rejectFirst = false } = {}) {
      await page?.close();
      page = await browser.newPage({ viewport:{width:1280,height:720}, hasTouch:true, serviceWorkers:'block' });
      page.setDefaultTimeout(production ? 90000 : 12000);
      page.on('pageerror', e => errors.push(e.message));
      if (production) await page.routeWebSocket('**/*', socket => socket.close());
      await page.route('**/*', r => {
        const req = r.request();
        return new URL(req.url()).origin === origin && ['GET','HEAD'].includes(req.method()) ? r.continue() : r.abort();
      });
      await page.addInitScript(({off,rejectFirst}) => {
        if (off) localStorage.setItem('ph_autofs','off');
        const request = Element.prototype.requestFullscreen;
        window.fsCalls = 0;
        Element.prototype.requestFullscreen = function (...args) {
          window.fsCalls++;
          if (rejectFirst && window.fsCalls === 1) return Promise.reject(new DOMException('blocked','NotAllowedError'));
          return request.apply(this,args);
        };
        Object.defineProperty(navigator,'getGamepads',{value:() => window.testPad ? [window.testPad] : []});
      }, {off,rejectFirst});
      await page.goto(origin + '/?form=0&opening=' + Number(opening), {waitUntil:'domcontentloaded'});
      if (production) assert.equal(await page.evaluate(() => window.__API_BASE__), origin);
      await page.waitForFunction(() => !!window.advanceTime);
      if (opening) await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .12);
      assert.equal(await page.evaluate(() => window.fsCalls),0,'未操作不请求全屏');
    }
    const calls = () => page.evaluate(() => window.fsCalls);
    const fullscreen = () => page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    const home = () => page.waitForFunction(() => !document.getElementById('opening').open &&
      document.getElementById('menu').dataset.view === 'home');
    await visit();
    await page.keyboard.press('KeyK');
    await fullscreen();
    await page.waitForFunction(() => document.getElementById('opening').open && document.querySelector('#opening video').currentTime > .6);
    await page.keyboard.press('Space');
    await home();
    assert.equal(await calls(),1);
    await page.evaluate(() => document.exitFullscreen());
    await page.keyboard.press('ArrowDown');
    assert.equal(await calls(),1,'手动退出后不强制再次全屏');

    await visit();
    await page.keyboard.press('Space');
    await home(); await fullscreen();

    await visit();
    await page.locator('#opening video').evaluate(v => { v.currentTime = v.duration - .4; });
    await page.locator('#press-start').waitFor();
    await page.keyboard.press('KeyJ');
    await home(); await fullscreen();
    assert.equal(await calls(),1);

    await visit();
    await page.locator('#opening-skip').tap();
    await home(); await fullscreen();
    assert.equal(await calls(),1,'一次轻触只发一次请求');

    await visit({opening:false});
    await page.keyboard.press('ArrowDown');
    await fullscreen();

    await visit({off:true});
    await page.keyboard.press('Space');
    await home();
    await page.locator('.arc-tools [data-tool=set]').click();
    await page.locator('#btn-disp').click();
    assert.equal(await calls(),0,'保留本机关闭偏好');
    await page.locator('#btn-fs').click();
    await fullscreen();
    assert.equal(await page.evaluate(() => localStorage.getItem('ph_autofs')),'on');

    await visit({rejectFirst:true});
    await page.evaluate(() => {
      window.testPad = { index:0, id:'Test', connected:true, mapping:'standard', axes:[0,0,0,0],
        buttons:Array.from({length:17},(_,i) => ({pressed:i===0, value:i===0 ? 1 : 0})) };
    });
    await home();
    assert.equal(await calls(),1,'手柄跳过片头时尝试全屏');
    await page.keyboard.press('KeyK');
    await fullscreen();
    assert.equal(await calls(),2,'浏览器拒绝后允许下一次按键重试');
    assert.deepEqual(errors,[]);
    console.log('PASS',origin,'播放中、空格跳过、PRESS START、触控、首页、关闭偏好、手动退出、手柄受限后重试');
  } finally { await browser.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
