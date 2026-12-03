// 3V3 突破分球：上篮 / 扣篮起跳后能把球分出去（玩家按传球键、电脑按传球能力），发球权和持球时间向控球好的人倾斜
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(seed) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext(`let seed = ${seed}; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)`, ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  return ctx;
}
// 0 号从左肘区起步上篮，3 / 4 号两名防守人堵在筐前，1 号队友在右侧底角被放空，2 号队友被 5 号贴住
function stage(seed, human, lvl) {
  const ctx = load(seed), PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3, A = GM.t5;
  GM.seed(seed);
  T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch, i) => ({ arch, role: human && i === 0 ? 'human' : 'cpu' })), target: 21, clock: 24, replay: false, local: human ? 0 : -1 });
  for (let i = 0; i < 200 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  const P = G.players, h = P[0], hy = A.HOOP.y;
  [[-1.5, hy - 3.2], [6.6, hy - 1], [-6.9, hy - 0.5], [-0.6, hy - 1.2], [0.6, hy - 1], [-6.2, hy - 1]].forEach((xy, i) => Object.assign(P[i], { x: xy[0], y: xy[1], vx: 0, vy: 0, z: 0, action: null, stun: 0 }));
  assert.equal(T3.holder(), h, '0 号持球');
  G.ball.x = h.x; G.ball.y = h.y; h.vx = 1.5; h.vy = 4;
  if (lvl != null) Object.assign(h.tendency, { pass: lvl, accuracy: lvl, vision: lvl });
  T3.T.nextPick = G.time + 99;
  assert(GM._dbg.startFinish(h, { ...A.zeroInp(), mx: 0.3, my: 1 }, 'lay', 'a1'), '上篮起步');
  return { G, T3, A, P, h };
}
{
  const { G, T3, A, P, h } = stage(5, true);
  let sent = null;
  for (let i = 0; i < 120 && !sent; i++) {
    const a = h.action, air = !!a && !a.inSteps && h.z > 0.2;
    if (!air) assert(a && a.type === 'layup', '上篮进行中');
    T3.tick(1 / 60, air ? { 0: { ...A.zeroInp(), pass: true } } : {});
    sent = T3.T.pass;
  }
  assert(sent && sent.air && sent.from === h, '玩家上篮起跳后按传球键能空中分球');
  assert(!h.action && !h.hasBall, '分球后上篮取消');
  assert.equal(sent.windup, 0, '空中分球没有收球前摇');
  for (let i = 0; i < 120 && G.ball.state !== 'held'; i++) T3.tick(1 / 60, {});
  assert.equal(T3.holder(), sent.to, '队友接到空中分球');
  for (let i = 0; i < 60; i++) T3.tick(1 / 60, {});
  assert(h.z < 0.01 && G.phase === 'live', '传球人落地，比赛继续');
  console.log(`PASS: 玩家上篮空中分球传给 ${sent.to.id} 号并接到。`);
}
function rate(lvl, seeds) {
  const t = { n: 0, air: 0, open: 0, caught: 0 };
  for (let s = 1; s <= seeds; s++) {
    const { G, T3, P, h } = stage(s * 7919 + 13, false, lvl);
    let sent = null;
    for (let i = 0; i < 120 && !sent && h.hasBall && h.action; i++) { T3.tick(1 / 60, {}); sent = T3.T.pass; }
    t.n++;
    if (!sent || !sent.air) continue;
    t.air++; if (sent.to === P[1]) t.open++;
    for (let i = 0; i < 120 && G.ball.state === 'pass'; i++) T3.tick(1 / 60, {});
    if (T3.holder() === sent.to) t.caught++;
  }
  return { air: 100 * t.air / t.n, open: t.air ? 100 * t.open / t.air : 0, caught: t.air ? 100 * t.caught / t.air : 0 };
}
{
  const low = rate(0.45, 150), mid = rate(0.65, 150), high = rate(0.88, 150);
  assert(low.air <= 20, '低传球很少空中分球：' + low.air.toFixed(1));
  assert(high.air >= 65, '高传球被包夹又有空位队友时经常空中分球：' + high.air.toFixed(1));
  assert(mid.air >= 50, '中等传球被包夹时过半会分球：' + mid.air.toFixed(1));
  assert(high.air > mid.air && mid.air > low.air, '传球能力越高空中分球越多');
  assert(high.open >= 80, '高传球分给被放空的队友：' + high.open.toFixed(1));
  // 低传球一共只分出十来次球，接到率一两个球就差一大截，到位率和中等传球比
  assert(high.caught >= 85 && high.caught >= mid.caught, '高传球的空中分球更容易到位：' + high.caught.toFixed(1));
  console.log(`PASS: 电脑被包夹上篮空中分球率 低/中/高传球 = ${low.air.toFixed(0)}%/${mid.air.toFixed(0)}%/${high.air.toFixed(0)}%，接到 ${low.caught.toFixed(0)}%/${mid.caught.toFixed(0)}%/${high.caught.toFixed(0)}%。`);
}
{
  // 多组种子打完整场：控球最好的人拿到最多弧顶发球权和持球时间
  let chk = 0, chkTop = 0, hold = 0, holdTop = 0;
  for (let s = 1; s <= 16; s++) {
    const ctx = load(s * 31 + 7), PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3;
    GM.seed(s);
    T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch) => ({ arch, role: 'cpu' })), target: 21, clock: 24, replay: false, local: -1 });
    const top = [0, 1].map((tm) => G.players.filter((p) => p.tm === tm).reduce((a, p) => p.r.hnd > a.r.hnd ? p : a));
    let prev = G.phase, first = true;
    for (let i = 0; i < 60 * 600 && G.phase !== 'over'; i++) {
      T3.tick(1 / 60, {});
      const h = T3.holder();
      if (G.phase === 'live' && prev === 'check' && h) { if (!first) { chk++; if (top.includes(h)) chkTop++; } first = false; }
      if (G.phase === 'live' && h) { hold++; if (top.includes(h)) holdTop++; }
      prev = G.phase;
    }
  }
  assert(chkTop / chk >= 0.6, '弧顶发球大多交给控球最好的人：' + (chkTop / chk).toFixed(2));
  // 突破分球多了，球会更多落到接球人手里；仍要求明显高于三人平均（1/3）
  assert(holdTop / hold >= 0.345, '控球最好的人持球时间占比高于平均：' + (holdTop / hold).toFixed(2));
  console.log(`PASS: 控球最好的人拿到 ${(100 * chkTop / chk).toFixed(0)}% 的弧顶发球、${(100 * holdTop / hold).toFixed(0)}% 的持球时间。`);
}
