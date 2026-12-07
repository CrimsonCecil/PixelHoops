// 3V3 实际推进：复盘中撞出短硬直的顺下、换防后接应、射手外弹与按方向分球。
const assert = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const P = load(), { game, T3 } = P, G = game.G, A = game.t5, dt = 1 / 60;
if (process.argv[2]) P.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
// 「3V3 比尔等 12-03 18:30」2:32.933，戈贝尔站定结束，下一段会撞上海斯。
const replay = [[-2.416, 8.160], [1.813, 10.563], [-1.673, 8.456], [-1.226, 6.461], [1.747, 9.766], [-2.063, 7.339]];
const clear = [[-5.0, 8.5], [-4.7, 11.3], [-0.7, 8.5], [-0.4, 5.8], [-6.4, 12.1], [1.45, 8.0]];
function setup(key, spots, called = false) {
  game.seed(7);
  T3.start({ slots: ['beal', 'risacher', 'hayes', 'acuff', 'dwade', key].map((arch, i) => ({ arch, role: i === 5 ? 'cpu' : 'human' })), local: 3, replay: false, clock: 0 });
  Object.assign(G, { time: 10, intro: null, phase: 'live', needClear: false, off: 1 });
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1], vx: 0, vy: 0, z: 0, stun: 0, action: null, hasBall: i === 3 }));
  const [d, , , h, , s] = G.players;
  Object.assign(G.ball, { state: 'held', holder: h.id, dead: false, wasShot: false, x: h.x, y: h.y, z: 1.1 });
  Object.assign(T3.T, { acquired: 8, nextPick: Infinity, defTeam: 1, swap: null, switchAt: Infinity,
    marks: new Map([[d, h], [G.players[1], G.players[4]], [G.players[2], s]]) });
  s.screen3 = true;
  T3.T.pick = { s, h, d, pop: false, side: 1, phase: 'set', at: 9.75, hit: true, release: 10, called };
  const tick = (o = {}) => T3.tick(dt, { 3: { ...A.zeroInp(), ...o } });
  const until = (pred, n = 120) => { for (let i = 0; i < n; i++) { tick(); if (pred()) return true; } return false; };
  return { s, h, tick, until };
}

