// 通过浏览器 Gamepad API 模拟手柄，走实际逐帧轮询。广州验收仅允许同源读取。
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path');

(async () => {
  const production = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = production ? null : await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:',
    staticDir:path.resolve(__dirname, '..'), selfApi:true, turnSecret:'', turnHost:'' });
  const origin = production ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport:{width:1440,height:810}, serviceWorkers:'block' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(production ? 90000 : 10000);
    if (production) await page.routeWebSocket('**/*', socket => socket.close());
    await page.route('**/*', r => {
      const req = r.request();
      if (new URL(req.url()).origin !== origin || !['GET','HEAD'].includes(req.method())) return r.abort();
      return r.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('ph_autofs','off');
      const pad = window.pad = { index:0, connected:true, id:'Test controller', mapping:'standard',
        axes:[0,0,0,0], buttons:Array.from({length:17}, () => ({ pressed:false, value:0 })) };
      Object.defineProperty(navigator, 'getGamepads', { value:() => pad.connected ? [pad] : [] });
      window.frameDone = () => new Promise(requestAnimationFrame);
      window.tap = async i => {
        pad.buttons[i].pressed = true; await frameDone();
        pad.buttons[i].pressed = false; await frameDone();
      };
      window.selected = () => {
        const nav = document.querySelector('.arc-main nav');
        const swatch = document.createElement('span');
        swatch.style.color = getComputedStyle(nav).getPropertyValue('--arc-hot').trim();
        const lit = Array.from(nav.children).filter(b => getComputedStyle(b).backgroundColor === swatch.style.color);
        if (lit.length !== 1 || !lit[0].classList.contains('active')) throw new Error('首页高亮冲突 ' + lit.length);
        const cursor = document.querySelector('#menu .pf');
        if (cursor && cursor !== lit[0]) throw new Error('高亮与手柄焦点不一致');
        return lit[0].dataset.testid;
      };
    });
    const press = i => page.evaluate(i => tap(i), i);
    const choice = () => page.evaluate(() => selected());
    const shot = async key => {
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,key+'.png')});
    };
    const solo = 'home-solo', online = 'home-online', train = 'home-train';
    await page.goto(origin+'/?opening=0&form=0', {waitUntil:'domcontentloaded'});
    if (production) assert.equal(await page.evaluate(() => window.__API_BASE__), origin);
    await page.waitForSelector('#front-solo');
    await page.waitForFunction(() => document.querySelector('#home-hint')?.textContent.includes('LB'));
    assert.equal(await choice(),solo);
    await press(13); assert.equal(await choice(),online);
    await page.locator('#front-solo').hover();
    await press(13); assert.equal(await choice(),online);
    await shot('01-手柄选择');
    const sequence = await page.evaluate(async () => {
      const out = [];
      for (const b of [13,13,13,12,12,12,12,13,12,13]) { await tap(b); out.push(selected()); }
      return out;
    });
    assert.deepEqual(sequence,[train,solo,online,solo,train,online,solo,online,solo,online]);
    const vertical = await page.evaluate(async () => {
      const out = [];
      for (const y of [.15,.65,.54,.61,.47,-.87,.04,-.82,0]) {
        pad.axes[1] = y; await frameDone(); out.push(selected());
      }
      return out;
    });
    assert.deepEqual(vertical,[online,train,train,train,train,online,online,solo,solo]);
    const held = await page.evaluate(async () => {
      const t0 = performance.now(), changes = [];
      let prev = selected();
      pad.axes[1] = .84;
      while (performance.now() - t0 < 1200) {
        await frameDone();
        const cur = selected();
        if (cur !== prev) changes.push([cur, Math.round(performance.now() - t0)]);
        prev = cur;
      }
      pad.axes[1] = 0; await frameDone(); return changes;
    });
    console.log('长按采样',held);
    assert(held.length >= 4 && held.length <= 7);
    held.forEach(([name,t],i) => {
      assert.equal(name,[online,train,solo][i%3]);
      if (i) assert(t-held[i-1][1] >= (i === 1 ? 290 : 145));
    });
    await page.locator('#front-online').hover();
    await press(13); assert.equal(await choice(),train);
    await press(0); await page.waitForSelector('#menu[data-view=select][data-format=train]');
    await press(1); assert.equal(await choice(),train);
    await press(13); await press(0); await page.waitForSelector('#menu[data-view=solo]');
    await press(1); assert.equal(await choice(),solo);
    await press(13); await press(0); await page.waitForSelector('#menu[data-view=lobby]');
    await press(1); assert.equal(await choice(),online);
    await press(12); assert.equal(await choice(),solo);
    await press(4); await page.waitForSelector('.arc-tools [data-tool=set].pf');
    await press(0); await page.waitForSelector('#pause');
    await press(1); await page.waitForSelector('#pause',{state:'hidden'});
    await press(4); await press(15);
    if (await page.locator('#btn-form.pf').count()) await press(15);
    await press(0); await page.waitForSelector('#qvol');
    await press(13); await press(1);
    await page.waitForSelector('#btn-qvol.pf');
    await press(5); await page.waitForSelector('#home-place.pf');
    await press(15); await page.waitForSelector('#home-lens.pf');
    await press(1); assert.equal(await choice(),solo);
    await press(4); await press(14); await press(14); await press(0);
    await page.waitForSelector('#front-quit-box:not(.hidden)');
    await press(13); await page.waitForSelector('#front-quit-box .pf');
    await press(1); await press(1); assert.equal(await choice(),solo);
    await page.setViewportSize({width:844,height:390});
    await page.keyboard.press('ArrowUp');
    await page.waitForSelector('[data-testid="home-train"].pf');
    assert.equal(await choice(),train);
    await shot('02-小屏手柄');
    for (const [width,height] of [[390,844],[320,568]]) {
      await page.setViewportSize({width,height});
      assert(await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        return box('#front-quit').right < box('.arc-tools').left && box('.arc-tools').right < box('#menutop').left;
      }), '手柄连接状态不遮挡顶部按钮 ' + width);
    }
    await page.evaluate(() => { pad.connected = false; });
    await page.waitForFunction(() => document.querySelector('#home-hint').textContent.includes('回车'));
    assert.deepEqual(errors,[]);
    console.log('PASS', origin, '首页十字键、摇杆、防抖、长按、A/B、肩键、退出框、鼠标、键盘与断开手柄');
  } finally { await browser.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
