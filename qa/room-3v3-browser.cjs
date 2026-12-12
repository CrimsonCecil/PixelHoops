const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// 六个独立浏览器会话，连接真实本地房间中继和目录；不调用线上 API。
(async () => {
  const root = path.resolve(__dirname, '..');
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:',
    staticDir: process.env.PH_TEST_STATIC || root, selfApi: true, turnSecret: '', turnHost: '' });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true,
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    async function window() {
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 920 } });
      const page = await ctx.newPage();
      page.setDefaultTimeout(12000);
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await page.addInitScript(() => {
        localStorage.setItem('ph_autofs', 'off');
        localStorage.setItem('ph_control3', 'team');
      });
      await page.goto(origin + '/?form=0&opening=0');
      await page.waitForFunction(() => !!window.advanceTime);
      await step(page);
      await page.getByTestId('home-online').click();
      return page;
    }
    const host = await window();
    const role = (p, i) => p.locator('#role3-' + i);
    const start = host.getByTestId('btn-start');
    async function create(p, format) {
      await p.locator('#front-create-open').click();
      await p.locator('#front-room-mode').selectOption(format);
      await p.locator('#front-create button[type=submit]').click();
      await p.waitForFunction(() => !!PH.rooms.room.code);
      return p.locator('#front-invite-code').textContent();
    }
    const code = await create(host, 't3');
    async function waitDirectory(players, capacity) {
      await host.waitForFunction(async ({ code, players, capacity }) => {
        const r = (await (await fetch('/api/rooms')).json()).rooms.find(r => r.code === code);
        return players < capacity ? r?.players === players && r.capacity === capacity : !r;
      }, { code, players, capacity });
    }
    const shot = async (p, name) => {
      const dir = process.env.PH_ROOM_SHOTS;
      if (dir) { fs.mkdirSync(dir, { recursive: true }); await p.screenshot({ path: path.join(dir, name + '.png') }); }
    };
    await waitDirectory(1, 6);
    assert.equal(await host.locator('#ma-t3-control').isVisible(), false, '本地全队偏好不显示在联机房间');
    assert.equal(await host.locator('.lobby3-role[data-role=waiting]').count(), 5);
    assert.equal(await role(host, 0).textContent(), '你 · 房主');
    await role(host, 5).click(); await waitDirectory(1, 5);
    assert.equal(await role(host, 5).textContent(), '电脑');
    await role(host, 5).click(); await waitDirectory(1, 6);
    async function join(page, id = code, mode = 't3') {
      await page.locator('.front-lobby .front-direct summary').click();
      await page.locator('#front-direct-mode').selectOption(mode);
      await page.locator('#front-direct-code').fill(id);
      await page.locator('#front-direct-join').click();
    }
    async function seat(page, i) {
      await page.waitForFunction(i => document.querySelector('#role3-' + i)?.textContent === '你', i);
      assert.equal(await page.locator('#lobby3 .lobby3-role[data-role=human]').count(), 1);
      assert.equal(await page.locator('#lobby3 .pick:enabled').count(), 1);
      await page.waitForFunction(i => document.querySelector('#pick3-' + i)?.parentElement.classList.contains('on'), i);
      await page.waitForFunction(() => !document.querySelector('#front-guest-ready').disabled);
    }
    const guests = new Map();
    for (const [n, i] of [3, 1, 4, 2, 5].entries()) {
      const p = await window(); await join(p); await seat(p, i); guests.set(i, p);
      await waitDirectory(n + 2, 6);
      if (i === 3) {
        assert.equal(await role(host, i).textContent(), '对手');
        assert.equal(await role(p, 0).textContent(), '房主 · 对手');
        assert.equal(await p.locator('#state3-3').textContent(), '选人中');
        assert.equal(await start.isDisabled(), true);
        await Promise.all([shot(host, 'two-host'), shot(p, 'two-guest')]);
      }
    }
    for (const [i, p] of guests) {
      assert.equal(await p.locator('.lobby3-role[data-role=waiting]').count(), 0);
      assert.equal(await role(p, 0).textContent(), i < 3 ? '房主 · 队友' : '房主 · 对手');
      assert.match(await p.locator('#front-room-info').textContent(), /6 \/ 6 真人.*蓝队 3\/3.*红队 3\/3/);
    }
    assert.deepEqual(await host.evaluate(() => [...PH.rooms.room.links.keys()]), [3, 1, 4, 2, 5]);
    const extra = await window(); await join(extra);
    await extra.waitForFunction(() => document.querySelector('#menu-status')?.textContent.includes('房间已满'));
    await extra.context().close();

    const pick = (p, arch) => p.locator('#front-grid [data-pk="' + arch + '"]').click();
    const ready = p => p.locator('#front-guest-ready').click();
    const state = (p, i, want) => p.waitForFunction(({ i, want }) => document.querySelector('#state3-' + i)?.dataset.state === want, { i, want });
    const reds = guests.get(3), blues = guests.get(1);
    await blues.locator('#front-teams [data-tm=OKC]').click();
    await Promise.all([pick(reds, 'iverson'), pick(blues, 'sga')]);
    for (const p of [host, blues, reds]) await p.waitForFunction(() =>
      document.querySelector('#pick3-3')?.dataset.k === 'iverson:1' && document.querySelector('#pick3-1')?.dataset.k === 'sga:0');
    await ready(reds); await state(host, 3, 'ready'); await state(blues, 3, 'ready');
    await pick(reds, 'kobe'); await state(host, 3, 'selecting'); await state(reds, 3, 'selecting');
    assert.equal(await start.isDisabled(), true, 'changing a pick clears that guest’s readiness');

    const old = guests.get(5);
    await ready(old); await state(host, 5, 'ready');
    await old.context().close();
    await host.waitForFunction(() => !PH.rooms.room.links.has(5));
    await waitDirectory(5, 6);
    await host.waitForFunction(() => document.querySelector('#role3-5')?.textContent === '等待玩家');
    const replacement = await window(); await join(replacement); await seat(replacement, 5);
    guests.set(5, replacement); await state(host, 5, 'selecting');
    await Promise.all([...guests.values()].map(ready));
    await host.waitForFunction(() => !document.querySelector('#btn-start').disabled);
    await Promise.all([shot(host, 'six-host'), shot(reds, 'six-red-guest'), shot(blues, 'six-blue-guest')]);
    await start.click();
    const clients = [[0, host], ...guests];
    for (const [i, p] of clients) {
      await p.waitForFunction(i => PH.rooms.room.active && PH.game.G.mode === 't3' &&
        PH.game.G.players.length === 6 && PH.game.G.players.find(q => q.ring)?.id === i, i);
      const roster = await p.evaluate(() => PH.game.G.players.map(q => [q.arch.key, q.tm, q.ctrl]));
      assert.deepEqual(roster.map(q => q[1]), [0, 0, 0, 1, 1, 1]);
      assert.equal(roster[1][0], 'sga');
      assert.equal(roster[3][0], 'kobe');
      assert.equal(roster.some(q => q[2] === 'cpu'), false, 'all six on-court players are human-controlled');
    }
    // 结束入场以隔离开球测试，用真实按键确认每个连接的输入抵达自己的球员位。
    for (const [, p] of clients) await p.evaluate(() => PH.game.introEnd());
    const batch = await host.evaluate(() => {
      const send = PH.rooms.broadcast, frames = [];
      PH.rooms.broadcast = (msg) => { if (msg.type === 'state') frames.push(msg.state.time); send(msg); };
      try { window.advanceTime(1500); } finally { PH.rooms.broadcast = send; }
      return frames;
    });
    assert.equal(batch.length, 1, 'catching up several ticks broadcasts only the latest state');
    for (const [i, p] of guests) {
      await p.bringToFront();
      await p.keyboard.down('d'); await step(p);
      await host.waitForFunction(i => PH.rooms.inputs()[i]?.mx > 0.8, i);
      await p.keyboard.up('d'); await step(p);
      await host.waitForFunction(i => PH.rooms.inputs()[i]?.mx === 0, i);
    }
    await step(host, 100);
    for (const [i, p] of guests) await p.waitForFunction(i => PH.game.G.players.find(q => q.ring)?.id === i && PH.game.G.time > 0.8, i);
    await shot(host, 'six-game');
    // 同队客机实际按 J；主机要收到这次起跳，并在增量包里把时机条关掉。
    await host.evaluate(() => {
      const { game: GM, T3 } = PH, { G, t5: A } = GM, H = A.HOOP;
      GM.seed(3571);
      Object.assign(G, { phase: 'live', off: 0, needClear: false, chk: null, shotClock: 24, intro: null, replay: null, lastShot: null });
      for (let i = 0; i < 6; i++) {
        const [x, y] = [[-4.8, H.y - 5.7], [0.85, H.y - 2.05], [6.4, 5.4], [-6.6, 1.8], [5.7, 6.2], [-5.1, 10]][i];
        Object.assign(G.players[i], { x, y, vx: 0, vy: 0, speed: 0, z: 0, vz: 0, stam: 100, stun: 0, action: null, hasBall: i === 0, face: Math.PI / 2, prev: {} });
      }
      const h = G.players[0];
      Object.assign(h.tendency, { accuracy: 0.97, vision: 0.97, passIQ: 0.96 });
      Object.assign(G.ball, { state: 'held', holder: 0, x: h.x + 0.2, y: h.y, z: 1.25, dead: false, noPick: 0 });
      Object.assign(T3.T, { pass: null, lastPass: null, nextPick: Infinity, acquired: G.time - 2, nextPass: G.time - 0.1 });
    });
    await host.bringToFront();
    await host.keyboard.down('i'); await step(host); await host.keyboard.up('i');
    await step(host, 67);
    await host.keyboard.down('i'); await step(host); await host.keyboard.up('i');
    for (let n = 0; n < 35; n++) {
      if (await host.evaluate(() => {
        const P = PH.T3.T.pass;
        return P?.oop && P.t >= 0 && P.duration - P.t <= P.oop.lead + 0.015;
      })) break;
      await step(host, 33);
    }
    await blues.waitForFunction(() => PH.game.G.players[1].oopCue?.manual);
    await blues.bringToFront();
    await blues.keyboard.down('j'); await step(blues);
    await host.waitForFunction(() => PH.rooms.inputs()[1]?.k3?.X);
    await step(host, 17);
    await blues.keyboard.up('j'); await step(blues);
    await host.waitForFunction(() => !PH.rooms.inputs()[1]?.k3?.X);
    await step(host, 1000);
    assert(await host.evaluate(() => {
      const s = PH.game.G.lastShot;
      return s?.who === 1 && s.alley?.manual && s.alley.grade === 'green';
    }), '客机的 J 由主机判为有效起跳');
    await blues.waitForFunction(() => !PH.game.G.players[1].oopCue);
    console.log('PASS: 同队客机空接提示、起跳输入和结算后清除均走真实联机房间。');
    await Promise.all(clients.map(([, p]) => p.context().close()));

    const duoHost = await window(), duoGuest = await window(), duoCode = await create(duoHost, 't3');
    await duoGuest.locator('#front-refresh').click();
    await duoGuest.locator('[data-join="' + duoCode + '"]').click();
    await seat(duoGuest, 3);
    await ready(duoGuest);
    const duoStart = duoHost.getByTestId('btn-start');
    await duoStart.click();
    await duoGuest.waitForFunction(() => PH.rooms.room.active && PH.game.G.mode === 't3');
    assert.equal(await duoHost.evaluate(() => PH.game.G.players.filter(q => q.ctrl === 'cpu').length), 4, 'empty seats become CPU when a two-person room starts');
    await Promise.all([duoHost.context().close(), duoGuest.context().close()]);

    const duelHost = await window(), duelGuest = await window(), duelCode = await create(duelHost, 'duel');
    await join(duelGuest, duelCode, 'online');
    await duelGuest.locator('#front-guest-wait').waitFor({ state: 'visible' });
    assert.equal(await duelGuest.locator('#front-guest-ready').isVisible(), false);
    await duelHost.getByTestId('btn-start').click();
    await duelGuest.waitForFunction(() => PH.rooms.room.active && PH.game.G.mode === '2p');
    assert.deepEqual(errors, []);
    console.log('PASS: actual local relay and browser windows: 6/6, balanced seats, independent picks/ready labels, right player for all five guests, full-room rejection and seat reuse.');
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

function step(page, ms = 17) { return page.evaluate(ms => window.advanceTime(ms), ms); }
