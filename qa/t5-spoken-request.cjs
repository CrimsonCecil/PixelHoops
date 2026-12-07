// 走 5V5 实际读键、空位与挡拆决策，检查客户端能收到的事件。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60;
function scene(human = 0) {
  const PH = load(null, () => 0.42), { game, T5 } = PH, { G } = game;
  const warm = [];
  PH.audio = { play() {}, voPreload() {}, warmPickVoices(keys) { warm.push(keys); } };
  T5.start({ home: 'GSW', away: 'LAL', human });
  const T = T5.T, [s, h, ...others] = T.tm[0].on;
  const pad = { lx: 0, ly: 0, rx: 0, ry: 0 };
  PH.input.read5 = () => ({ ...pad });
  Object.assign(T, { phase: 'live', phaseT: 2, time: 5, gclock: 180, holdT: 0.6, trans: false, off: 0 });
  Object.assign(G, { phase: 'live', time: 5, off: 0, shotClock: 22 });
  for (const p of G.players) Object.assign(p, { x: -6.8 + p.slot * 0.6, y: p.tm ? 5 : -6, hasBall: false,
    vx: 0, vy: 0, vz: 0, speed: 0, z: 0, stun: 0, action: null });
  Object.assign(h, { x: 1, y: 5, hasBall: true }); h.f5.dec = 10;
  Object.assign(s, { x: 6.9, y: 11.7 });
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.1, dead: false, wasShot: false });
  T5.setCtl(h);
  const tick = () => T5.tick(dt), ask = () => T5.teamAskFor();
  return { PH, T5, T, G, s, h, others, pad, tick, ask, warm };
}

{
  const { T5, T, G, s, h, tick, ask, warm } = scene();
  assert.deepEqual(Array.from(warm[0]), Array.from(T.tm[0].on, p => p.key));
  tick();
  const c = ask();
  assert.equal(c.kind, 'corner'); assert.equal(c.from, s.id); assert.equal(c.to, h.id);
  for (let i = 0; i < 5; i++) tick();
  assert.equal(ask(), c, '站在同一底角不会逐帧重叫');
  assert(T5.doPass(h, s, 'chest')); assert.equal(T.ctl, s);
  assert.equal(ask(), c, '传给喊话人时已自动切人，刚发出的要球仍可听见');
  T.time += 0.4; assert.equal(ask(), null, '出球后的语音窗口有时限');
  Object.assign(G.ball, { state: 'held', holder: T.tm[1].on[0].id }); G.off = 1;
  assert.equal(ask(), null, '换攻不补播上一球');
}
for (const zone of ['wing', 'paint', 'covered', 'blocked', 'deep']) {
  const { T, s, h, tick, ask } = scene();
  if (zone === 'wing') Object.assign(s, { x: 5.45, y: 7.8 });
  if (zone === 'paint') Object.assign(s, { x: 0.7, y: 10.9 });
  if (zone === 'deep') Object.assign(s, { x: 6.4, y: 3.1 });
  if (zone === 'covered') Object.assign(T.tm[1].on[0], { x: s.x - 0.35, y: s.y });
  if (zone === 'blocked') Object.assign(T.tm[1].on[0], { x: (s.x + h.x) / 2, y: (s.y + h.y) / 2 });
  tick();
  assert.equal(ask()?.kind ?? null, zone === 'wing' ? 'open' : zone === 'paint' ? 'seal' : null, zone);
}
for (const stay of [false, true]) {
  const { T, pad, tick, ask } = scene();
  pad.LB = true; tick(); tick();
  const p = T.pick; assert(p); assert.equal(ask()?.kind, 'pickComing');
  assert.equal(ask().from, p.s.id); pad.LB = stay;
  for (let i = 0; i < 270 && ask()?.kind !== (stay ? 'pop' : 'roll'); i++) tick();
  assert.equal(ask()?.kind, stay ? 'pop' : 'roll', '真实掩护结束时按住外弹，松开顺下');
}
{
  const { T5, T, G, s, h, pad, tick, ask } = scene();
  T5.setCtl(s); pad.A = true; tick(); const c = ask();
  assert.equal(c?.kind, 'call'); assert.equal(c.from, s.id); assert.equal(c.to, h.id);
  assert.equal(T.cnt.passes, 0, '喊话不制造强制传球');
  assert.equal(G.ball.holder, h.id); tick(); assert.equal(ask(), c, '一直按 A 不重复喊');
}
{
  const { T5, G, s, h, pad, tick, ask } = scene();
  assert(T5.doPass(h, s, 'chest')); assert.equal(G.ball.state, 'pass');
  pad.A = true; tick();
  assert.equal(ask(), null, '已经在飞的球仍用 A 缓冲接球即传，不能新喊要球');
}
for (const human of [-1, 1]) {
  const { tick, ask, warm } = scene(human); tick();
  assert.equal(ask(), null, '观赛或对方进攻时不泄露喊话');
  assert.equal(warm.length, human < 0 ? 0 : 1);
}
console.log('PASS 5V5: real weak-side, corner and post windows; screen, roll/pop, manual call, team and possession guards.');
