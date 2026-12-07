// 真正按终结键，从收球、起跳推进到手与筐接触；浏览器也可以用 WinningDunkQA.play(PH, sample, seed, draw) 逐帧查看。
(() => {
  const dt = 1 / 60;
  function stage(PH, sample, seed) {
    const { game, T3 } = PH, { G, t5: A } = game, team = !['duel', 'horn'].includes(sample);
    T3.stop(); game.seed(seed);
    if (team) T3.start({ slots: ['white', 'kuminga', 'kessler', 'zion', 'herro', 'kat'].map(arch => ({ arch, role: 'human' })),
      local: 3, clock: 24, target: 21, replay: false, fouls: false });
    else game.newGame({ mode: '2p', arch0: 'zion', arch1: 'white', target: 21, glen: sample === 'horn' ? 60 : 0, fouls: false });
    const id = team ? 3 : 0, p = G.players[id], tm = team ? 1 : 0;
    Object.assign(G, { phase: 'live', time: 20, off: tm, intro: null, shotClock: 18, tape: null,
      score: sample === 'ordinary' ? [6, 5] : sample === 'tie' ? [20, 18] : sample === 'horn' ? [10, 11] : [20, 20],
      needClear: sample === 'uncleared', clearOk: null, glen: sample === 'horn' ? 60 : 0, gclock: sample === 'horn' ? 0.8 : 0 });
    G.vopt.replay = false;
    G.players.forEach((q, i) => Object.assign(q, { x: i % 2 ? 6.8 : -6.8, y: 2 + i, face: Math.PI / 2,
      vx: 0, vy: 0, speed: 0, z: 0, vz: 0, hasBall: false, cd: 0, action: null, stun: 0 }));
    const stand = sample === 'standing';
    Object.assign(p, { x: 0, y: A.HOOP.y - (stand ? 0.75 : 2.8), hasBall: true, vy: stand ? 0 : 7.5, speed: stand ? 0 : 7.5 });
    Object.assign(G.ball, { state: 'held', holder: id, x: p.x, y: p.y, z: 1, dead: false, lastTouch: id });
    if (team) Object.assign(T3.T, { acquired: G.time, nextPick: Infinity });
    const tick = n => {
      const o = A.zeroInp(); if (n < 3) Object.assign(o, { my: stand ? 0 : 1, a2: true, sprint: true });
      if (team) T3.tick(dt, { [id]: o }); else game.tick(dt, q => q === p ? o : A.zeroInp());
    };
    return { PH, G, A, p, tm, tick };
  }
  function play(PH, sample = 't3', seed = 7, draw = () => {}) {
    const f = stage(PH, sample, seed), { G, A, p, tm, tick } = f;
    const startScore = Array.from(G.score), initial = G.time, active = () => !!PH.game.rimSlowActive?.(G);
    let a, trigger = null, slowSteps = 0, beforeSteps = 0, stallInjected = false, near = false, sawOutcomeEarly = false, clockPlaced = false;
    for (let frame = 0; frame < 240; frame++) {
      const before = G.time, wasActive = active();
      tick(frame);
      if (frame === 0 && p.action?.type !== 'dunk') throw Error(sample + ': finish input did not start a dunk: ' + p.action?.type);
      a ||= p.action;
      // 让两套属性的真实扣篮都处于相同压哨窗口：只摆计时牌，不改手位、动作进度或得分。
      if (!clockPlaced && !a.inSteps && a.T && a.T * 0.8 - a.t > 0.2) {
        const left = a.T * 0.8 - a.t;
        if (sample === 'horn') G.gclock = left - dt;
        if (sample === 'late') G.shotClock = left - 0.075;
        clockPlaced = true;
      }
      // 单独的边界：从真正起跳的扣篮进入已有的“提前被挡在远处”动作状态，不给投篮结果或改判定。
      if (sample === 'unreachable' && !a.inSteps && !stallInjected && a.t < 0.15) {
        a.stall = { x: A.HOOP.x + 3.0, y: A.HOOP.y - 1.8 }; stallInjected = true;
      }
      if (!a.done && p.action === a) {
        const b = G.ball, left = a.T * 0.8 - a.t, gap = Math.hypot(b.x - A.HOOP.x, b.y - A.HOOP.y), dz = Math.abs(b.z - A.HOOP.z);
        if (!a.inSteps && gap <= 1.05 && dz <= 0.85) near = true;
        if (active() && !trigger) trigger = { frame, left, gap, dz, simTime: G.time, ownBall: b.holder === p.id && p.hasBall,
          scoringYet: G.score[tm] !== startScore[tm], shotObject: !!b.shot, inSteps: !!a.inSteps };
        if (before === G.time) { if (wasActive || active()) slowSteps++; else beforeSteps++; }
        if (G.lastShot?.who === p.id || G.score[tm] !== startScore[tm] || G.hero?.text === '绝杀') sawOutcomeEarly = true;
      }
      draw({ ...f, a, frame, pending: active(), trigger, slowSteps, sample, seed });
      if (a.done || (G.phase !== 'live' && (sample === 'horn' || sample === 'late'))) {
        const result = { sample, seed, stand: !!a.stand, trigger, near, stallInjected, slowSteps, beforeSteps, sawOutcomeEarly,
          contactFrame: frame, simElapsed: G.time - initial, score: Array.from(G.score), made: !!G.lastShot?.made,
          counted: G.score[tm] > startScore[tm], prob: G.lastShot?.prob, clock: G.gclock,
          timelyTitle: G.hero?.text === '绝杀' && G.hero.t0 === G.time,
          finale: G.hero?.winCue === true && G.fx.cheer >= 4 && G.fx.led?.text === 'GAME WINNER  绝杀',
          bareRim: !!G.fx.rimImpact && G.fx.flash === 0 && G.fx.hit === 0 && G.fx.slow === 0 && !G.fx.scoreFx,
          loose: G.ball.state === 'loose', afterActive: active(), resumed: false };
        const time = G.time;
        for (let j = 0; j < 9; j++) { tick(999); if (active()) result.afterActive = true; }
        result.resumed = G.time > time;
        return result;
      }
    }
    throw Error(sample + ': dunk did not resolve');
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { stage, play };
  else globalThis.WinningDunkQA = { stage, play };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), { play } = module.exports;
  const load = require('./replay-record.cjs').load;
  const src = process.argv[2] && !process.argv[2].startsWith('--') ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null;
  function build() { const P = load(); if (src) P.TUNE.load(src); return P; }
  const P = build(), control = build();
  control.TUNE.set('l1_fxWinSlow', 0);
  const all = [];
  // 同样的输入和随机种子，只开关绝杀慢放；同时覆盖普通命中与够到筐但打铁。
  for (const sample of ['duel', 't3']) {
    const rows = [];
    for (let i = 0; i < 160; i++) {
      const seed = i === 0 ? 7 : i * 59 + 11, r = play(P, sample, seed), ref = play(control, sample, seed);
      assert.deepEqual(r.score, ref.score); assert.equal(r.made, ref.made);
      assert(Number.isFinite(r.prob) && r.prob > 0 && r.prob < 1);
      assert.equal(r.prob, ref.prob, 'slowing a dunk must not change its make probability');
      assert(Math.abs(r.simElapsed - ref.simElapsed) < 1e-7, 'same simulation instant at rim contact');
      assert(r.trigger && r.slowSteps > 0 && !ref.trigger && ref.slowSteps === 0, 'clutch near-rim slowdown affects real frames');
      assert(r.trigger.left >= -1e-8 && r.trigger.left <= P.game.K.fxWinSlowT + 1e-6 && r.trigger.gap <= 1.05 && r.trigger.dz <= 1.15);
      assert(r.trigger.ownBall && !r.trigger.inSteps && !r.trigger.shotObject && !r.trigger.scoringYet);
      assert(!r.sawOutcomeEarly && !r.beforeSteps && !r.afterActive);
      if (sample === 't3') {
        assert.equal(r.timelyTitle, r.counted, '只有实际扣进并制胜才同拍弹字');
        assert.equal(r.finale, r.counted, '制胜扣篮保留绝杀大字和欢呼，扣飞时没有');
        if (r.counted) assert(r.bareRim, '制胜扣篮仍有篮架弹动，画面不加一层闪屏或蒙皮');
      }
      assert(r.contactFrame > ref.contactFrame);
      if (!r.made) assert(r.resumed, 'a missed dunk returns to live clock');
      rows.push(r);
      if (rows.some(x => x.made) && rows.some(x => !x.made)) break;
    }
    assert(rows.some(x => x.made && x.counted) && rows.some(x => !x.made && !x.counted && x.near), 'both made and missed rim attempts tested');
    all.push(...rows);
  }
  for (const sample of ['ordinary', 'tie', 'uncleared', 'unreachable', 'late']) {
    const r = play(P, sample, 7);
    assert(!r.trigger && r.slowSteps === 0 && !r.afterActive, sample + ': no clutch slow');
    if (sample === 'unreachable') assert(r.stallInjected && !r.made && !r.counted);
    if (sample === 'uncleared' || sample === 'late') assert(!r.counted);
  }
  const disabled = build(); disabled.TUNE.set('l1_fxWinSlowT', 0);
  assert(!play(disabled, 't3', 7).trigger, 'zero lead disables dunk slowdown too');
  const standing = play(P, 'standing', 7);
  assert(standing.stand && standing.slowSteps > 0 && !standing.afterActive, 'real two-foot standing dunk');
  const horn = play(P, 'horn', 7), hornRef = play(control, 'horn', 7);
  assert(horn.trigger && horn.slowSteps > 0 && !horn.afterActive && horn.clock === 0);
  assert.deepEqual(horn.score, hornRef.score, 'timed duel settles the same dunk at the horn');
  // 主机拍真实网络快照，客机只应用状态；空中扣篮的提示不可依赖本地动作引用或 ball.shot。
  const vm = require('node:vm'), main = fs.readFileSync(require('node:path').join(__dirname, '../js/main.js'), 'utf8');
  const net = main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomAction'));
  function side(PH, role) {
    const ctx = vm.createContext({ PH, GM: PH.game, G: PH.game.G, localSlot: role === 'guest' ? 0 : 3,
      performance: { now: () => 0 }, room: { role, active: true, links: new Map([[3, {}]]) } });
    vm.runInContext(net, ctx);
    return code => vm.runInContext(code, ctx);
  }
  const host = build(), guest = build();
  const seed = all.find(r => r.sample === 't3' && r.counted).seed;
  module.exports.stage(guest, 't3', seed);
  const snap = side(host, 'host'), recv = side(guest, 'guest');
  let positive = false, ended = false;
  play(host, 't3', seed, ({ G, a, p }) => {
    const on = host.game.rimSlowActive(G);
    if (on && positive || !on && (!a.done || ended)) return;
    const state = snap('roomSnapshot()');
    recv('roomState(' + JSON.stringify(state) + ')');
    assert.equal(guest.game.rimSlowActive(guest.game.G), on, 'guest renderer agrees with host on the active frame');
    if (on) {
      positive = true;
      assert(state.players[p.id].action?.rimSlow > 0 && state.ball.state === 'held' && !state.ball.shot);
    } else {
      ended = true;
      assert.equal(guest.game.G.hero?.text, '绝杀', '客机收到同拍记分的绝杀提示');
      assert.equal(guest.game.G.hero.winCue, true, '客机也用无蒙皮的标题和火花');
      assert.deepEqual(Array.from(guest.game.G.score), Array.from(G.score));
    }
  });
  assert(positive && ended);
  console.log('PASS ' + (src ? 'supplied profile' : 'defaults') + ': real running/standing dunks, duel & 3V3, made and missed without changing odds, timing or score; ' +
    'timed winner, shot-clock violation, ordinary/tie/uncleared/out-of-reach, disabled settings and guest snapshot. ' + all.length + ' paired seeds.');
}
