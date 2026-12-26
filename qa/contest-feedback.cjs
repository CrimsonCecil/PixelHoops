'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, addEventListener() {} });
ctx.window = ctx;
for (const n of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team3']) {
  let code = fs.readFileSync(path.join(__dirname, '..', 'js', n + '.js'), 'utf8');
  if (n === 'game') code = code.replace('PH.game = {', 'PH.qa = { collide, tryBlock }; PH.game = {');
  vm.runInContext(code, ctx, { filename: n + '.js' });
}
const { game: g, render: { HOOP }, qa, T3 } = ctx.PH, { G, K } = g;
function fixture(team = false) {
  g.seed(2);
  if (team) {
    const slots = ['quickley', 'pierce', 'okongwu', 'trejones', 'dosunmu', 'capela'].map((arch, i) => ({ arch, role: i === 2 ? 'human' : 'cpu' }));
    T3.start({ slots, local: 2, replay: false });
    g.t5.checkStep(9);
  } else g.newGame({ mode: 'cpu', arch0: 'lebron', arch1: 'gobert', target: 99 });
  const sh = G.players[team ? 5 : 0], df = G.players[team ? 2 : 1];
  Object.assign(G, { phase: 'live', time: 12, off: team ? 1 : 0, bumpT: -5, fouls: false, needClear: false });
  Object.assign(G.ball, { state: 'held', holder: sh.id, dead: false });
  for (const p of G.players) Object.assign(p, { hasBall: p === sh, x: 0, y: HOOP.y - 5, z: 0, vx: 0, vy: 0, vz: 0, action: null, stun: 0, stance: false });
  sh.opp = df; df.opp = sh; df.y += 1.5;
  sh.r = { ...sh.r, mid: .35 }; df.r = { ...df.r, def: .95 };
  return { sh, df };
}
function release(sh, v = 'set', V = g._qa.SV[v], kind = 'shot') {
  sh.action = { type: kind === 'lay' ? 'layup' : 'shot', v, V, pts: 2, released: false, t: .3, ideal: .3, relT: .3, relAt: .3, btn: 'a1' };
  g._dbg.releaseShot(sh, .32, kind);
  const L = G.lastShot, feedback = g.contestFeedback(L.effectiveContest), f = G.floats.find(f => f.shot && f.pid === sh.id);
  assert.equal(L.cl, feedback.label);
  assert.equal(f.sub, L.cl);
  assert.equal(f.subColor, feedback.color);
  return L;
}

for (const [from, to, expected] of [[0, 3, '空位'], [4, 35, '轻微干扰'], [36, 68, '中等干扰'], [69, 100, '严重干扰']]) {
  for (let i = from; i <= to; i++) {
    const { pct, label } = g.contestFeedback(i / 100);
    assert.equal(pct, i);
    assert.equal(label, expected);
  }
}
for (const [value, expected] of [[.034, '空位'], [.036, '轻微干扰'], [.354, '轻微干扰'],
  [.356, '中等干扰'], [.684, '中等干扰'], [.686, '严重干扰']]) {
  assert.equal(g.contestFeedback(value).label, expected);
}
function standing(mid, def, gap) {
  const { sh, df } = fixture();
  sh.r.mid = mid; df.r.def = def; df.y = sh.y + gap;
  assert(!df.action && !df.stance && !df.z);
  return release(sh);
}
const weak = standing(.35, .95, 1.72), strong = standing(.99, .95, 1.72);
assert.equal(weak.contest, strong.contest);
assert.equal(weak.cl, '中等干扰');
assert.equal(strong.cl, '中等干扰');
assert(weak.effectiveContest > strong.effectiveContest);
assert.equal(standing(.35, .95, 1.45).cl, '严重干扰');
assert.equal(standing(.99, .95, 1.45).cl, '中等干扰');
assert(standing(.35, .2, 1.72).effectiveContest < weak.effectiveContest);
assert.equal(standing(.35, .95, 4).cl, '空位');

