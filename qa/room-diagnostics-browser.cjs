const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

// 真浏览器、内存房间中继。模拟候选只随协商描述送达，以及浏览器端无法建立直连。
(async () => {
  const root = path.resolve(__dirname, '..');
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:',
    staticDir: process.env.PH_TEST_STATIC || root, selfApi: true, turnSecret: '', turnHost: '' });
  const base = 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [], relayedGame = [], diagWrites = [];
  try {
    async function client(blocked = false, memoryOnly = false) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
      page.setDefaultTimeout(18000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => { if (r.method() !== 'GET' && (/diag/i.test(r.url()) || (r.postData() || '').includes('pixelhoops-network-v1'))) diagWrites.push(r.method()); });
      await page.route('**/*', r => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
      if (memoryOnly) await page.addInitScript(() => {
        Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('disabled', 'SecurityError'); } });
      });
      await page.addInitScript(blocked => {
        localStorage.setItem('ph_autofs', 'off');
        const Peer = window.RTCPeerConnection, send = WebSocket.prototype.send;
        window.RTCPeerConnection = class extends Peer {
          constructor(cfg) { super({ ...cfg, iceServers: [] }); }
          async setLocalDescription(sdp) {
            await super.setLocalDescription(sdp);
            if (this.iceGatheringState !== 'complete') await new Promise(resolve => {
              const done = () => { if (this.iceGatheringState === 'complete') { this.removeEventListener('icegatheringstatechange', done); resolve(); } };
              this.addEventListener('icegatheringstatechange', done); done();
            });
          }
          setRemoteDescription(d) {
            return super.setRemoteDescription(blocked ? { type: d.type, sdp: d.sdp.replace(/^a=candidate:.*\r?\n/gm, '') } : d);
          }
        };
        WebSocket.prototype.send = function (data) {
          if (typeof data === 'string') {
            const m = JSON.parse(data), body = m.msg || m;
            if (body.type === 'rtc' && body.kind === 'ice') return;
          }
          return send.call(this, data);
        };
      }, blocked);
      page.on('websocket', ws => ws.on('framesent', e => {
        if (typeof e.payload !== 'string') return;
        const envelope = JSON.parse(e.payload), m = envelope.msg || envelope;
        if (['state', 'input', 'lobby', 'start'].includes(m.type)) relayedGame.push(m.type);
      }));
      await page.goto(base + '/?form=0&opening=0'); await page.waitForFunction(() => !!window.advanceTime);
      await page.getByTestId('home-online').click();
      return page;
    }
    async function create(h, mode = 't3') {
      await h.evaluate(() => PH.TUNE.set('net_direct', 1));
      await h.locator('#front-create-open').click(); await h.locator('#front-room-mode').selectOption(mode);
      await h.locator('#front-create button[type=submit]').click();
      await h.waitForFunction(() => !!PH.rooms.room.code);
      return h.locator('#front-invite-code').textContent();
    }
    async function join(g, code, mode = 't3') {
      await g.locator('.front-lobby .front-direct summary').click(); await g.locator('#front-direct-mode').selectOption(mode);
      await g.locator('#front-direct-code').fill(code); await g.locator('#front-direct-join').click();
    }
    const [h, g] = await Promise.all([client(), client()]);
    const code = await create(h); await join(g, code);
    await g.waitForFunction(() => !!PH.rooms.room.code || document.querySelector('#menu-status')?.textContent.includes('直连失败'));
    assert(await g.evaluate(() => !!PH.rooms.room.code && PH.rooms.room.direct && PH.rooms.room.transport === 'p2p'),
      '双方已收集到候选：只使用最终 SDP 也应能强制直连');
    await g.locator('#front-guest-ready').click(); await h.getByTestId('btn-start').click();
    for (const p of [g, h]) { await p.waitForFunction(() => PH.rooms.room.active && !!PH.game.G.intro); await p.evaluate(() => PH.game.introEnd()); }
    await g.waitForFunction(() => PH.game.G.phase === 'live' && PH.game.G.time > 3);
    console.log('PASS: real DataChannels start a 3V3 match with only candidates in the final SDP.');
    const out = process.env.PH_DIAG_SHOTS;
    if (out) await fs.mkdir(out, { recursive: true });
    async function exported(page, selector, label, storage = 'local-indexeddb') {
      const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
      assert.match(file.suggestedFilename(), /^PixelHoops-联机诊断-.*\.json$/);
      const raw = await fs.readFile(await file.path(), 'utf8'), data = JSON.parse(raw);
      assert.equal(data.format, 'pixelhoops-network-v1');
      assert.equal(data.storage, storage);
      assert(!/candidate:|a=ice-|a=fingerprint|192\.168\.|127\.0\.0\.|\.local\b|[?&]token=|wss?:\/\/|turns?:|"(credential|username|sdp|input)"\s*:/i.test(raw),
        'file contains no raw ICE, address, credential, URL or game input');
      if (out && label) {
        await fs.writeFile(path.join(out, label + '.json'), raw);
        await page.screenshot({ path: path.join(out, label + '.png') });
      }
      return data.records;
    }
    await h.getByTestId('btn-pause').click();
    const t = await g.evaluate(() => PH.game.G.time);
    await g.waitForFunction(t => PH.game.G.time > t + 0.8, t, { timeout: 3500 });
    await g.getByTestId('btn-pause').click();
    const [hs, gs] = await Promise.all([exported(h, '#btn-netdiag', 'host'), exported(g, '#btn-netdiag', 'guest')]);
    const hr = hs[0], gr = gs[0];
    assert.equal(hr.role, 'host'); assert.equal(gr.role, 'guest');
    assert.equal(hr.kind, 'match'); assert.match(hr.matchRef, /^[a-f0-9]{24}$/);
    assert.equal(hr.matchRef, gr.matchRef); assert.equal(hr.roomRef, gr.roomRef);
    assert.equal(hr.strict, true); assert.equal(gr.strict, true);
    assert(hr.samples.some(s => s.txStates && s.txStateBytes > 0 && s.frames > 0));
    assert(gr.samples.some(s => s.rxStates && s.rxStateBytes > 0 && s.maxRxGapMs > 0 && s.fps > 0));
    assert(hr.samples.some(s => s.rxInputs > 0) && gr.samples.some(s => s.txInputs > 0), 'counts input traffic without recording buttons');
    assert(gr.peers.some(p => p.transport === 'p2p' && p.route !== 'turn' && p.localHost && p.remoteHost));
    assert(hr.events.some(e => e.type === 'menu-open'));
    console.log('PASS: host settings keep guest clock live; both JSON downloads share a match ID, include frame and network samples, and omit raw connection data.');

    // 同一房间连开三场；返回主菜单、刷新后仍能导出最近两场，旧场不会冒回来。
    let lastRef = gr.matchRef;
    for (let i = 0; i < 2; i++) {
      await h.locator('#btn-restart').click();
      await g.waitForFunction(() => !!PH.game.G.intro);
      for (const p of [g, h]) await p.evaluate(() => PH.game.introEnd());
      await g.waitForFunction(() => PH.game.G.phase === 'live');
      await h.getByTestId('btn-pause').click();
      await g.getByTestId('btn-pause').click();
      const rows = await exported(g, '#btn-netdiag');
      assert.notEqual(rows[0].matchRef, lastRef); lastRef = rows[0].matchRef;
      assert.equal(rows.filter(r => r.kind === 'match').length, 2);
    }
    await g.locator('#btn-quit').click(); await g.reload();
    await g.locator('.front-home [data-tool=set]').click();
    const restored = await exported(g, '#btn-netdiag');
    assert.equal(restored.length, 2); assert.equal(restored[0].matchRef, lastRef);
    assert(!restored.some(r => r.matchRef === gr.matchRef));
    await Promise.all([h.context().close(), g.context().close()]);

    const [sh, sg] = await Promise.all([client(), client()]);
    await join(sg, await create(sh, 'duel'), 'online');
    await sg.waitForFunction(() => !!PH.rooms.room.code);
    await sh.getByTestId('btn-start').click();
    for (const p of [sg, sh]) {
      await p.waitForFunction(() => PH.rooms.room.fxRound > 0 && PH.game.G.intro);
      await p.evaluate(() => PH.game.introEnd());
    }
    await sg.waitForFunction(() => PH.game.G.phase === 'live');
    await sg.evaluate(() => {
      window.goalAudio = 0; window.goalConfetti = 0;
      const audio = PH.audio.play, play = PH.game.roomParticles.play;
      PH.audio.play = function(n, ...args) { if (n === 'swish') goalAudio++; return audio.call(this, n, ...args); };
      PH.game.roomParticles.play = function(e) { if (e[0] === 'confetti') goalConfetti++; return play.call(this, e); };
    });
    await sh.evaluate(() => {
      const send = RTCDataChannel.prototype.send;
      window.skippedStates = 0; window.effectChannels = [];
      RTCDataChannel.prototype.send = function(raw) {
        const m = JSON.parse(raw);
        if (m.type === 'state' && skippedStates < 3) { skippedStates++; return; }
        if (m.type === 'effects') effectChannels.push(this.label);
        return send.call(this, raw);
      };
      PH.game.G.score[1] = 2;
      PH.game.t5.scoreBy(1, 3, 'shot', '三分');
    });
    await sg.waitForFunction(() => PH.game.G.score[1] === 5 && goalConfetti && goalAudio);
    assert.deepEqual(await sg.evaluate(() => [goalConfetti, goalAudio]), [1, 1]);
    assert(await sh.evaluate(() => skippedStates === 3 && effectChannels.length && effectChannels.every(c => c === 'ctrl')));
    await Promise.all([sh.context().close(), sg.context().close()]);
    console.log('PASS: real 1V1 three-pointer survives three missing snapshots; effects use ctrl and play once.');

    const [badHost, badGuest] = await Promise.all([client(true, true), client(true)]);
    await join(badGuest, await create(badHost));
    const [failed, hostFailed] = await Promise.all([exported(badGuest, '#netdiag-lobby', 'failed'), exported(badHost, '#netdiag-lobby', null, 'memory-fallback')]);
    assert.equal(failed[0].kind, 'attempt'); assert.equal(failed[0].status, 'failed');
    assert.equal(failed[0].roomRef, hostFailed[0].roomRef);
    assert(failed[0].peers.some(p => p.strict && p.transport === 'signaling-only'));
    assert(failed[0].events.some(e => e.type === 'direct-failed' && e.value === 'ice'));
    console.log('PASS: persisted last two matches across reload; failed strict connection exported from both lobby windows.');
    assert.deepEqual(errors, []); assert.deepEqual(relayedGame, []); assert.deepEqual(diagWrites, []);
  } finally { await browser.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
