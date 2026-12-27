// node qa/shot-guard.cjs
// 同一出手点只换防守站位或松键帧。防守人的脚步固定，选人、投篮条和命中结算走各赛制原有流程。
'use strict';
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const { game, T3, T5, input } = load();
const { G, t5: A } = game;
const dt = 1 / 60;

function shoot(mode, guard, { key = 'white', range = 7.1, gap = 1.2, late = false, extra = null } = {}) {
  T3.stop(); T5.stop(); game.seed(61);
  if (mode === 3) {
    const slots = [key, 'tatum', 'queta', 'edwards', 'mcdaniels', 'gobert'].map(arch => ({ arch, role: 'human' }));
    T3.start({ slots, local: 0, replay: false });
    Object.assign(T3.T, { acquired: 9, nextPick: Infinity, defTeam: 1, switchAt: Infinity });
  } else if (mode === 5) {
    T5.start({ home: 'BOS', away: 'MIN', human: 0 });
    Object.assign(T5.T, { phase: 'live', time: 10, off: 0 });
  } else game.newGame({ mode: '2p', arch0: key, arch1: 'mcdaniels' });

  const player = k => G.players.find(p => p.arch.key === k);
  const p = player(key), d = player('mcdaniels'), help = mode === 1 ? d : player('edwards');
  if (mode === 5) T5.setCtl(p);
  Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, shotClock: 18,
    clearOk: null, tape: null, chk: null, fouls: false });
  for (const q of G.players) Object.assign(q, { x: q.id % 2 ? 6 : -6, y: 3 + 2 * Math.floor(q.id / 2),
    hasBall: q === p, stam: 100, action: null, vx: 0, vy: 0, speed: 0, z: 0, vz: 0, stun: 0, cd: 0, stance: false });
  Object.assign(p, { x: 0, y: A.HOOP.y - range, face: Math.PI / 2, gotT: 8 });
  if (guard === 'front' || guard === 'both')
    Object.assign(d, { x: 0, y: p.y + gap, face: -Math.PI / 2, stance: true });
  if (guard === 'back' || guard === 'both')
    Object.assign(help, { x: 0, y: p.y - .95, face: Math.PI / 2 });
  if (guard === 'side' || guard === 'double')
    Object.assign(d, { x: -1.35, y: p.y, face: 0, stance: true });
  if (guard === 'double')
    Object.assign(help, { x: 1.38, y: p.y + .4, face: Math.PI, stance: true });
  const third = extra == null ? null : player('gobert');
  if (third) Object.assign(third, { x: 0, y: p.y + extra, face: -Math.PI / 2, stance: true });
  Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, x: p.x, y: p.y, z: 1.05, dead: false });
  const first = A.contestOf(p, d, 'shot'), second = A.contestOf(p, help, 'shot');
  const button = q => {
    const o = A.zeroInp();
    if (q === p) o.a1 = !p.action || p.action.t + 1.5 * dt < p.action.ideal + (late ? dt : 0);
    else o.a3 = q === third || (q === d && d.stance) || (q === help && guard === 'double');
    return o;
  };
  // 五人场由手柄 X 启动投篮。只替换另外九人的移动和举手输入，保留球队对位与双人干扰处理。
  const step = A.step, read = input.read5;
  if (mode === 5) {
    input.read5 = () => ({ lx: 0, ly: 0, rx: 0, ry: 0, X: button(p).a1 });
    A.step = (inputs, ...args) => {
      for (const q of G.players) if (q !== p) inputs[q.id] = button(q);
      return step(inputs, ...args);
    };
  }
  try {
    for (let i = 0; i < 60 && !G.lastShot; i++) {
      if (mode === 1) game.tick(dt, button);
      if (mode === 3) T3.tick(dt, Object.fromEntries(G.players.map(q => [q.id, button(q)])));
      if (mode === 5) T5.tick(dt);
    }
  } finally { A.step = step; input.read5 = read; }
  const l = G.lastShot, a = p.action, label = mode + 'v' + mode + ' ' + key + ' ' + guard;
  assert(l && l.who === p.id && !l.blocked && !l.skill && a.v === 'set', label);
  assert.equal(l.zone, range === 7.1 ? 'three' : 'mid', label);
  assert.equal(l.cl, game.contestFeedback(l.effectiveContest).label, label);
  assert.equal(l.green, Math.abs(l.e) <= l.gw, label);
  // 防守全程静止，经过平滑的投篮条应收敛到结算绿区，误差小于一帧的八分之一。
  assert(Math.abs(a.meter.gw * a.meter.span - l.gw * .2) < dt / 8, label + ' 投篮条');
  assert(l.prob > 0 && l.prob <= 1, label);
  return { ...l, first, second, defender: d.id };
}