// 强制三档普通接触，真实经过 collide、击退和恢复，避免随机抽到别的档位。
function collide(tier, airborne) {
  const { sh, df } = fixture(true);
  sh.vy = 7; df.y = sh.y + .5;
  if (airborne) {
    df.z = 1; df.action = { type: 'block', t: .25, zmax: 1, rel: 1 };
  }
  const cfg = { bdLog: 0, bdFat: 0, bdRnd: 0, bdSpd: 1, bdT1: tier < 1 ? 99 : 0, bdT2: tier < 2 ? 99 : 0, bdT3: 99 };
  const old = Object.fromEntries(Object.keys(cfg).map(k => [k, K[k]]));
  Object.assign(K, cfg);
  qa.collide(sh, df, {}, {});
  Object.assign(K, old);
  assert.equal(df.stun, K['bdK' + tier + 'T']);
  assert(df.stun > 0 && df.y > sh.y + .5);
  assert.notEqual(sh.stunK, 'bodyBump');
  return { sh, df };
}
for (const tier of [0, 1, 2]) {
  for (const airborne of [false, true]) {
    const { sh, df } = collide(tier, airborne);
    if (tier === 2 && !airborne) {
      assert.equal(df.stunK, 'off', '地面重撞仍能造成失位');
      continue;
    }
    assert.equal(df.stunK, 'bodyBump');
    const pressure = () => g.contestInfo(sh, df, 'in').c;
    const stunned = pressure(), recovery = df.stun;
    df.stun = 0;
    assert(stunned > 0 && pressure() === stunned);
    df.stun = recovery;
    const { x, y } = df;
    df.x += 3;
    assert.equal(pressure(), 0, '撞远后根据实际位置减弱');
    Object.assign(df, { x, y });
    const [hx, hy, hz] = ctx.PH.rig(df).handR, ball = { x: hx, y: hy, z: hz };
    const attempt = { type: 'layup', ideal: .3, t: .3 };
    const check = (p) => qa.tryBlock(sh, df, 'lay', 1, 1, p, attempt, 0);
    check({ ...ball, x: hx + 3 });
    assert(!attempt.blockRolls);
    check(ball);
    if (!airborne) {
      assert(!attempt.blockRolls, '站防不能凭空盖帽');
      continue;
    }
    assert(attempt.blockRolls?.[df.id], '封盖途中撞退但手仍触球，应进入一次盖帽判定');
    assert.equal(check(ball), false, '每人每球只判一次');
    for (const type of ['off', 'spin', 'daze', 'fall']) {
      df.stunK = type;
      assert(pressure() < stunned);
      delete attempt.blockRolls;
      check(ball);
      assert(!attempt.blockRolls);
    }
  }
}

function layup(clutch) {
  const { sh, df } = fixture(true);
  sh.y = HOOP.y - 1.8;
  Object.assign(df, { y: sh.y + .84, z: 1, action: { type: 'block', t: .25, rel: 1, zmax: 1 }, stun: .28, stunK: 'bodyBump' });
  const V = g._qa.LVR.power, c = V.c * (clutch ? g._qa.LVR.clutch.c : 1);
  const L = release(sh, 'power', { ...V, c }, 'lay');
  assert.equal(L.src, '正面封盖');
  assert.notEqual(L.cl, '空位');
  return L;
}
g.CFG.blockMul = 0; // 单独检查未盖掉时的上篮结算。
const power = layup(false), clutch = layup(true);
assert(clutch.effectiveContest < power.effectiveContest);
assert(clutch.effectiveContest > clutch.contest, '防守对抗优势要计入显示');
console.log('contest-feedback OK', [weak, strong, power, clutch].map(L => g.contestFeedback(L.effectiveContest).pct));

// 精简模式：对手完美出手的同一帧进入主宰，随后的一般动作不能清除时机和干扰。
const engine = require('./replay-record.cjs').load(), gm = engine.game, state = gm.G;
for (const mode of ['king', 'cpu', '2p', 't3', 't5']) for (const lay of [false, true]) {
  if (mode === 't3') {
    const slots = ['curry', 'edwards', 'jokic', 'sga', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i ? 'cpu' : 'human' }));
    engine.T3.start({ slots, local: 0, replay: false });
  } else if (mode === 't5') engine.T5.start({ home: 'BOS', away: 'DEN', human: 0 });
  else gm.newGame({ mode: mode === '2p' ? '2p' : 'cpu', king: mode === 'king', arch0: 'ad', arch1: 'kyrie' });
  const sh = state.players[mode === 't3' ? 3 : mode === 't5' ? 5 : 1];
  Object.assign(state, { phase: 'live', time: 4, off: 1, needClear: false, fouls: false, chk: null });
  Object.assign(state.ball, { state: 'held', dead: false, holder: sh.id });
  for (const p of state.players) Object.assign(p, { x: -4, y: 4, hasBall: p === sh, action: null, stun: 0, z: 0 });
  Object.assign(sh, { x: 0, y: HOOP.y - (lay ? 1.6 : 5), z: .45, opp: state.players[0], tk: 99, tkOn: 0, face: Math.PI / 2 });
  sh.action = { type: lay ? 'layup' : 'shot', v: lay ? 'normal' : 'set', V: lay ? gm._qa.LVR.normal : gm._qa.SV.set,
    pts: 2, released: false, t: .3, ideal: .3, relT: .3, relAt: .3, btn: 'a1', jumped: true, zmax: .46 };
  gm._dbg.releaseShot(sh, 0, lay ? 'lay' : 'shot');
  assert(sh.tkOn > 0 && state.lastShot.green && state.lastShot.who === sh.id);
  const feedback = () => Array.from(state.floats.filter(f => f.shot), f => [f.pid, f.text, f.sub]);
  const expected = [[sh.id, '完美', state.lastShot.cl]];
  assert.deepEqual(feedback(), expected, mode + ' takeover');
  for (let i = 0; i < 6; i++) gm.t5.float('提示', { x: 0, y: 4, h: 2, z: 0 }, '#fff', 1);
  assert.deepEqual(feedback(), expected, mode + ' crowded queue');
  assert(state.floats.length <= 5);
}
console.log('PASS: opponent shot and layup survive takeover and crowded floats in king, cpu, 2p, t3 and t5');
