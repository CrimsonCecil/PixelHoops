const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// 两个互不共享存储的触屏浏览器，使用真实的本地 WebSocket 服务器，无生产写入。
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname, '..') });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    const create = async (width, height) => {
      const page = await browser.newPage({ viewport:{width,height}, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
      page.setDefaultTimeout(7500);
      await page.goto(origin + '/?menu=t3&mode=street-circuit');
      await page.waitForSelector('#front-online');
      assert.deepEqual(await page.locator('.arc-main nav button').allTextContents(), ['在线匹配','人机对战','好友房间']);
      return page;
    };
    const a = await create(390,844), b = await create(844,390);
    const tap = async (p,...ids) => { for (const id of ids) await p.tap('#' + id); };
    const quit = async p => { await tap(p,'btn-pause','btn-quit'); await p.waitForSelector('#front-solo'); };
    const opened = p => p.waitForFunction(() => PH.rooms.room.code !== '');
    async function play(p) {
      await p.waitForSelector('#touch');
      await p.waitForFunction(() => PH.game.G.phase === 'live');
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
      const start = await b.evaluate(() => PH.game.G.time);
      await b.waitForFunction(t => PH.game.G.time > t + .3, start);
      // 访客移动必须抵达主机并反映到访客快照中。
      const x = await a.evaluate(() => PH.game.G.players[1].x);
      await b.keyboard.down('KeyD');
      try {
        await Promise.all([a,b].map(p => p.waitForFunction(x => PH.game.G.players[1].x > x + .25, x)));
      } finally { await b.keyboard.up('KeyD'); }
      console.log('online',await state(a),await b.evaluate(() => PH.rooms.room.transport));
    }
    await tap(a,'front-solo');
    await a.tap('[data-ma-side="1"]');
    await a.tap('[data-ma-pick="lebron"]');
    await tap(a,'btn-start');
    await play(a);
    assert.deepEqual(await a.evaluate(() => [PH.game.G.mode, PH.game.G.players[1].ctrl, PH.game.G.players[1].arch.key]),['cpu','cpu','lebron']);
    const cdp = await a.context().newCDPSession(a);
    const point = async (id, i, x = .5) => {
      const box = await a.locator('#' + id).boundingBox();
      return {id:i, x:box.x + x * box.width, y:box.y + box.height * .5};
    };
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', {type,touchPoints});
    const stick = await point('tstick',1,.93), shot = await point('tb1',2);
    await touch('touchStart',stick);
    await touch('touchStart',stick,shot);
    assert(await a.evaluate(() => { const i = PH.input.read(0,true,true); return i.a1 && i.sprint && i.mx > .9; }));
    await touch('touchCancel');
    assert(await a.evaluate(() => !PH.input.touch.a1 && !PH.input.touch.mx && !PH.input.touch.sprint));
    await a.setViewportSize({width:667,height:375});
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
    await b.tap('[data-ma-pick="lebron"]');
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
    await b.goto(url);
    await tap(b,'btn-start');
    await a.waitForSelector('#duel-play');
    await tap(a,'duel-play');
    await sync();
    await quit(a);
    await b.waitForSelector('#front-solo');
    await b.goto(url);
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