{
  const { s, tick, until } = setup('gobert', replay);
  tick(); const pick = T3.T.pick; assert.equal(pick.phase, 'roll');
  for (let i = 0; i < 8; i++) tick();
  // 录像里 2:33.23 海斯撞到他后有 0.137 秒硬直，旧版这时立刻丢掉接应任务。
  s.stun = .137; tick(); assert.equal(T3.T.pick, pick);
  const y = s.y;
  assert(until(() => s.y > y + 1.1), '短暂硬直过后继续朝篮下跑');
  assert.equal(T3.T.pick, pick);
  assert.equal(pick.pop, false);
}
{
  const { s, tick } = setup('gobert', clear);
  const pick = T3.T.pick; pick.hit = false; G.players[0].y = 12;
  tick(); assert.equal(T3.T.pick, pick, '防守人拉开距离后仍保留这次掩护');
  assert.equal(pick.phase, 'roll', '掩护人已经站定时提前开始接应');
  assert.equal(s.screen3, false);
}
{
  const { h, s, tick, until } = setup('durant', clear);
  Object.assign(G.players[0], { x: h.x, y: h.y + 1.8 });
  Object.assign(s, { x: h.x + 1.9, y: h.y + 1.8, screen3: false });
  T3.T.pick = null; tick({ k3: { LB: true } });
  assert.equal(T3.T.pick?.s, s, '单点 LB 确实叫到最近的掩护人');
  assert.equal(T3.teamAskFor(G, h.id)?.kind, 'pickComing', '掩护人一开始移动就报，不用等空位');
  assert(until(() => T3.T.pick?.phase === 'set'));
  assert(s.screen3);
  const ready = T3.teamAskFor(G, h.id);
  assert.equal(ready?.kind, 'screenReady', '站稳才说挡好了');
  assert.equal(T3.teamAskFor(G, G.players[4].id), ready, '无球队友也能听到');
  tick(); assert.equal(T3.teamAskFor(G, h.id), ready, '同一次站定只报一次');
  assert(until(() => T3.T.pick?.phase === 'roll', 85));
  assert.equal(T3.T.pick.pop, true, '不必按住 LB，射手也会自己外弹');
  assert.equal(T3.teamAskFor(G, h.id)?.kind, 'pop');
}
for (const swap of [false, true]) {
  const { h, s, tick } = setup('gobert', clear);
  const [d, far, big] = G.players;
  Object.assign(h, { x: 0, y: 6, vx: 0, vy: 2 });
  Object.assign(d, { x: -.4, y: 5.3, stun: swap ? .2 : 0 });
  Object.assign(s, { x: -.9, y: 5.5 });
  Object.assign(big, { x: .7, y: 6.25, ctrl: 'cpu' });
  Object.assign(far, { x: 7, y: 13 });
  const P = T3.T.pick;
  Object.assign(P, { at: G.time, planted: { x: s.x, y: s.y }, hit: swap, release: G.time + .4 });
  T3.T.switchAt = 0;
  tick();
  assert.equal(T3.T.show?.swap, swap, '两种场景分别触发延误或交接');
  assert.equal(A.courtTalkFor(G, d.id)?.kind ?? null, swap ? null : 'screenWarn', '临近掩护提前报；已经被实挡时交给换防口令');
  const c = T3.defCallFor(G, d.id);
  if (!swap) { assert.equal(c, null, '只是延误不喊换防'); continue; }
  assert.equal(c?.kind, 'switch'); assert.equal(c.from, big.id);
  assert.equal(big.opp, h); assert.equal(d.opp, s);
  assert.equal(T3.defCallFor(G, far.id), null, '离得远的队友不听到交接口令');
  assert.equal(T3.defCallFor(G, h.id), null, '进攻方不听到交接口令');
  assert.equal(T3.defCallFor({ ...G, time: c.at + 1 }, d.id), null);
}
for (const outside of [false, true]) {
  setup('gobert', clear);
  const p = G.players[0];
  Object.assign(p, { x: 0, y: outside ? 4.6 : 10.5 });
  G.players.forEach(q => { q.hasBall = false; });
  Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: true, x: p.x, y: p.y, z: 1.2, dead: false });
  A.pickup(p);
  assert.equal(G.needClear, !outside);
  assert.equal(A.courtTalkFor(G, p.id)?.kind ?? null, outside ? null : 'clearBall');
  if (!outside) {
    Object.assign(p, { x: 0, y: 4.6 });
    T3.tick(dt, {});
    assert.equal(G.needClear, false);
    assert.equal(A.courtTalkFor(G, p.id), null, '已到外线不补播清球提醒');
  }
}
for (const teammate of [false, true]) {
  setup('gobert', clear);
  T3.T.pick = null;
  const [p, mate, far, , rival] = G.players;
  G.players.forEach(q => { q.hasBall = false; });
  Object.assign(p, { x: 0.8, y: 11.1 });
  Object.assign(mate, { x: teammate ? -1 : -6.5, y: teammate ? 11.2 : 6 });
  Object.assign(far, { x: 6.5, y: 6 });
  Object.assign(G.ball, { state: 'loose', holder: -1, x: 0, y: 12.1, z: 3.6, vx: 0, vy: 0, vz: 0, wasShot: true, noPick: 1.2, dead: false });
  for (let i = 0; i < 22 && !p.boxFx; i++) {
    Object.assign(rival, { x: p.x + 0.19, y: p.y - 0.73, vx: 0, vy: 0, z: 0, stun: 0 });
    T3.tick(dt, { 0: { ...A.zeroInp(), a3: true } });
  }
  assert(p.boxFx, '经过实际接触卡住对手');
  const cue = A.courtTalkFor(G, p.id);
  assert.equal(cue?.kind ?? null, teammate ? 'boxCall' : null, '队友能拿的篮板才有分工语音');
  if (teammate) { assert.equal(cue.to, mate.id); assert.equal(A.courtTalkFor(G, rival.id), null); }
}
for (const [key, called, held, kind] of [['gobert', true, true, 'roll'], ['gobert', false, false, 'roll'], ['durant', false, false, 'pop'], ['durant', true, false, 'pop']]) {
  const g = setup(key, clear, called), { s, h, tick, until } = g;
  tick({ k3: { LB: held } });
  const pick = T3.T.pick;
  assert.equal(pick.phase, 'roll'); assert.equal(pick.pop, kind === 'pop');
  assert.equal(T3.teamAskFor(G, h.id)?.kind, kind, '刚拆开就喊；传球窗口照常再单独判断');
  assert.equal(T3.teamAskFor(G, G.players[4].id), G.teamAsk, '同队无球玩家也听到跑位');
  assert.equal(T3.teamAskFor(G, 0), null, '对手不听到战术喊话');
  assert.equal(T3.pickAskFor(G), null, '音频触发时还未举手要球');
  assert(until(() => !!T3.pickAskFor(G)), key + ': 跑出空位后举手要球');
  const cue = T3.pickAskFor(G);
  assert.equal(cue.kind, kind); assert.equal(s.callT, cue.at);
  assert(until(() => G.time - cue.at >= .24, 20));
  assert(s.pose.aRp >= 2.8, '要球期间使用原来举手的骨骼姿势');
  if (pick.pop) assert(game.isThree(s.x, s.y), '外弹要球时已到三分线外');
  else assert(game.distHoop(s) < 4.2, '顺下要球在篮下接应区');
  h.ring = false; assert.equal(T3.pickAskFor(G), null); h.ring = true;
  const dx = s.x - h.x, dy = s.y - h.y, len = Math.hypot(dx, dy);
  tick({ mx: dx / len, my: dy / len, k3: { B: true } });
  assert.equal(T3.T.pass?.to, s); assert.equal(T3.T.pass.kind, 'bounce');
  assert.equal(T3.T.pick, pick, '顺下或外弹的队友继续接应已经传出的球');
  assert.equal(T3.pickAskFor(G), null, '出球即收起提示');
  assert.equal(T3.teamAskFor(G, h.id), null, '出球后不补播过时录音');
  assert(until(() => T3.holder() === s, 54), '球传到接应队友手上');
}
{
  const { tick, s } = setup('gobert', clear);
  tick(); G.off = 0; G.ball.state = 'loose'; G.ball.holder = -1; tick();
  assert.equal(T3.T.pick, null); assert.equal(G.pickAsk, null); assert.equal(s.screen3, false);
}
console.log('PASS: Gobert resumes after the replay bump; switch, 3V3 roll/pop, opening and raised hand, aimed bounce to both receivers, and turnover cleanup.');
