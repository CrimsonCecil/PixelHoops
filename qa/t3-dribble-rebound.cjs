// 12-03 乔治的 3V3：同一停球局面对比不同球商；按录像的篮下站位验证摘板第一步。
// --root 可对比旧版；--profile 传云端配置的 data；--report 只输出前后对比指标。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const arg = k => process.argv.includes('--' + k) && process.argv[process.argv.indexOf('--' + k) + 1];
const root = arg('root') || path.join(__dirname, '..'), dt = 1 / 60;
let seed0 = 1;
const math = Object.create(Math); math.random = () => ((seed0 = (Math.imul(seed0, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const ctx = vm.createContext({ Math: math, performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
for (const n of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
const { game: gm, T3, TUNE } = ctx.PH, { G, t5: A } = gm;
if (arg('profile')) TUNE.load(JSON.parse(fs.readFileSync(arg('profile'), 'utf8')));
const slots = ['shead', 'pgeorge', 'mobley', 'merrill', 'graves', 'landale'].map(arch => ({ arch, role: 'human' }));
function scene(seed, travel = true) {
  seed0 = seed; T3.stop(); gm.seed(seed * 7919 + 13);
  T3.start({ slots, local: 1, travel, clock: 24, replay: false });
  A.checkStep(2); G.phase = 'live'; G.time = 3;
  const spots = [[-5, 5], [0, 8.7], [4, 5], [-6, 10.5], [3, 11], [5.7, 12]];
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1], vx: 0, vy: 0, hasBall: false }));
  return G.players[1];
}
const step = (p, input = {}, others) => T3.tick(dt, { ...others, [p.id]: { ...A.zeroInp(), ...input } });
function stopDribble(p) {
  A.pickup(p);
  for (let i = 0; i < 10; i++) step(p, { mx: 1 });
  step(p, { a1: true }); step(p);
  assert.equal(p.action?.type, 'fake');
  for (let i = 0; p.action && i < 60; i++) step(p);
}
function jabAfterStop(p) {
  for (let i = 0; p.uuFake && i < 180; i++) step(p);
  assert(!p.uuFake);
  step(p, { a3: true }); assert.equal(p.action?.kind, 'jab');
  for (let i = 0; (p.action || p.cd > 0) && i < 120; i++) step(p);
  assert(!p.action && p.cd <= 0);
}
// 一个局面需要出线，另一个是试探步后的突破连招已经排好。只数实际的出球和裁判判罚。
function iqTrials(iq, call) {
  const count = { pass: 0, violation: 0 };
  for (let seed = 1; seed <= 128; seed++) {
    const p = scene(seed); stopDribble(p); assert(p.dribDead);
    if (call === '二次运球') {
      jabAfterStop(p); Object.assign(G.players[4], { x: p.x, y: p.y + 1.5 });
      Object.assign(p.ai, { comboAt: G.time, cdx: 1, cdy: 0 });
    } else G.needClear = true;
    p.ctrl = 'cpu'; p.tendency.iq = iq;
    T3.T.nextPass = G.time + 0.45;   // 上一传的普通战术冷却尚未结束；停球后必须改读局面
    for (let i = 0; i < 120 && p.hasBall && G.phase === 'live'; i++) step(p);
    if (T3.T.pass?.from === p) count.pass++;
    else if (G.stats[p.id].tov && G.banner?.text === call) count.violation++;
  }
  return count;
}
function sideline(urgent) {
  const p = scene(7); stopDribble(p);
  p.ctrl = 'cpu'; p.tendency.iq = 1; p.x = -7.16; p.y = 7.63;
  T3.T.nextPass = G.time + 0.45;
  Object.assign(G.players[4], { x: -6.05, y: 7.64 }); if (urgent) G.shotClock = 1.3;
  for (let i = 0; i < 90 && G.phase === 'live' && p.hasBall; i++) step(p);
  return T3.T.pass?.from === p ? '传' : G.stats[p.id].fga ? '投' : G.banner?.text;
}
function manualRestart(travel) {
  const p = scene(7, travel); stopDribble(p); jabAfterStop(p);
  step(p, { a3: true, dx: 1 });
  if (travel) {
    assert.equal(G.banner.text, '二次运球'); assert.equal(G.stats[p.id].tov, 1); assert.equal(G.off, 1);
  } else {
    assert.equal(p.action?.kind, 'jabgo'); assert(p.hasBall && !G.stats[p.id].tov);
  }
}
function board(defensive, held, crowd) {
  const p = scene(9), b = G.ball, d = G.players[4];
  G.off = defensive ? 1 : 0; p.x = 0.08; p.y = 11.73; p.stam = 33.82;
  Object.assign(b, { x: p.x, y: p.y, z: 2.45, vx: 0, vy: 0, vz: -1, state: 'loose', holder: -1, dead: false, wasShot: true, noPick: 0 });
  gm._dbg.startBlock(p, A.zeroInp());
  Object.assign(p, { z: 0.725, vz: -4.5, vx: -1.02, vy: 1.04, stam: 33.82 }); p.action.t = 0.55;
  const box = { k3: { LT: held }, a3: held, a1: true };
  step(p, box);
  assert.equal(G.stats[p.id][defensive ? 'dreb' : 'oreb'], 1); assert(p.hasBall && p.z > 0);
  const escape = { mx: 1, sprint: true, post: held, k3: { LT: held } };
  for (let i = 0; i < 60 && (p.action || p.z > 0); i++) step(p, { post: held, k3: { LT: held } });
  if (crowd) { d.x = p.x + 0.6 * gm.K.bdR; d.y = p.y - 0.8 * gm.K.bdR; }
  const x = p.x, y = p.y;
  let minGap = Infinity;
  for (let i = 0; i < 18; i++) { step(p, escape); minGap = Math.min(minGap, Math.hypot(d.x - p.x, d.y - p.y)); }
  const out = { meters: +(p.x - x).toFixed(2), forward: +(p.y - y).toFixed(2), post: p.post, minGap, clear: G.needClear };
  assert(p.hasBall && !p.action && !G.stats[p.id].tov && !G.stats[p.id].fga);
  step(p, { k3: { LT: false } }); step(p, { k3: { LT: true }, post: true });
  assert(p.post, '摘板后新按的背打正常生效');
  return out;
}
const double = [0.25, 0.9].map(iq => iqTrials(iq, '二次运球')), walk = [0.25, 0.9].map(iq => iqTrials(iq, '走步'));
const edge = sideline(false), clock = sideline(true);
const crowded = board(true, false, true), boxOut = board(true, true, true), open = board(false, true, false);
manualRestart(true); manualRestart(false);
console.log({ double, walk, edge, clock, crowded, boxOut, open });
if (!process.argv.includes('--report')) {
  for (const [low, high] of [double, walk]) {
    assert.equal(low.pass + low.violation, 128); assert.equal(high.pass + high.violation, 128);
    assert(low.violation > high.violation && low.violation < 24 && high.violation < 5, '低球商偶尔重启错误动作，高球商更少失误');
  }
  assert.equal(edge, '传', '贴边停球不靠拖动中枢脚回场'); assert.equal(clock, '投', '读秒停球仍能正常起手并放球');
  for (const r of [crowded, boxOut, open]) {
    assert(r.meters > 0.5 && !r.post, '落地后能向空的一侧迈出第一步');
    assert(r.minGap >= gm.K.bdR - 0.03, '持球人和防守人没有穿透');
  }
  assert(boxOut.clear && !open.clear, '后场板仍需出线，前场板可以直接进攻');
}
