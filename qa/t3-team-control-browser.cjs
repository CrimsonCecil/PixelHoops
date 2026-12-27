// 单机 3V3 的选人、AI 切换、传接球换控、防守切人和按键交接。BASE_URL 可指定线上只读验收。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  let server;
  if (!process.env.BASE_URL) {
    const { startServer } = await import('../tencent/server.mjs');
    server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', staticDir: path.resolve(__dirname, '..'),
      selfApi: true, turnSecret: '', turnHost: '' });
  }
  const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:' + server.port).origin, errors = [];
  const safe = { serviceWorkers: 'block', ignoreHTTPSErrors: process.env.PH_IGNORE_HTTPS === '1' };
  async function readOnly(ctx) {
    ctx.setDefaultTimeout(server ? 18000 : 90000);
    await ctx.route('**/*', route => {
      const req = route.request();
      return new URL(req.url()).origin === origin && ['GET','HEAD'].includes(req.method()) ? route.continue() : route.abort();
    });
    await ctx.routeWebSocket(/.*/, ws => ws.close());
  }
  let browser;
  try {
    browser = await chromium.launch({ headless: true,
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    const context = await browser.newContext({ ...safe, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await readOnly(context);
    await context.addInitScript(() => {
      localStorage.setItem('ph_autofs', 'off');
      const pad = window.qaPad = { id: 'QA Xbox', mapping: 'standard', index: 0, connected: false,
        axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      Object.defineProperty(navigator, 'getGamepads', { value: () => pad.connected ? [pad] : [] });
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    const visit = async (query) => {
      await page.goto(origin + '/' + query);
      await page.locator('#front-circuit').waitFor({ state: 'attached' });
      await step(page);
    };
    const mode = (name) => page.locator('[data-control3="' + name + '"]:visible');
    const finishIntro = async () => {
      await page.evaluate(() => { if (PH.game.G.intro) PH.game.introEnd(); });
      await step(page, 1040);
      assert.equal((await state(page)).phase, 'live');
    };
    const ai = on => page.locator('[data-brain3="' + Number(on) + '"]:visible');
    const checkAI = async (p, on) => {
      assert.deepEqual(await p.evaluate(() => [!!PH.T3.T.brain, !!PH.T3.T.manager, PH.game.G.tape.meta.brain,
        !!PH.game.G.tape.meta.camera, PH.game.G.players.filter(v => v.ctrl !== 'cpu').length]), [on,false,on,false,1]);
    };
    const start = async (id = 'btn-start', on = true) => {
      await page.getByTestId(id).click(); await finishIntro(); await checkAI(page, on);
    };
    const preview = async on => {
      assert.equal(await ai(on).getAttribute('aria-pressed'), 'true');
      await page.waitForFunction(on => [...document.querySelectorAll('iframe')].some(el => {
        const t = el.contentWindow?.PH?.T3?.T;
        return t?.on && !!t.brain === on && !t.manager;
      }), on);
    };
    const save = () => page.evaluate(() => localStorage.getItem(PH.circuit.storageKey));

    await visit('?mode=street-circuit');
    await page.getByTestId('circuit-draft-open').click();
    for (let i = 0; i < 3; i++) {
      await page.locator('dialog[open] [data-draft-card]').first().click();
      await page.getByTestId('circuit-sign').click();
    }
    const circuitSave = await save();
    await page.locator('[data-cc-player="2"]').click();
    assert.equal(await page.locator('[data-cc-player="2"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await save(), circuitSave, '选主控不写赛程存档');
    await preview(true);
    await shot(page, 'circuit-role');
    await start('circuit-go');
    let s = await state(page);
    assert.deepEqual([s.human, s.ring, s.holder], [[2], [2], 2]);
    assert.match(await page.locator('#pc0').textContent(), new RegExp(s.name));
    await shot(page, 'circuit-role-game');
    await page.keyboard.down('d'); await step(page, 200); await page.keyboard.up('d');
    assert.equal(await page.evaluate(() => {
      const e = PH.game.G.tape.inputs.at(-1);
      return e.player === 2 && e.left[0] === 1;
    }), true, '输入实际派给选中的内线');
    await page.keyboard.press('Escape');
    await start('btn-restart');
    assert.deepEqual((await state(page)).human, [2], '本关重开保留主控');

    await visit('?mode=street-circuit');
    assert.equal(await page.locator('[data-cc-player="2"]').getAttribute('aria-pressed'), 'true');
    const beforeMode = await save();
    await mode('team').click();
    assert.equal(await page.locator('[data-cc-player]').count(), 0, '全队不要求配置主控');
    assert.equal(await save(), beforeMode, '模式偏好不写赛程存档');
    await ai(false).click(); await preview(false);
    assert.equal(await save(), beforeMode, '切换电脑策略不改变赛程');
    await shot(page, 'circuit-team');
    await start('circuit-go', false);
    await page.keyboard.press('Escape');
    await page.locator('#set-title').waitFor({state:'visible'});
    assert.match(await page.locator('#set-title').textContent(), /原版/);
    await start('btn-restart', false);
    s = await state(page);
    assert.deepEqual(s.ring, s.human);
    assert.deepEqual(s.ring, [s.holder]);

    await visit('?menu=t3');
    assert.equal(await mode('team').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.lobby3-role:visible').count(), 0);
    assert.equal(await ai(true).getAttribute('aria-pressed'), 'true');
    await ai(false).click();
    assert.equal(await mode('team').getAttribute('aria-pressed'), 'true');
    await start('btn-start', false);
    await page.keyboard.press('Escape'); await start('btn-restart', false);
    await visit('?menu=t3&brain=0');
    assert.equal(await ai(false).getAttribute('aria-pressed'), 'true');
    await ai(true).click();
    await shot(page, 'local-team');
    await start();
    await shot(page, 'pass-before');
    await page.evaluate(() => PH.game.seed(27));
    await page.keyboard.down('e');
    await step(page);
    // 开场构图随所选镜头变化。屏内跟人，越过画面边缘时键帽留在同侧。
    const opening = await passIcons(page);
    assert.equal(opening.length, 2);
    assert(opening.every(q => q.anchored), '开场指定传球键应跟随队友或指向屏外');
    await shot(page, 'pass-icons-opening');
    const placeMates = async (x, y) => {
      await page.evaluate(([x, y]) => {
        const g = PH.game.G, h = g.players[g.ball.holder];
        const mates = g.players.filter(p => p.tm === h.tm && p !== h);
        mates.forEach((p, i) => Object.assign(p, { x: i ? -x : x, y, vx: 0, vy: 0 }));
      }, [x, y]);
      await step(page);
      return passIcons(page);
    };
    // 两人仍在场内，靠近镜头跑到画面左右两侧之外。再进屏，交叉换边。
    const edges = await placeMates(-7, 3);
    assert.deepEqual(edges.map(q => q.outside), [-1, 1], '分别跑出左右画面');
    assert(edges.every(q => q.anchored), '两侧键帽应各自停在距边缘 12 像素、对应队友头顶的高度');
    await shot(page, 'pass-icons-edges');
    const icons = await placeMates(-4, 7);
    assert.equal(icons.length, 2);
    assert(icons.every(q => q.onHead), '指定传球键出现在两个队友头顶');
    await shot(page, 'pass-icons');
    await step(page, 1550);
    const moved = await placeMates(4, 7);
    assert.equal(moved.length, 2);
    assert(moved.every(q => q.onHead), '长按超过旧浮字寿命后仍跟随球员');
    assert.notEqual(moved[0].x < moved[1].x, icons[0].x < icons[1].x, '队友换边，键帽跟人');
    await shot(page, 'pass-icons-moved');
    if (process.env.PH_CONTROL_SHOTS) fs.writeFileSync(path.join(process.env.PH_CONTROL_SHOTS, 'pass-icons.json'),
      JSON.stringify({ opening, edges, icons, moved }, null, 2));
    await page.keyboard.up('e'); await step(page);
    assert((await passIcons(page)).every(q => !q.visible), '松开立即消失');
    await visit('?menu=t3'); await start();
    const from = (await state(page)).holder;
    await page.evaluate(() => PH.game.seed(17));
    await page.keyboard.down('o');
    const tip = await page.evaluate(() => {
      const G = PH.game.G;
      for (let i = 0; i < 55; i++) {
        advanceTime(1000 / 60);
        if (G.ball.state === 'loose' && G.ball.passTip) return [G.ball.holder, G.tape.passes.length,
          G.players.filter(p => p.hasBall).length, G.players[G.ball.lastTouch].tm, G.stats.reduce((n, s) => n + s.stl, 0)];
      }
    });
    assert.deepEqual(tip, [-1, 1, 0, 1, 0], '传球碰到防守人落地，未接稳不能给接球人确权或直接计抢断');
    await page.keyboard.up('o');
    // 同一个传球键和随机序列，腾出传球路线，单独核对接稳后的换控和持键隔离。
    await visit('?menu=t3'); await start();
    assert.equal((await state(page)).holder, from);
    await page.evaluate(() => {
      PH.game.seed(17);
      const G = PH.game.G, h = G.players[G.ball.holder];
      G.players.filter(p => p.tm !== h.tm).forEach((p,i) => Object.assign(p, { x:(i-1)*3, y:12, vx:0, vy:0 }));
      G.players.filter(p => p.tm === h.tm && p !== h).forEach((p,i) => Object.assign(p, { x:i ? 3 : -3, y:5, vx:0, vy:0 }));
    });
    await page.keyboard.down('o');
    await step(page, 1080);
    s = await state(page);
    assert.notEqual(s.holder, from);
    assert.deepEqual([s.human, s.ring, s.off, s.passes], [[s.holder], [s.holder], 0, [[from, s.holder]]], '接球切人；按住传球不会再传');
    assert.match(await page.locator('#pc0').textContent(), new RegExp(s.name));
    const tape = await page.evaluate(() => PH.game.G.tape);
    assert.deepEqual([...new Set(tape.inputs.map(e => e.seat))], [tape.meta.localSeat]);
    assert.equal(tape.inputs[tape.passes[0].input].player, from);
    assert.equal(tape.inputs.at(-1).player, s.holder);
    await page.keyboard.up('o');
    await shot(page, 'pass-after');

    await visit('?menu=t3');
    await page.locator('#ma-t3-side').click();
    await mode('role').click();
    assert.equal(await page.locator('#role3-0').getAttribute('aria-pressed'), 'true', '换边后单人主控还在原位');
    await mode('team').click();
    assert.match(await page.locator('#ma-t3-side').textContent(), /红队/);
    await start();
    const defenders = [(await state(page)).ring[0]];
    await page.keyboard.down('d');
    await page.keyboard.down('o');
    await step(page, 100);
    defenders.push((await state(page)).ring[0]);
    assert.equal(await page.evaluate(() => PH.game.G.tape.inputs.at(-1).left[0]), 1, '切人时保留移动');
    await step(page, 120);
    assert.deepEqual((await state(page)).ring, [defenders[1]], '按住不连续切人');
    await page.keyboard.up('d');
    await page.keyboard.up('o'); await step(page);
    await page.evaluate(() => { qaPad.connected = true; qaPad.buttons[0].pressed = true; });
    await step(page);
    defenders.push((await state(page)).ring[0]);
    assert.deepEqual(defenders.slice().sort(), [3, 4, 5], '键盘 O、手柄 A 都能切到同队的另一人');
    assert.deepEqual((await state(page)).human, [defenders[2]]);
    await page.evaluate(() => { qaPad.connected = false; });

    // 让当前防守人捡到活球，验证同一名球员从防守切到进攻也要松开共用键。
    await page.keyboard.down('k');
    await step(page);
    await page.evaluate(() => {
      const G = PH.game.G, p = G.players.find(q => q.ring);
      Object.assign(p, { x: 6.9, y: 8.8, z: 0, vx: 0, vy: 0, action: null, stun: 0 });
      PH.game.t5.looseBall({ x: p.x, y: p.y, z: 0.6 }, 0, 0, 0, G.ball.lastTouch);
      G.ball.noPick = 0;
    });
    await step(page, 300);
    s = await state(page);
    assert.deepEqual([s.human, s.ring, s.off, s.holder], [[defenders[2]], [defenders[2]], 1, defenders[2]]);
    assert.ok(!s.action, '按着抢断键拿球不会误触终结');
    await page.keyboard.up('k'); await step(page);
    await page.keyboard.down('j'); await step(page);
    s = await state(page);
    assert.ok(['shot', 'layup'].includes(s.action), '松开再按可以立即出手');
    await page.keyboard.up('j');

    const card = page.locator('#pc0'), visible = await card.isVisible();
    // advanceTime 只推进比赛，切换信息的 sysKeys 在浏览器动画帧中读取。两个按键都等真实帧处理完再断言。
    const infoKey = async key => {
      await page.keyboard.press(key); await step(page);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    };
    await infoKey('i');
    assert.equal(await card.isVisible(), visible, '高吊键不会切换球员信息');
    await infoKey('b');
    assert.notEqual(await card.isVisible(), visible, 'B 单独切换球员信息');
    await page.getByTestId('btn-pause').click();
    assert.match(await page.locator('#set-title').textContent(), /AI 大脑/);
    await page.getByTestId('btn-help2').click();
    assert(await page.locator('#help-tabs [data-h=t3].on').isVisible());
    assert.match(await page.locator('#help-body').innerText(), /传球.*要球.*防守切人/);
    await shot(page, 'team-keyboard');

    const mobile = await browser.newPage({ ...safe, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    mobile.on('pageerror', e => errors.push(e.message));
    await readOnly(mobile.context());
    await mobile.addInitScript(() => {
      Object.defineProperty(navigator, 'getGamepads', { value: () => [] });
      localStorage.setItem('ph_autofs', 'off'); localStorage.setItem('ph_control3', 'team');
    });
    await mobile.goto(origin + '/?menu=t3');
    await mobile.locator('#ma-t3-side').tap();
    await mobile.getByTestId('btn-start').tap();
    await mobile.evaluate(() => PH.game.introEnd());
    await step(mobile, 1040); await checkAI(mobile, true);
    const touch = mobile.locator('#tbpass'), before = await state(mobile);
    assert.equal(await touch.textContent(), '切人');
    await touch.dispatchEvent('touchstart');
    await step(mobile);
    await touch.dispatchEvent('touchend');
    assert.notDeepEqual((await state(mobile)).ring, before.ring, '触屏切人按钮跟手柄行为一致');
    await shot(mobile, 'touch-defense');
    assert.deepEqual(errors, []);
    console.log('PASS: 街区之王第三位主控、重开与存档；全队直接开赛、屏内外传球键与换边、接球换控、录像跟人、键盘/手柄/触屏防守切人、持键隔离。');
  } finally { await browser?.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

function step(page, ms = 17) { return page.evaluate(ms => window.advanceTime(ms), ms); }
function passIcons(page) {
  return page.evaluate(() => {
    const R = PH.render, G = PH.game.G, me = G.players[G.ball.holder];
    const ctx = R.getCtx(), rgba = ctx.getImageData(0, 0, R.W, R.H).data;
    const canvas = ctx.canvas.getBoundingClientRect(), scale = canvas.width / R.W;
    const cards = ['pc0', 'pc1', 'scorebar'].map(id => document.getElementById(id).getBoundingClientRect());
    return G.players.filter(p => p.tm === me.tm && p !== me).map((p, i) => {
      const { x, y, s } = p.headScreen, color = i ? 0xff7973 : 0x64ffa1;
      let count = 0, sx = 0, sy = 0;
      for (let j = 0; j < rgba.length; j += 4) {
        if ((rgba[j] << 16 | rgba[j + 1] << 8 | rgba[j + 2]) !== color) continue;
        count++; sx += j / 4 % R.W; sy += Math.floor(j / 4 / R.W);
      }
      // passIcons3 的 12×12 键帽留出指向箭头的空间。核对画布上的实际颜色重心。
      const tx = Math.round(x), outside = tx < 0 ? -1 : tx >= R.W ? 1 : 0;
      // 近镜头时队友可能出屏，边缘键帽还要避开信息卡。按实测的遮挡底边核对纵坐标。
      const px = Math.max(12, Math.min(R.W - 12, tx));
      let top = 7;
      for (const r of cards) {
        if (r.width && r.height && canvas.left + (px + 6) * scale > r.left && canvas.left + (px - 6) * scale < r.right)
          top = Math.max(top, Math.ceil((r.bottom - canvas.top) / scale) + 7);
      }
      const expectedY = Math.max(top, Math.min(R.H - 12, Math.round(y - s * .31) - 11));
      const ok = count > 40 && count < 80 && Math.abs(sy / count - expectedY) < 4;
      const onHead = !outside && ok && Math.abs(sx / count - x) < 3;
      const anchored = tx >= 12 && tx <= R.W - 12 ? onHead : ok && Math.abs(sx / count - (tx < 12 ? 12 : R.W - 12)) < 3;
      return { x, y, outside, visible: count > 40, onHead, anchored, cx: sx / count, cy: sy / count, count };
    });
  });
}
function state(page) {
  return page.evaluate(() => {
    const G = PH.game.G, local = G.players.find(p => p.ring);
    return { holder: G.ball.holder, off: G.off, phase: G.phase, name: local?.arch.name, action: local?.action?.type,
      ring: G.players.filter(p => p.ring).map(p => p.id), human: G.players.filter(p => p.ctrl !== 'cpu').map(p => p.id),
      passes: G.tape?.passes.map(p => [p.from, p.to]) };
  });
}
async function shot(page, name) {
  const dir = process.env.PH_CONTROL_SHOTS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + '.png') });
}
