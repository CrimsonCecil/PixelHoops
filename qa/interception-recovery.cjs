// 接偏或拨出的传球还在争抢时不报截获；防守方真正拿稳，轻提示只落在接管球的那个人手边。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dt = 1 / 120;
function scene(mode, local) {
  const c = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {}, navigator: { getGamepads: () => [] } });
  c.window = c;
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3', 'team5']) {
    let src = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
    if (name === 'game') src = src.replace('_qa: {', '_qa: { updateBall, updatePlayer,');
    if (name === 'team3') src = src.replace('PH.T3 = {', 'PH.T3 = { send, passStep,');
    if (name === 'team5') src = src.replace('doPass: doPass,', 'passStep: passUpdate, doPass: doPass,');
    vm.runInContext(src, c, { filename: name + '.js' });
  }
  const { game, T3, T5 } = c.PH, { G, t5: A } = game;
  game.seed(7);
  if (mode === 3) {
    T3.start({ slots: ['luka', 'curry', 'jokic', 'fox', 'kat', 'durant'].map(arch => ({ arch, role: 'human' })), local: local < 0 ? -1 : local * 3, replay: false });
  } else T5.start({ home: 'LAL', away: 'BOS', human: local });
  const api = mode === 3 ? T3 : T5, T = api.T, stepBall = () => { G.time += dt; if (mode === 5) T.time += dt; game._qa.updateBall(dt); };
  Object.assign(G, { phase: 'live', time: 2, off: 0, banner: null, needClear: false });
  Object.assign(T, { phase: 'live', off: 0 });
  const [from, to] = G.players.filter(p => p.tm === 0), [tipper, picker] = G.players.filter(p => p.tm === 1);
  for (const p of G.players) Object.assign(p, { x: -6.4, y: 2, z: 0, vx: 0, vy: 0, vz: 0, hasBall: false, action: null, stun: 0 });
  Object.assign(from, { x: -3, y: 6, face: 0, hasBall: true }); Object.assign(to, { x: 3, y: 6 });
  const b = G.ball, sounds = [];
  Object.assign(b, { state: 'held', holder: from.id, x: from.x, y: from.y, z: 1.2, dead: false, wasShot: false });
  c.PH.audio = { play: s => sounds.push(s), vo() {}, voPreload() {} };
  // 3V3 漏传接管与直接截传共用接球效果，5V5 保留轻档。
  const markers = () => G.fx.parts.filter(q => q.interceptSnap === (mode === 3 ? 'catch' : 'recover'));
  const cues = () => sounds.filter(x => ['interceptGood', 'interceptBad', 'steal', 'interceptRecover', 'interceptSlow'].includes(x));
  function missed(tip) {
    if (tip) { Object.assign(tipper, { x: 0, y: 6 }); Object.assign(T5.TV, { t5_int_grab: 0, t5_int_defl: 1, t5_int_deflD: 10 }); }
    assert(mode === 3 ? T3.send(from, to) : T5.doPass(from, to, 'chest'));
    const P = mode === 3 ? T.pass : T.ps;
    for (let i = 0; i < 300 && b.state === 'pass'; i++) {
      // 接球人临到手才切向另一侧；碰飞场景让实际传球线路上的预判确定成功。
      if (!tip && P.t > (P.duration || P.T) - 0.08) to.y = 11;
      if (tip && P.t >= 0 && P.int) P.int.ch = 1;
      G.time += dt; if (mode === 5) T.time += dt;
      api.passStep(dt);
    }
    assert.equal(b.state, 'loose', '发出的传球确实变成散球');
    if (mode === 3) assert.equal(T.missedPass, from);
    else { assert.equal(T.lostPass.from, from); assert.equal(!!T.lostPass.by, !!tip); if (tip) assert.equal(T.lostPass.by, tipper); }
    assert.equal(G.off, from.tm); assert.equal(markers().length, 0); assert.equal(cues().length, 0, '没有拿稳时不能预报接管');
  }
  function rebound() {
    game._dbg.startShot(from, A.zeroInp(), 'a1', 'set'); game._dbg.releaseShot(from, 1, 'shot');
    assert.equal(b.state, 'shot'); assert.equal(G.lastShot.made, false);
    for (let i = 0; i < 480 && b.state === 'shot'; i++) stepBall();
    assert(b.wasShot && b.state === 'loose');
  }
  function recover(q) {
    for (const p of G.players) Object.assign(p, { x: -6.4, y: 2, action: null, stun: 0, noGrabT: 0 });
    q.ctrl = 'p1';   // 普通真人捡球会发 grab；轻档接管不能再叠它。
    sounds.length = 0;
    const tipped = b.passTip;
    for (let i = 0; i < 240 && b.state === 'loose'; i++) {
      q.x = b.x; q.y = b.y;
      if (tipped) {
        // 挡出后必须面球伸手。只推进球、不更新拾球人的手，不能获得球权。
        q.y -= .36; q.face = Math.PI/2;
        game._qa.updatePlayer(q, A.zeroInp(), dt);
      }
      stepBall();
    }
    if (tipped) {
      const rig = c.PH.dishRig(q);
      const gap = h => Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z);
      assert(Math.min(gap(rig.handL),gap(rig.handR)) <= c.PH.render.BALL_R,'实际触球后才接管挡出球');
    }
    assert.equal(b.state, 'held'); assert.equal(b.holder, q.id);
    for (let i = 0; i < 4; i++) stepBall();
  }
  return { local, G, A, T, from, to, tipper, picker, sounds, cues, markers, missed, rebound, recover };
}
function feedback(f, q, yes) {
  const markers = f.markers();
  assert.equal(markers.length, Number(yes), '仅对手接管丢失的传球产生一个轻档触球标记');
  assert.equal(f.cues().length, Number(yes), '拿稳后只响一次，普通捡球和篮板不响');
  assert.equal(f.G.fx.slow > 0, yes, '双方仅在活球接管时慢放');
  if (!yes) return;
  assert(markers.every(p => p.interceptTeam === q.tm && p.interceptBy === q.id), '轻档属于拿到球的人，不跟失误人或碰球人');
  assert(!f.sounds.some(s => ['possLost', 'grab'].includes(s)), '不叠普通拾球或失权音');
  assert.deepEqual(f.cues(), [f.local < 0 ? 'steal' : f.local === q.tm ? 'interceptGood' : 'interceptBad']);
}
for (const mode of [3, 5]) {
  for (const tip of mode === 5 ? [false, true] : [false]) {
    for (const [turnover, local] of [[true, 1], [true, 0], [true, -1], [false, 0]]) {
      const f = scene(mode, local), { from, to, tipper, picker, G } = f;
      f.missed(tip);
      const q = turnover ? picker : to; f.recover(q); feedback(f, q, turnover);
      assert.equal(G.stats[from.id].tov, Number(turnover));
      assert.equal(G.stats[tipper.id].stl, Number(turnover && tip), '碰飞后由队友捡到，抢断仍记给碰球人');
      assert.equal(G.stats[picker.id].stl, Number(turnover && !tip && mode === 5), '保留两种模式既有的无触球失误记账规则');
    }
  }
  const f = scene(mode, 1); f.rebound(); f.recover(f.picker); feedback(f, f.picker, false);
  assert.equal(f.G.stats[f.picker.id].dreb, 1);
  const loose = scene(mode, 1);
  loose.A.looseBall({ x: 3, y: 6, z: 0.6 }, 0, 0, 0, loose.from.id);
  loose.recover(loose.picker); feedback(loose, loose.picker, false);
  if (mode === 5) {
    const old = scene(5, 1); old.missed(true); old.T.time += 3.1; old.G.time += 3.1;
    old.recover(old.picker); feedback(old, old.picker, false);
    assert.equal(old.G.stats[old.tipper.id].stl, 0, '已过时的触球记录不应重用');
  }
}
console.log('PASS: 3V3 / 5V5 漏传、5V5 拨出传球：防守队拿稳才给捡球人一次轻反馈；进攻捡回、篮板不触发，原统计不变。');
