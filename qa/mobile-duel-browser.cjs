const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// 两个互不共享存储的触屏浏览器，使用真实的本地 WebSocket 服务器，无生产写入。
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname, '..') });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    const create = async (width, height) => {
      const page = await browser.newPage({ viewport:{width,height}, userAgent:devices['iPhone 13'].userAgent, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
      page.setDefaultTimeout(7500);
      await page.goto(origin + '/?menu=t3&mode=street-circuit');
      const game = await require('./mobile-frame.cjs')(page);
      await game.waitForSelector('#front-online');
      assert.deepEqual(await game.locator('.arc-main nav button').allTextContents(), ['在线匹配','人机对战','斗牛之王','好友房间']);
      return game;
    };
    const a = await create(390,844);
    let b = await create(844,390);
    const tap = async (p,...ids) => { for (const id of ids) await p.tap('#' + id); };
    const quit = async p => { await tap(p,'btn-pause','btn-quit'); await p.waitForSelector('#front-solo'); };
    const opened = p => p.waitForFunction(() => PH.rooms.room.code !== '');
    async function play(p) {
      await p.waitForSelector('#touch');
      await p.waitForFunction(() => PH.game.G.phase === 'live');
      assert.equal(await p.evaluate(() => PH.game.G.target),21);
      for (const id of ['tstick','tb1','tb2','tb3','btn-pause']) {
        assert(await p.locator('#' + id).evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }), 'touch target ' + id);
      }
    }
    async function sync() {
      await Promise.all([play(a), play(b)]);
      const state = p => p.evaluate(() => [PH.rooms.room.code, ...PH.game.G.players.map(p => p.arch.key)]);
      assert.deepEqual(await state(a),await state(b));
      assert.equal(await b.evaluate(() => PH.rooms.room.role),'guest');
      const code = await a.evaluate(() => PH.rooms.room.code);
      await a.page().setViewportSize({width:375,height:667});
      await a.page().waitForFunction(() => document.getElementById('mobile-court').style.transform.includes('rotate'));
      assert.equal(await a.evaluate(() => PH.rooms.room.code),code);
      await a.page().setViewportSize({width:667,height:375});
      const start = await b.evaluate(() => PH.game.G.time);
      await b.waitForFunction(t => PH.game.G.time > t + .3, start);
      // 访客移动必须抵达主机并反映到访客快照中。
      const x = await a.evaluate(() => PH.game.G.players[1].x);
      await b.page().keyboard.down('KeyD');
      try {
        await Promise.all([a,b].map(p => p.waitForFunction(x => PH.game.G.players[1].x > x + .25, x)));
      } finally { await b.page().keyboard.up('KeyD'); }
      console.log('online',await state(a),await b.evaluate(() => PH.rooms.room.transport));
    }
    // 手机入口复用五关赛程。只在本地测试注入结算比分，覆盖续关、重试和最终夺冠。
    await tap(b,'front-king');
    assert.match(await b.textContent('#duel-note'), /每关 21 分/);
    assert.equal(await b.locator('#lk-list li').count(),5);
    assert(!await b.isVisible('#row-p2'));
    await b.tap('[data-ma-pick="lebron"]');
    await tap(b,'btn-start');
    await b.waitForSelector('#kv-go');
    await tap(b,'kv-menu','front-king');
    assert.equal(await b.textContent('#btn-start'),'继续闯关');
    await tap(b,'btn-start');
    for (const [i,stage] of [1,1,2,3,4,5].entries()) {
      await b.waitForSelector('#kv-go');
      assert.match(await b.getByTestId('king-stage').textContent(), stage === 5 ? /第 5 \/ 5 关 · 王座之战/ : new RegExp('第 ' + stage + ' / 5'));
      assert.equal(await b.locator('#king-panel .klives').getAttribute('data-left'),i ? '2' : '3');
      await tap(b,'kv-go');
      await play(b);
      assert.deepEqual(await b.evaluate(()=>[PH.game.G.players[0].arch.key,PH.game.G.players[1].ctrl,PH.rooms.room.role]),['lebron','cpu','']);
      await b.waitForFunction(s=>document.getElementById('touch-match').textContent.includes('第 ' + s + ' 关'),stage);
      await b.evaluate(win=>{
        Object.assign(PH.game.G,{score:win?[21,17]:[17,21],winner:win?0:1,phase:'over',phaseT:2});
      },i>0);
      if(stage<5) await tap(b,'btn-again');
    }
    await b.waitForSelector('#kw-menu');
    assert.equal(await b.locator('.kw-list li').count(),5);
    await tap(b,'kw-menu','front-solo');
    assert(await b.isVisible('#row-p2'));
    await tap(b,'front-back');
    console.log('King 21, resume, retry, all five stages and return OK');
    await tap(a,'front-solo');
    await a.tap('[data-ma-side="1"]');
    await a.tap('[data-ma-pick="lebron"]');
    await tap(a,'btn-start');
    await play(a);
    assert.deepEqual(await a.evaluate(() => [PH.game.G.mode, PH.game.G.players[1].ctrl, PH.game.G.players[1].arch.key]),['cpu','cpu','lebron']);
    const cdp = await a.page().context().newCDPSession(a.page());
    const point = async (id, i, x = .5) => {
      const box = await a.locator('#' + id).boundingBox();
      return {id:i, x:box.x + box.width * .5, y:box.y + box.height * x};
    };
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', {type,touchPoints});
    const stick = await point('tstick',1,.93), shot = await point('tb1',2);
    await touch('touchStart',stick);
    await touch('touchStart',stick,shot);
    assert(await a.evaluate(() => { const i = PH.input.read(0,true,true); return i.a1 && i.sprint && i.mx > .9; }));
    await touch('touchCancel');
    assert(await a.evaluate(() => !PH.input.touch.a1 && !PH.input.touch.mx && !PH.input.touch.sprint));
    await touch('touchStart',stick);
    await a.page().setViewportSize({width:844,height:390});
    await a.waitForFunction(() => !PH.input.touch.mx && innerWidth === 844);
    const start = await a.evaluate(() => PH.game.G.time);
    await a.page().setViewportSize({width:667,height:375});
    await a.waitForFunction(t => innerWidth === 667 && PH.game.G.time > t, start);
    await play(a);
    await quit(a);
    console.log('CPU and multitouch OK');

    await tap(a,'front-online','btn-start');
    await opened(a);
    await tap(a,'duel-cancel');
    assert.equal(await a.evaluate(() => PH.rooms.room.role),'');
    await tap(a,'btn-start');
    await opened(a);
    await tap(b,'front-online');
    assert.equal(await b.getAttribute('[data-ma-pick="lebron"]','aria-pressed'),'true');
    await tap(b,'btn-start');
    await sync();
    assert.deepEqual(await a.evaluate(() => PH.game.G.players.map(p => p.arch.key)),['curry','lebron']);
    await quit(b);
    await a.waitForSelector('#front-solo');
    console.log('matchmaking, cancel and disconnect OK');

    await tap(a,'front-friends','front-create-open','btn-start');
    await opened(a);
    const code = await a.textContent('#duel-code');
    assert.match(code, /^[A-Z2-9]{5}$/);
    await tap(b,'front-friends','front-direct-join');
    assert.match(await b.textContent('#duel-invalid'), /5 位/);
    await b.fill('#front-direct-code',code.toLowerCase());
    await tap(b,'front-direct-join','btn-start');
    await a.waitForSelector('#duel-play');
    await tap(b,'duel-cancel');
    await a.waitForSelector('#duel-copy');
    await tap(a,'duel-copy');
    const url = await a.inputValue('#duel-link');
    assert.equal(url,origin + '/?room=' + code);
    await b.page().goto(url);
    b = await require('./mobile-frame.cjs')(b.page());
    await tap(b,'btn-start');
    await a.waitForSelector('#duel-play');
    await tap(a,'duel-play');
    await sync();
    await quit(a);
    await b.waitForSelector('#front-solo');
    await b.page().goto(url);
    b = await require('./mobile-frame.cjs')(b.page());
    await tap(b,'btn-start');
    await b.waitForSelector('#duel-retry');
    assert.match(await b.textContent('#duel-state'), /找不到/);
    console.log('private room, invite, rejoin and stale code OK');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
