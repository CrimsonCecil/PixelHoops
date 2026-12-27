// 3V3 无球进攻第 1 期：无球队友按点位拉开、电脑空了会举手要球且持球人会传、分球后就近的防守人扑接球人；相关调参设 0 回到旧行为
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function stage(seed, set, human) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext(`let seed = ${seed}; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)`, ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3, A = GM.t5;
  const over = {}; for (const k in set || {}) over['l1_' + k] = set[k];
  PH.TUNE.load(over);
  GM.seed(seed);
  T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch, i) => ({ arch, role: i === human ? 'human' : 'cpu' })), target: 21, clock: 24, replay: false, local: human == null ? -1 : human });
  for (let i = 0; i < 200 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  const P = G.players;
  const put = (i, x, y) => Object.assign(P[i], { x, y, vx: 0, vy: 0, z: 0, action: null, stun: 0 });
  const marker = (o) => [...T3.T.marks].find(([, m]) => m === o)[0];
  T3.T.nextPick = G.time + 99;
  return { G, GM, T3, A, P, put, marker, run: (sec, inputs) => { for (let i = 0; i < Math.round(sec * 60); i++) T3.tick(1 / 60, inputs || {}); } };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const OFF = { t3oSpot: 0, t3oCall: 0, t3oCallV: 0, t3oPassEV: 0, t3dClose: 0 };

{
  // 两个无球队友挤在同一侧侧翼：新逻辑会拉开；设 0 后两人不选点位（没有 o3 记录）
  const far = (set) => {
    const { G, T3, P, put, marker, run } = stage(11, set, 0);   // 持球人由玩家控制、站着不动
    const h = T3.holder(), mates = P.filter((p) => p.tm === h.tm && p !== h);
    put(h.id, 0, 5); put(mates[0].id, 5.2, 7.4); put(mates[1].id, 5.9, 8.2);
    for (const p of [h, ...mates]) { const d = marker(p); put(d.id, p.x * 0.88, p.y + 1); }
    G.ball.x = h.x; G.ball.y = h.y;
    mates[0].m3 = { m: 'spot', on: false, P: {}, at: G.time, corner: false };   // 本回合抽到的无球模式
    mates[1].m3 = { m: 'move', on: false, P: {}, at: G.time, leg: 0, legAt: 0 };
    let min = 9;
    for (let i = 0; i < 150; i++) { run(1 / 60); if (i > 90) min = Math.min(min, dist(mates[0], mates[1])); }
    assert.equal(T3.holder(), h, '持球人一直拿着球');
    return { min, spots: mates.map((p) => p.o3 && p.o3.spot) };
  };
  const on = far(), off = far(OFF);
  assert(on.spots[0] && on.spots[1] && on.spots[0] !== on.spots[1], '两个无球队友各选一个不同的点位');
  assert(dist(on.spots[0], on.spots[1]) >= 3.4, '选的两个点至少隔开一个身位以上：' + dist(on.spots[0], on.spots[1]).toFixed(1));
  assert(on.min > 2.5, '跑开后两人不再挤在一起：' + on.min.toFixed(1));
  assert(!off.spots[0] && !off.spots[1], 't3oSpot = 0 时不按点位选位');
  console.log(`PASS: 无球队友按点位拉开（两人相距 ${on.min.toFixed(1)} 米以上）；t3oSpot = 0 回到固定站位。`);
}
{
  // 射手在底角被彻底放空：电脑举手要球，持球人把球传给他；设 0 后不举手
  const open = (set, recover = false) => {
    const { G, T3, P, put, marker, run } = stage(7, set);
    const h = T3.holder(), mates = P.filter((p) => p.tm === h.tm && p !== h);
    const sh = mates.reduce((a, b) => (b.r.three > a.r.three ? b : a)), other = mates.find((p) => p !== sh);
    sh.r.three = 0.9; h.tendency.pass = h.tendency.vision = 0.85;
    put(h.id, 0, 5.2); put(sh.id, 7, 12); put(other.id, -5.9, 7.2);
    put(marker(h).id, 0, 7); put(marker(other).id, -5.2, 8.2);
    const d = marker(sh); d.ctrl = 'p1'; put(d.id, 0.5, 11.5);   // 盯射手的人留在篮下不动
    G.ball.x = h.x; G.ball.y = h.y;
    T3.T.nextPass = G.time + 0.6; T3.T.acquired = G.time;   // 先给他举手的时间
    let called = false, to = null;
    for (let i = 0; i < 180 && !to && T3.holder() === h; i++) {
      run(1 / 60);
      if (!called && sh.callT != null && G.time - sh.callT < 0.9) {
        called = true;
        if (recover) put(d.id, sh.x - 0.25, sh.y - 0.3);   // 要球后传球前，防守人已贴回射手
      }
      if (T3.T.pass) to = T3.T.pass.to;
    }
    for (let i = 0; i < 120 && T3.T.pass; i++) run(1 / 60);
    return { called, toShooter: to === sh, caught: T3.holder() === sh && sh.hasBall };
  };
  const on = open(), off = open({ ...OFF, t3oSpot: 1 });
  assert(on.called, '被放空的射手举手要球');
  assert(on.toShooter, '持球人把球传给举手的空位射手');
  assert(on.caught, '空位射手实际接到球');
  const covered = open({}, true);
  assert(covered.called && !covered.toShooter, '要球后退防已到，不照旧把球塞给被贴住的队友');
  assert(!off.called, 't3oCall = 0 时电脑不举手');
  console.log('PASS: 电脑射手被放空会举手要球，持球人传给他；t3oCall = 0 时不举手。');
}
{
  // 分球后扑防：盯接球人的防守人离得远、旁边另一名防守人更近，球一传出就换成近的人去扑
  const close = (set) => {
    const { G, T3, A, P, put, marker, run } = stage(5, set, 0);
    const h = P[0], a = P[1], b = P[2];
    put(0, 0, 5.2); put(1, 6.9, 12); put(2, -5.9, 7.2);   // 盯 2 号的人已经轮转到右侧
    const da = marker(a), db = marker(b);
    put(marker(h).id, 0, 7); put(da.id, -4.5, 10); put(db.id, 5.2, 10.4);
    G.ball.x = h.x; G.ball.y = h.y;
    let pass = null;
    for (let i = 0; i < 40 && !pass; i++) { run(1 / 60, { 0: { ...A.zeroInp(), mx: i > 2 ? 0.71 : 0, my: i > 2 ? 0.7 : 0, pass: i > 2 && i < 6 } }); pass = T3.T.pass; }   // 推着摇杆朝底角传
    assert(pass && pass.to === a, '球传向底角被放空的队友：' + (pass ? pass.to.id : '没传'));
    run(0.1);
    return { swapped: T3.T.marks.get(db) === a && T3.T.marks.get(da) === b };
  };
  assert(close().swapped, '离接球人更近的防守人换去扑他，原来的人接管被放掉的对手');
  assert(!close(OFF).swapped, 't3dClose = 0 时不换人');
  console.log('PASS: 分球后就近的防守人扑向接球人；t3dClose = 0 时不换人。');
}