for (const mode of [1, 3, 5]) {
  const name = mode + 'v' + mode;
  const open = shoot(mode, 'open'), front = shoot(mode, 'front'), back = shoot(mode, 'back');
  assert(open.cl === '空位' && open.green && front.cl === '严重干扰', name + ' 空位与正面举手');
  assert(front.contest > back.contest && front.gw < back.gw && front.prob < back.prob, name + ' 身后不能等同正面');
  assert(front.gw < open.gw && front.prob < open.prob, name + ' 正面干扰收窄绿区并降低命中');
  if (mode !== 1) {
    const both = shoot(mode, 'both');
    assert.equal(both.cl, front.cl, name + ' 身后更近的人不能遮掉正面防守');
    assert.equal(both.contestBy, both.defender, name + ' 干扰应记在正面防守人身上');
    assert(both.gw <= front.gw && both.prob <= front.prob, name + ' 增加防守人不能改善投篮条件');

    // 让两人的干扰都未封顶。三人场只取最强一人，五人场第二人只按设置的权重计一次。
    const single = shoot(mode, 'side', { range: 5.2 }), pair = shoot(mode, 'double', { range: 5.2 });
    const w = mode === 5 ? T5.TV.t5_dbl_w2 : 0;
    assert(pair.first > pair.second && pair.second > T5.TV.t5_dbl_min && pair.contest < 1, name + ' 双防样本有效');
    const expected = single.contest * (pair.first + w * pair.second) / pair.first;
    assert(Math.abs(pair.contest - expected) < 1e-7, name + ' 两人干扰只合成一次');

    if (mode === 5) {
      // 一名正面补防人先站在合成半径以外，再跨过半径。守得更近不应使原有防守变弱。
      const support = (guard, offset) => shoot(5, guard, { range: 5.2, extra: T5.TV.t5_dbl_r + offset });
      const shift = support('side', .20), outside = support('double', .01), inside = support('double', -.01);
      for (const [prev, next] of [[single, shift], [pair, outside], [outside, inside]]) {
        assert(next.contest + 1e-8 >= prev.contest, '5v5 增加正面补防不能减弱侧面干扰');
        assert(next.prob <= prev.prob + 1e-8, '5v5 同帧出手，不因补防更近而更准');
      }
    }
  }
  // 选择各赛制能踩中窄绿区的距离，下一帧刚好离开绿区。比较概率，不以单次随机命中判优劣。
  const mid = { key: 'pgeorge', range: 5.2, gap: mode === 5 ? 1.5 : 1.2 };
  const hit = shoot(mode, 'front', mid), late = shoot(mode, 'front', { ...mid, late: true });
  assert(hit.cl === '严重干扰' && hit.green && late.tl === '稍晚', name + ' 对照时机');
  assert.equal(hit.contest, late.contest, name + ' 防守条件相同');
  assert(hit.prob >= late.prob, name + ' 完美时机命中率不应低于稍晚');
}
console.log('PASS: 1v1, 3v3, 5v5 jumper pressure, help defense, meter and timing');
