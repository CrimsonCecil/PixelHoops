const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const math = Object.create(Math);
  let seed = 7;
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const ctx = vm.createContext({ console, Math: math, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  ctx.window = ctx;
  ctx.PH = { input: { endTick() {}, read: () => ({}), read5: () => ({}) } };
  for (const name of ['tune', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3', 'team5']) {
    let source = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
    if (name === 'game') source = source.replace('PH.game = {', 'PH.jtQA = { startShot, releaseShot, skTick, tkStart, tkTick }; PH.game = {');
    vm.runInContext(source, ctx, { filename: name + '.js' });
  }
  return ctx.PH;
}
const PH = load(), gm = PH.game, qa = PH.jtQA, A = gm.t5, G = gm.G, K = gm.K;
const S = gm.ARCH.tatum.skill;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);

function duel(ctrl) {
  gm.newGame({ mode: ctrl === 'cpu' ? 'cpu' : '2p', arch0: 'tatum', arch1: 'jbrown', target: 9999 });
  Object.assign(G, { time: 10, phase: 'live', needClear: false });
  const [p, d] = G.players;
  if (ctrl) p.ctrl = ctrl;
  qa.skTick(p, 0);
  return { p, d };
}
function hit(p, field) { G.stats[p.id][field] = (G.stats[p.id][field] || 0) + 1; if (field === 'tp' || field === 'inm') G.stats[p.id].fg++; qa.skTick(p, 0.01); }

// 1. 新专属：不再是后撤三分投篮技，也不再写无视干扰 / 必进
assert.equal(S.name, '全能绿衫');
assert.equal(S.type, 'all');
assert.ok(!S.trig && !S.zone && !S.v);
assert.ok(!/必进|无视干扰|不可被盖/.test(S.eff));

// 2. 后撤步三分照常算干扰，不再触发专属
{
  const { p, d } = duel();
  Object.assign(p, { x: 0, y: A.HOOP.y - 7.6, hasBall: true, face: Math.PI / 2, lastMove: 'stepback', lastMoveT: G.time - 0.1 });
  Object.assign(d, { x: 0, y: p.y + 0.9, face: -Math.PI / 2 });
  Object.assign(G.ball, { state: 'held', holder: 0, x: p.x, y: p.y, z: 1, dead: false });
  qa.startShot(p, { ...A.zeroInp() }, 'a1');
  const a = p.action; qa.releaseShot(p, 0, 'shot');
  assert.equal(a.v, 'stepback');
  assert.ok(!a.skill);
  assert.ok(G.lastShot.contest > 0.3);
  assert.ok(G.lastShot.prob < 0.9);
  assert.equal(G.stats[p.id].sk, 0);
}

// 3. 同一种方式连续成功不触发；换一种方式才进入全能
for (const ctrl of [null, 'cpu']) {
  const { p } = duel(ctrl), base = p.arch;
  hit(p, 'tp'); hit(p, 'tp');
  assert.ok(!(p.sk.jtOn > 0));
  assert.equal(p.sk.hint, 'half');
  hit(p, 'stl');
  near(p.sk.jtOn, K.jtTime - 0.01);
  near(p.sk.cd, K.jtCd);
  assert.equal(G.cutin.skill, '全能绿衫');
  assert.equal(G.stats[p.id].sk, 1);
  near(p.r.three, base.three + K.jtAll / 99);
  near(p.r.blk, base.blk + (K.jtAll + K.jtWeak) / 99);
  near(p.r.stl, base.stl + (K.jtAll + K.jtWeak) / 99);
  near(p.r.ft, base.ft);
  // 冷却中再换方式成功也不会再触发
  for (let i = 0; i < 20; i++) qa.skTick(p, 0.5);
  assert.equal(p.sk.jtOn, 0);
  near(p.r.three, base.three); near(p.r.blk, base.blk);
  hit(p, 'reb'); hit(p, 'blk');
  assert.equal(G.stats[p.id].sk, 1);
}

// 4. 中投（非三分、非上篮扣篮）也算一种方式；与主宰重叠后两边都能正确还原
{
  const { p } = duel(), base = p.arch;
  G.stats[p.id].fg++; qa.skTick(p, 0.01);
  assert.equal(p.sk.jtLast, 'mid');
  hit(p, 'inm');
  assert.ok(p.sk.jtOn > 0);
  qa.tkStart(p);
  assert.ok(p.r.three > base.three + K.jtAll / 99);
  for (let i = 0; i < 25; i++) qa.skTick(p, 0.5);
  assert.equal(p.sk.jtOn, 0);
  assert.ok(p.tkOn > 0);
  near(p.rBase.three, base.three);
  for (let i = 0; i < 60; i++) qa.tkTick(p, 0.5);
  near(p.r.three, base.three); near(p.r.blk, base.blk);
}

// 5. 加成全由调参台控制；补短板按球员自己的基础能力挑
{
  const keep = { jtAll: K.jtAll, jtWeak: K.jtWeak };
  K.jtAll = 0; K.jtWeak = 0;
  const { p } = duel(), base = p.arch;
  hit(p, 'tp'); hit(p, 'ast');
  assert.ok(p.sk.jtOn > 0);
  near(p.r.three, base.three); near(p.r.blk, base.blk);
  Object.assign(K, keep);
}

// 6. 先主宰后全能、主宰先结束；训练里先调低的能力；全能结束都按原值还原（Devin Review）
{
  const { p: q } = duel(); qa.tkStart(q); const tkOnly = Object.assign({}, q.r);
  const { p } = duel(), base = Object.assign({}, p.r);
  qa.tkStart(p); hit(p, 'tp'); hit(p, 'stl');
  assert.ok(p.sk.jtOn > 0 && p.tkOn > 0);
  near(p.rBase.blk, Math.min(0.99, base.blk + (K.jtAll + K.jtWeak) / 99));
  for (let i = 0; i < 60; i++) qa.tkTick(p, 0.5);
  assert.ok(!(p.tkOn > 0) && !p.rBase && p.sk.jtOn > 0);
  for (let i = 0; i < 25; i++) qa.skTick(p, 0.5);
  for (const k of ['three', 'mid', 'blk', 'stl', 'def']) near(p.r[k], base[k]);
  const { p: p2 } = duel(), b2 = Object.assign({}, p2.r);
  hit(p2, 'tp'); hit(p2, 'stl'); qa.tkStart(p2);
  for (let i = 0; i < 25; i++) qa.skTick(p2, 0.5);
  for (const k of ['three', 'mid', 'blk', 'stl']) { near(p2.r[k], tkOnly[k]); near(p2.rBase[k], b2[k]); }
  const { p: p3 } = duel(); p3.r.stl = 0.3;
  hit(p3, 'tp'); hit(p3, 'blk'); assert.ok(p3.r.stl > 0.3);
  for (let i = 0; i < 25; i++) qa.skTick(p3, 0.5);
  near(p3.r.stl, 0.3);
}

// 7. 5V5 助攻记在名单统计（rk.st）上，也算一种方式
{
  const { p } = duel(); p.rk = { st: { ast: 0 } };
  hit(p, 'tp'); p.rk.st.ast++; qa.skTick(p, 0.01);
  assert.ok(p.sk.jtOn > 0);
}

console.log('tatum-skill: ok');
