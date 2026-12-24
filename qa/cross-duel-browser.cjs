const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// Two separate clients, using the actual queue, lobby, touch events and keyboard.
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', dbFile:':memory:', staticDir:path.resolve(__dirname,'..') });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    const shot = async (p, name) => {
      if (process.env.PH_SHOTS) await (p.page ? p.page() : p).screenshot({path:path.join(process.env.PH_SHOTS,name + '.png')});
    };
    async function client(mobile) {
      let p = await browser.newPage({viewport:mobile ? {width:844,height:390} : {width:1366,height:768},
        userAgent:mobile ? devices['iPhone 13'].userAgent : undefined, isMobile:mobile, hasTouch:mobile, reducedMotion:'reduce'});
      p.setDefaultTimeout(10000);
      p.on('pageerror', err => {errors.push(err.message); console.error(err.stack);});
      await p.addInitScript(() => localStorage.setItem('ph_autofs','off'));
      await p.goto(origin + '/?opening=0&form=0');
      if (mobile) p = await require('./mobile-frame.cjs')(p);
      await p.waitForSelector('#front-online');
      assert.equal(await p.evaluate(() => PH.mobile), mobile);
      assert.equal(await p.locator('#front-friends').count(), Number(mobile));
      return p;
    }
    const pc = await client(false), phone = await client(true);
    const cdp = await phone.page().context().newCDPSession(phone.page());
    async function click(p, ...ids) {
      for (const id of ids) await (p === phone ? p.tap('#'+id) : p.click('#'+id));
    }
    const opened = p => p.waitForFunction(() => !!PH.rooms.room.code);
    const home = () => Promise.all([pc,phone].map(p => p.waitForSelector('#front-online')));
    const state = p => p.evaluate(() => [PH.rooms.room.code, PH.game.G.target, ...PH.game.G.players.map(pl => pl.arch.key)]);
    async function playing(host) {
      const guest = host === phone ? pc : phone;
      await Promise.all([pc, phone].map(p => p.waitForFunction(() => PH.rooms.room.active && !PH.game.G.intro && PH.game.G.phase === 'live')));
      assert.equal(await guest.evaluate(() => PH.rooms.room.role), 'guest');
      assert.equal(await phone.isVisible('#touch'),true);
      assert.equal(await pc.isVisible('#touch'),false);
      assert.deepEqual(await state(host), await state(guest));
      assert.equal((await state(host))[1],21);
      console.log(host === phone ? 'phone hosts' : 'PC hosts', await state(host));
      // The visitor's own inputs must change both the authoritative game and the visitor's snapshot.
      const x = await host.evaluate(() => PH.game.G.players[1].x);
      if (guest === phone) {
        const r = await guest.locator('#tstick').boundingBox();
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+.88*r.width,y:r.y+r.height*.5}]});
      } else await guest.keyboard.down('KeyD');
      try {
        await Promise.all([pc,phone].map(p => p.waitForFunction(x => PH.game.G.players[1].x > x+.2,x)));
      } finally {
        if (guest === phone) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        else await guest.keyboard.up('KeyD');
      }
      if (guest === phone) {
        // Check the touch-only flag survives the real guest -> PC host input sanitizer.
        const b = await phone.locator('#tb3').boundingBox();
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
        try {
          await pc.waitForFunction(()=>PH.rooms.inputs()[1]?.touchDribble===true);
          const third = await pc.evaluate(()=>PH.rooms.inputs()[1]);
          assert(third.a3 && !third.a1 && !third.a2 && !third.rs);
        } finally { await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
        await pc.waitForFunction(()=>!PH.rooms.inputs()[1]?.a3);
      }
    }
    async function quit(p) {
      await click(p,'btn-pause','btn-quit');
      await home();
    }
    await pc.setViewportSize({width:390,height:844});
    await pc.reload();
    await pc.waitForSelector('#front-online');
    assert.equal(await pc.evaluate(() => PH.mobile),false);
    await pc.setViewportSize({width:1366,height:768});
    await shot(pc,'desktop'); await shot(phone,'mobile');
    await click(pc,'front-online');
    await shot(pc,'lobby');
    await click(pc,'front-quick'); await shot(pc,'quick');
    await click(pc,'btn-start'); await opened(pc); await shot(pc,'waiting');
    await click(pc,'duel-cancel','front-back');
    await pc.waitForSelector('#front-private');
    await pc.click('.front-lobby [data-home]');
    for (const host of [pc,phone]) {
      for (const p of [host,host === pc ? phone : pc]) {
        if (p === pc) {
          await click(pc,'front-online','front-quick');
          const pick = pc.locator('[data-ma-pick="lebron"]');
          if (await pick.getAttribute('aria-pressed') !== 'true') await pick.click();
        } else await click(phone,'front-online');
        await click(p,'btn-start');
        if (p === host) await opened(host);
      }
      await playing(host);
      assert.deepEqual((await state(host)).slice(1),host === pc ? [21,'lebron','curry'] : [21,'curry','lebron']);
      if (host === pc) { await shot(pc,'pc-play'); await shot(phone,'touch-play'); }
      await quit(host);
    }
    await click(phone,'front-friends','front-create-open','btn-start'); await opened(phone);
    await click(phone,'duel-copy');
    const link = await phone.inputValue('#duel-link');
    assert.equal(link,origin + '/?room=' + (await state(phone))[0]);
    await pc.goto(link);
    await click(pc,'btn-start');
    await click(phone,'duel-play');
    await playing(phone); await quit(pc);
    await click(pc,'front-online','front-private','btn-start'); await opened(pc);
    await click(phone,'front-friends');
    await phone.fill('#front-direct-code',await pc.textContent('#duel-code'));
    await click(phone,'front-direct-join','btn-start'); await click(pc,'duel-play');
    await pc.waitForFunction(() => PH.rooms.room.active);
    await pc.keyboard.press('Escape');
    await playing(pc); await quit(phone);
    // Existing desktop rooms stay compatible with mobile codes in both directions.
    await click(phone,'front-friends','front-create-open','btn-start'); await opened(phone);
    await click(pc,'front-online'); await pc.click('.front-lobby .front-direct summary');
    await pc.fill('#front-direct-code',await phone.textContent('#duel-code'));
    await click(pc,'front-direct-join'); await click(phone,'duel-play');
    await playing(phone); await quit(pc);
    await click(pc,'front-online','front-create-open');
    await pc.click('#front-create button[type=submit]'); await opened(pc);
    await click(phone,'front-friends');
    await phone.fill('#front-direct-code',await pc.textContent('#front-invite-code'));
    await click(phone,'front-direct-join','btn-start'); await click(pc,'btn-start');
    await pc.waitForFunction(() => PH.rooms.room.active);
    await pc.keyboard.press('Escape');
    await playing(pc); await quit(phone);
    await click(pc,'front-solo');
    await pc.getByTestId('solo-1v1').click();
    assert.equal(await pc.isVisible('#row-opponent'),true);
    assert.equal(await pc.locator('[data-ma-side="1"]').isEnabled(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS cross-device matchmaking, controls, invites and desktop return');
  } finally {
    await browser?.close(); await server.close();
  }
})().catch(e => {console.error(e); process.exitCode=1;});
