// 在真实菜单和本地房间里走开局、重新开球。只固定抽场的随机输入，不写入场景或比赛配置。
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:',
    staticDir: path.resolve(__dirname, '..'), selfApi: true, turnSecret: '', turnHost: '' });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
    async function open(team = false) {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
      p.setDefaultTimeout(15000);
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      await p.addInitScript(team => {
        Object.defineProperty(navigator, 'getGamepads', { value: () => [] });
        localStorage.setItem('ph_autofs', 'off');
        localStorage.setItem('ph_control3', team ? 'team' : 'role');
      }, team);
      await p.goto(origin + '/?form=0&opening=0');
      await p.waitForFunction(() => !!window.advanceTime);
      await p.evaluate(() => advanceTime(17));
      return p;
    }

    async function check(label, mode, host, guest) {
      await host.waitForFunction(m => PH.game.G.mode === m, mode);
      const { ids, first, added } = await host.evaluate(() => ({
        ids: ['arena', ...PH.COURTS.list.map(c => c.id)], first: PH.render.scene,
        added: PH.COURTS.list.filter(c => c.category).length
      }));
      assert.equal(new Set(ids).size, 62);
      assert.equal(added, 52);
      assert(ids.includes(first));
      if (guest) await guest.waitForFunction(([m, id]) => PH.rooms.room.active &&
        PH.game.G.mode === m && PH.render.scene === id, [mode, first], { polling: 30 });
      // 上一场不参与这次抽取，首场场地留到最后一次再测。
      for (const id of [...ids.filter(i => i !== first), first]) {
        const actual = await host.evaluate(({ ids, id }) => {
          const prev = PH.render.scene;
          if (localStorage.getItem('ph_court') !== prev) throw Error('未记住上一场 ' + prev);
          const pool = ids.filter(i => i !== prev);
          const random = Math.random;
          let draws = 0;
          Math.random = () => {
            if (!new Error().stack.includes('at pickCourt ')) return random();
            draws++;
            return (pool.indexOf(id) + .5) / pool.length;
          };
          try { document.getElementById('btn-restart').click(); }
          finally { Math.random = random; }
          return [draws, PH.render.scene, localStorage.getItem('ph_court'), PH.game.G.mode];
        }, { ids, id });
        assert.deepEqual(actual, [1, id, id, mode], label + ' ' + id);
        if (guest) await guest.waitForFunction(([m, id]) => PH.game.G.mode === m && PH.render.scene === id,
          [mode, id], { polling: 25, timeout: 5000 });
      }
      console.log('PASS', label, ids.length, 'courts,', added, 'new', guest ? 'host + guest' : '');
      await host.context().close();
      if (guest) await guest.context().close();
    }

    for (const [entry, mode, team] of [['1v1','cpu'], ['1v1','2p'], ['king','cpu'], ['t3','t3',false], ['t3','t3',true]]) {
      const p = await open(team);
      await p.getByTestId('home-solo').click();
      await p.getByTestId('solo-' + entry).click();
      if (mode === '2p') await p.getByTestId('mode-2p').evaluate(el => el.click());
      await p.locator('#btn-start').click();
      if (entry === 'king') await p.locator('#kv-go').click();
      if (mode === 't3') assert.equal(await p.evaluate(() => !!PH.T3.T.control), team);
      await check(entry + '-' + (team ? 'team' : mode), mode, p);
    }

    for (const format of ['duel', 't3']) {
      const host = await open(), guest = await open();
      for (const p of [host, guest]) await p.getByTestId('home-online').click();
      await host.locator('#front-create-open').click();
      await host.locator('#front-room-mode').selectOption(format);
      await host.locator('#front-create button[type=submit]').click();
      await host.waitForFunction(() => !!PH.rooms.room.code);
      const code = await host.locator('#front-invite-code').textContent();
      await guest.locator('.front-lobby .front-direct summary').click();
      await guest.locator('#front-direct-mode').selectOption(format === 't3' ? 't3' : 'online');
      await guest.locator('#front-direct-code').fill(code);
      await guest.locator('#front-direct-join').click();
      if (format === 't3') await guest.locator('#front-guest-ready').click();
      else await guest.locator('#front-guest-wait').waitFor();
      await host.locator('#btn-start').click();
      await check('online-' + format, format === 't3' ? 't3' : '2p', host, guest);
    }
    assert.deepEqual(errors, []);
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
