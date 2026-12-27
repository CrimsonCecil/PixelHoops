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
        Object.defineProperty(navigator, 'getGamepads', { value: () => [] });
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
    const brainChoice = (page, on) => page.locator('.menu-panel [data-brain3="' + Number(on) + '"]');
    assert(await brainChoice(host, true).isVisible());
    assert.equal(await brainChoice(host, true).getAttribute('aria-pressed'), 'true');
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
      await page.waitForFunction(i => document.querySelector('#role3-' + i)?.textContent === '你' && !PH.frontend.moving(), i);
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
        assert.equal(await brainChoice(p, true).isVisible(), false, '客机不重复选择电脑策略');
        // 房主锁电脑的位置不能被客机抢占；换队带走自己的球星并取消准备。
        await role(host, 2).click();
        await p.waitForFunction(() => document.querySelector('#sit3-2').disabled);
        await role(host, 2).click();
        await p.locator('#front-guest-ready').click();
        await host.waitForFunction(() => !document.querySelector('#btn-start').disabled);
        await p.locator('#sit3-1').click(); await seat(p, 1);
        await host.waitForFunction(() => document.querySelector('#state3-1').dataset.state === 'selecting');
        assert(await start.isDisabled());
        assert.equal(await p.locator('#pick3-1').getAttribute('data-k'), 'edwards:0');
        assert.equal(await role(p, 0).textContent(), '房主 · 队友');
        await shot(p, 'move-to-blue');
        await p.locator('#sit3-3').click(); await seat(p, 3);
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
    // 当前默认是现役。红队要先进入传奇名单，才能在房间选择艾弗森和科比。
    await reds.locator('#front-teams [data-tm=LEG]').click();
    await blues.locator('#front-teams [data-tm=OKC]').click();
    await reds.locator('#front-teams [data-tm=LEG]').click();
    await Promise.all([pick(reds, 'iverson'), pick(blues, 'sga')]);
    for (const p of [host, blues, reds]) await p.waitForFunction(() =>
      document.querySelector('#pick3-3')?.dataset.k === 'iverson:1' && document.querySelector('#pick3-1')?.dataset.k === 'sga:0');
    await ready(reds); await state(host, 3, 'ready'); await state(blues, 3, 'ready');
    await pick(reds, 'kobe'); await state(host, 3, 'selecting'); await state(reds, 3, 'selecting');
    assert.equal(await start.isDisabled(), true, 'changing a pick clears that guest’s readiness');

    // 满房不得抢走他人位置。两人同意后交换队伍，连接和已选球星随本人走。
    await reds.locator('#sit3-1').click();
    await blues.locator('#decline3-3').click();
    await reds.waitForFunction(() => document.querySelector('#sit3-1').dataset.action === 'ask');
    await seat(reds, 3); await seat(blues, 1);
    await ready(blues); await state(host, 1, 'ready');
    await reds.locator('#sit3-1').click();
    await blues.waitForFunction(() => document.querySelector('#sit3-3').dataset.action === 'accept');
    await shot(blues, 'trade-incoming');
    await blues.locator('#sit3-3').click();
    await seat(reds, 1); await seat(blues, 3); await state(host, 3, 'selecting');
    assert.equal(await role(reds, 0).textContent(), '房主 · 队友');
    assert.equal(await blues.locator('#pick3-3').getAttribute('data-k'), 'sga:1');
    assert.equal(await reds.locator('#pick3-1').getAttribute('data-k'), 'kobe:0');
    await blues.locator('#sit3-1').click();
    await reds.waitForFunction(() => document.querySelector('#sit3-3').dataset.action === 'accept');
    await reds.locator('#sit3-3').click(); await seat(blues, 1); await seat(reds, 3);
    console.log('PASS: 空位换队、电脑位保护、满房拒绝与双方交换、准备状态重置。');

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
    await brainChoice(host, false).click();
    assert.equal(await brainChoice(host, false).getAttribute('aria-pressed'), 'true');
    await start.click();
    const clients = [[0, host], ...guests];
    for (const [i, p] of clients) {
      await p.waitForFunction(i => PH.rooms.room.active && PH.game.G.mode === 't3' &&
        PH.game.G.players.length === 6 && PH.game.G.players.find(q => q.ring)?.id === i, i);
      assert.equal(await p.evaluate(() => !!PH.T3.T.brain), false, '各方采用房主选择的原版');
      const roster = await p.evaluate(() => PH.game.G.players.map(q => [q.arch.key, q.tm, q.ctrl]));
      assert.deepEqual(roster.map(q => q[1]), [0, 0, 0, 1, 1, 1]);
      assert.equal(roster[1][0], 'sga');
      assert.equal(roster[3][0], 'kobe');
      assert.equal(roster.some(q => q[2] === 'cpu'), false, 'all six on-court players are human-controlled');
    }
    // 六人局半数三票。重复点击和过期局次均不能多算，房主也不能单独跳过。
    await Promise.all(clients.map(([, p]) => step(p, 100)));
    const voteText = p => p.locator('#skipvote-n').textContent();
    assert.equal(await voteText(host), '0/3');
    await host.bringToFront(); await host.keyboard.press('Escape'); await step(host);
    assert.equal(await voteText(host), '1/3');
    await host.locator('#skipvote').click(); await step(host);
    assert.equal(await voteText(host), '1/3');
    await blues.evaluate(() => PH.rooms.skip('intro', 0));
    await reds.locator('#skipvote').click();
    await host.waitForFunction(() => { window.advanceTime(17); return document.querySelector('#skipvote-n').textContent === '2/3'; });
    await Promise.all(clients.map(([, p]) => step(p, 100)));
    for (const [, p] of clients) assert(await p.evaluate(() => !!PH.game.G.intro), '未达半数，投票者也继续看动画');
    await shot(reds, 'six-vote');
    await blues.bringToFront(); await blues.keyboard.press('Space'); await step(blues);
    for (const [, p] of clients) await p.waitForFunction(() => !PH.game.G.intro);
    console.log('PASS: 六人局三票全房结束；不重复计票，不接受旧票，不提前退出。');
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
    // 房主移至红队后，客机可以坐进旧房主位，之后也可以直接加入房主所在队。
    await duoHost.locator('#sit3-5').click();
    await duoGuest.waitForFunction(() => document.querySelector('#role3-5').textContent === '房主 · 队友');
    await duoGuest.locator('#sit3-0').click(); await seat(duoGuest, 0);
    await duoGuest.locator('#sit3-4').click(); await seat(duoGuest, 4);
    assert.match(await duoGuest.locator('#front-room-info').textContent(), /蓝队 0\/3.*红队 2\/3/);
    await ready(duoGuest);
    const duoStart = duoHost.getByTestId('btn-start');
    await duoStart.click();
    await duoGuest.waitForFunction(() => PH.rooms.room.active && PH.game.G.mode === 't3');
    assert.equal(await duoHost.evaluate(() => PH.game.G.players.filter(q => q.ctrl === 'cpu').length), 4, 'empty seats become CPU when a two-person room starts');
    for (const [page, i] of [[duoHost, 5], [duoGuest, 4]]) {
      await step(page);
      assert.equal(await page.evaluate(() => PH.game.G.players.find(q => q.ring)?.id), i);
      assert.equal(await voteText(page), '0/1');
      assert.equal(await page.evaluate(() => !!PH.T3.T.brain && !PH.T3.T.manager), true, '双人房默认大脑');
    }
    await duoGuest.bringToFront(); await duoGuest.keyboard.press('Escape'); await step(duoGuest);
    for (const p of [duoHost, duoGuest]) await p.waitForFunction(() => !PH.game.G.intro);
    await duoHost.waitForFunction(() => { window.advanceTime(100); return PH.game.G.phase === 'live'; });
    await duoGuest.waitForFunction(() => PH.game.G.phase === 'live');
    await duoGuest.keyboard.down('d'); await step(duoGuest);
    await duoHost.waitForFunction(() => PH.rooms.inputs(PH.frontend.seats())[4]?.mx > .8);
    const x = await duoHost.evaluate(() => PH.game.G.players[4].x);
    await step(duoHost, 210);
    assert(await duoHost.evaluate(() => {
      const plans = PH.T3.T.brain.last;
      return plans?.some(Boolean) && plans.every((c, i) => !c || PH.game.G.players[i].ctrl === 'cpu');
    }), '房主只为电脑球员分配自主跑位');
    assert(await duoHost.evaluate(() => PH.T3.T.inputs[4]?.mx > .8 && !PH.T3.T.inputs[3]?.mx), '真实比赛输入路由到目标位而非连接编号');
    assert(await duoHost.evaluate(x => PH.game.G.players[4].x > x, x), '换队客机控制的是红队二号位');
    await duoGuest.keyboard.up('d'); await step(duoGuest);
    // 红队中间位的客机持球。E 在客机本地显示，传给第二个队友仍由房主判定。
    await duoHost.evaluate(() => {
      const { G } = PH.game;
      Object.assign(G, { phase: 'live', off: 1, needClear: false, shotClock: 24 });
      for (const p of G.players) Object.assign(p, { x: (p.id % 3 - 1) * 4, y: p.tm ? 6 : 11,
        z: 0, vx: 0, vy: 0, vz: 0, stun: 0, action: null, hasBall: p.id === 4 });
      Object.assign(G.ball, { state: 'held', holder: 4, x: 0, y: 6, z: 1, dead: false });
      PH.T3.T.pass = null;
    });
    await step(duoHost, 100);
    await duoGuest.waitForFunction(() => PH.game.G.players[4].hasBall);
    await duoGuest.keyboard.down('e'); await step(duoGuest);
    await duoHost.waitForFunction(() => PH.rooms.inputs(PH.frontend.seats())[4]?.k3?.RB);
    await step(duoHost, 67);
    assert(await duoHost.evaluate(() => !PH.game.G.floats.some(f => /^[AB]$/.test(f.text))), '客机指定传球不向全房发浮字');
    await shot(duoGuest, 'guest-icons');
    await duoGuest.keyboard.down('n'); await step(duoGuest);
    await duoHost.waitForFunction(() => PH.rooms.inputs(PH.frontend.seats())[4]?.k3?.B);
    await step(duoHost, 67);
    assert.equal(await duoHost.evaluate(() => PH.T3.T.pass?.to.id), 5, '红队四号位的 N 对应五号位');
    await duoGuest.keyboard.up('n'); await duoGuest.keyboard.up('e'); await step(duoGuest);
    // 主动离房会发可靠 leave；只关闭中继不代表直连也断开。
    await duoGuest.evaluate(() => PH.rooms.close());
    await duoHost.waitForFunction(() => PH.game.G.players[4].ctrl === 'cpu');
    await duoGuest.context().close();
    assert.notEqual(await duoHost.evaluate(() => PH.game.G.players[5].ctrl), 'cpu');
    await duoHost.context().close();
    console.log('PASS: 两人同队一票跳过，换位后控制与掉线补位正确。');

    // 真人数动态变化：4 人 2 票，投票者离开后 3 人仍需 2 票；再走一人降为 1 票。
    const voteHost = await window(), voteCode = await create(voteHost, 't3');
    const group = [];
    for (const slot of [3, 1, 4]) {
      const p = await window(); await join(p, voteCode); await seat(p, slot); group.push(p);
    }
    // 两个客机同时争取蓝 3，房主按抵达顺序确认；后到的既不能挤掉对方，也不能自动变成换位申请。
    await Promise.all(group.slice(0, 2).map(p => p.evaluate(() => document.querySelector('#sit3-2').click())));
    await voteHost.waitForFunction(() => PH.frontend.seat(2).role === 'other');
    await Promise.all(group.map(p => p.waitForFunction(() => !PH.frontend.moving())));
    assert.equal((await Promise.all(group.map(p => p.evaluate(() => PH.frontend.mySeat())))).filter(i => i === 2).length, 1);
    await Promise.all(group.map(ready));
    await voteHost.getByTestId('btn-start').click();
    for (const p of [voteHost, ...group]) {
      await p.waitForFunction(() => !!PH.game.G.intro);
      await step(p, 100); assert.equal(await voteText(p), '0/2');
    }
    const waitVotes = (p, want) => p.waitForFunction(want => {
      window.advanceTime(17); return document.querySelector('#skipvote-n').textContent === want;
    }, want);
    await group[0].locator('#skipvote').click(); await waitVotes(voteHost, '1/2');
    await group[0].evaluate(() => PH.rooms.close()); await waitVotes(voteHost, '0/2');
    await group[1].locator('#skipvote').click(); await waitVotes(voteHost, '1/2');
    assert(await group[1].evaluate(() => !!PH.game.G.intro));
    await group[2].evaluate(() => PH.rooms.close());
    await voteHost.waitForFunction(() => !PH.game.G.intro); await group[1].waitForFunction(() => !PH.game.G.intro);
    await Promise.all([voteHost, ...group].map(p => p.context().close()));
    console.log('PASS: 争用空位只有一个胜者；离场票作废，四人变三人仍需两票，两人时自动结算。');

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
