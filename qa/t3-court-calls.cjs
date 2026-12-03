// 用真实 3V3 时钟、玩家按键和 AI 决策验收跑位喊话；本机槽位与收话人故意分开，覆盖客机视角。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game: GM, T3, TUNE } = ctx.PH, G = GM.G, A = GM.t5, T = T3.T, dt = 1 / 60;
const tick = (keys = {}) => T3.tick(dt, keys);
function fixture(id = 0) {
  T3.stop(); GM.seed(7);
  vm.runInContext('var seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  TUNE.load({ l1_t3oSpot: 0 });  // 保持摆好的点位；另有 t3-offball 验证动态落位
  T3.start({ slots: ['edwards', 'nash', 'rodman', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 0 || i >= 3 ? 'human' : 'cpu' })), local: 3, clock: 24, replay: false });
  for (let i = 0; i < 150 && G.phase === 'check'; i++) tick();
  assert.equal(G.phase, 'live');
  T3.rearm();
  const p = G.players, h = p[id];
  for (const q of p) Object.assign(q, { hasBall: false, stun: 0, cd: 0, action: null, z: 0, vx: 0, vy: 0, speed: 0 });
  Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1, dead: false, wasShot: false });
  A.pickup(h); G.needClear = false;
  Object.assign(T, { nextPass: G.time + 99, nextPick: G.time + 99, acquired: G.time - 0.55 });
  const put = (i, x, y) => Object.assign(p[i], { x, y, vx: 0, vy: 0, speed: 0 });
  [[0, 5.2], [7, 12], [-6.8, 9], [-4, 3], [-4, 10], [-2, 8]].forEach(([x, y], i) => put(i, x, y));
  for (const q of p.filter((q) => q !== h && q.tm === h.tm)) {
    q.m3 = { m: 'spot', on: false, at: G.time, corner: true };
    q.r.three = q.r.dunk = q.r.lay = 0.55;
  }
  if (h.ctrl === 'cpu') h.m3 = { m: 'org', on: true, at: G.time };
  return { p, h, put };
}
let priorId = 0;
function expect(kind, from, to, held) {
  const c = G.courtCall;
  assert(c, kind + ': 应有队友喊话');
  assert.deepEqual([c.kind, c.from, c.to, c.holder], [kind, from, to, held], JSON.stringify(c));
  assert(c.at <= G.time && c.until > G.time && Number.isFinite(c.x) && Number.isFinite(c.y));
  assert(c.id > priorId, '连续比赛中的消息仍有不同编号'); priorId = c.id;
  assert.deepEqual(Object.keys(c).sort(), ['at', 'from', 'holder', 'id', 'kind', 'to', 'until', 'x', 'y']);
  return c;
}
function waitFor(kind, n = 12) {
  for (let i = 0; i < n && G.courtCall?.kind !== kind; i++) tick();
}
for (const [kind, x, y] of [['corner', 7, 12], ['open', 5.9, 7.2], ['seal', 0.9, 11.4]]) {
  const { p, put } = fixture();
  put(1, x, y); p[1].r.three = p[1].r.dunk = p[1].r.lay = 0.93;
  waitFor(kind); const c = expect(kind, 1, 0, 0);
  assert(p[1].callT >= T.acquired && !p[0].ring && p[3].ring, '来自真实举手；收话人可以不是主机');
  if (kind === 'corner') {
    const ids = new Set([c.id]);
    for (let i = 0; i < 300; i++) { tick(); if (G.courtCall) ids.add(G.courtCall.id); }
    assert.equal(ids.size, 1, '同一射手站在空位上，连续五秒不会催传');
    assert(!G.courtCall && p[1].callT > c.at, '消息按时收起；原有举手与传球意愿继续生效');
  }
}
{
  const { p, put } = fixture();
  put(1, 4.5, 7.2); p[1].m3 = { m: 'cut', at: G.time - 2 }; p[1].nextCut = 0;
  waitFor('cut'); const c = expect('cut', 1, 0, 0);
  assert.equal(c.until, p[1].cutUntil); assert.equal(c.x, 0.9); assert.equal(c.y, 11);
  const pass = { ...A.zeroInp(), k3: { A: true }, mx: 1 };
  tick({ 0: pass }); assert(!G.courtCall && G.ball.state === 'pass', '真的传球时立刻结束原持球人的口令');
}
const lb = { 0: { ...A.zeroInp(), k3: { LB: true } } };
{
  const { p, put } = fixture();
  put(0, 0, 5); put(3, 0, 6.2); put(1, -0.78, 6.2); p[1].r.three = 0.4;
  tick(lb); waitFor('screen');
  expect('screen', 1, 0, 0); assert(T.pick.called && T.pick.phase === 'set' && p[1].screen3);
  waitFor('roll', 110); const c = expect('roll', 1, 0, 0);
  assert.equal(T.pick.phase, 'roll'); assert.equal(T.pick.pop, false); assert.equal(c.y, 11.3);
}
{
  const { p, put } = fixture(1);
  put(0, 0, 7); put(3, 0, 8.2); put(1, -4, 5); put(2, -0.78, 8.2);
  tick(lb); waitFor('useScreen');
  const c = expect('useScreen', 2, 0, 1);
  assert(T.pick.offball && T.pick.s === p[2] && T.pick.h === p[0] && Math.hypot(c.x - p[2].x, c.y - p[2].y) < 0.3);
}
function cutting(blocked) {
  const { p, put } = fixture(1);
  put(0, 5, 7.1); put(1, -1.5, 5); put(2, -6.7, 9); put(3, 5.7, 6.5); put(4, -3, 6.5); put(5, blocked ? 0.9 : -6.7, blocked ? 11 : 8);
  p[0].r.three = 0.6; waitFor('goCut');
  return p;
}
{
  const p = cutting(false), c = expect('goCut', 1, 0, 1);
  assert(c.x > 0 && c.y === 11 && Math.abs(p[0].x - 5) < 0.05, '只提示路线，不替真人移动');
  p[0].ctrl = 'cpu'; tick(); assert(!G.courtCall, '接收者开始托管，消息立即失效');
  for (const q of p) q.ctrl = 'cpu';
  for (let i = 0; i < 30; i++) { tick(); assert(!G.courtCall, '无真人接收时不发语音'); }
  cutting(true); assert.notEqual(G.courtCall?.kind, 'goCut', '有协防堵在接球点，不要求玩家空切');
}
{
  const { p, put } = fixture(1);
  put(0, 1.2, 7); put(1, 2.5, 5.3); put(2, 6.7, 11.8);
  put(4, 2.5, 6.6); p[1].cd = 1; p[1].m3.m = 'lone'; waitFor('goCorner'); const c = expect('goCorner', 1, 0, 1);
  assert.equal(c.x, -7); assert.equal(c.y, 12);
  put(0, -1.5, 9.5);
  for (let i = 0; i < 8; i++) tick();
  assert.equal(G.courtCall?.id, c.id, '真人腾出第一步后继续保留尚未到达的弱侧落点');
  A.pickup(p[3]); assert.equal(G.courtCall, null, '换球权清空原队消息');
  T3.stop(); assert.equal(G.courtCall, null);
}
console.log('PASS: 9 种战术喊话均来自实战时钟 / 按键 / AI；远端真人收话、掩护与顺下优先、同点去重、线路封堵、托管及球权生命周期正常。');
