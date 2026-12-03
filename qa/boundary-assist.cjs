// 从比赛入口推进真实输入、传球和吹罚，检查贴线缓冲在半场和全场的手感。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
ctx.rollSeed = 7;
vm.runInContext('Math.random = () => ((rollSeed = (Math.imul(rollSeed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
let pad;
ctx.PH = { input: { endTick() {}, read5: () => pad } };
for (const file of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team5', 'team3']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file + '.js'), 'utf8'), ctx, { filename: file + '.js' });
}
const { game, T3, T5, TUNE } = ctx.PH, { G, K } = game;
const zero = game.t5.zeroInp, close = (a, b) => Math.abs(a - b) < 1e-6;
function setup(mode, hz = 60) {
  if (T3.T.on) T3.stop();
  if (T5.T.on) T5.stop();
  ctx.rollSeed = 7; game.seed(7);
  if (mode === 't5') T5.start({ home: 'LAL', away: 'BOS', human: 0 });
  else if (mode === 't3') T3.start({ slots: ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map(arch => ({ arch, role: 'human' })), target: 21, clock: 24, replay: false });
  else game.newGame({ mode: '2p', arch0: 'curry', arch1: 'luka' });
  const p = mode === 't5' ? T5.T.ctl : G.players[0];
  Object.assign(G, { phase: 'live', off: 0, needClear: false, time: 5, shotClock: 24 });
  if (mode === 't5') Object.assign(T5.T, { phase: 'live', time: 5 });
  for (const q of G.players) Object.assign(q, { x: -5 + q.id, y: 10, vx: 0, vy: 0, z: 0, vz: 0, hasBall: q === p, action: null, stun: mode === 't5' && q !== p ? 5 : 0 });
  Object.assign(p, { x: 3.1, y: 6, speed: 0, catchT: null, passCatchT: null });
  Object.assign(G.ball, { x: p.x, y: p.y, state: 'held', holder: p.id, lastTouch: p.id, dead: false });
  const step = (inputs = {}) => {
    if (mode === 't3') T3.tick(1 / hz, inputs);
    else if (mode === 't5') {
      const o = inputs[T5.T.ctl.id] || zero(), u = T5.stick(1, 0), v = T5.stick(0, 1);
      pad = { lx: o.mx * u.x + o.my * u.y, ly: o.mx * v.x + o.my * v.y, rx: 0, ry: 0, RT: o.sprint };
      T5.tick(1 / hz);
    } else game.tick(1 / hz, q => inputs[q.id] || zero());
  };
  const run = (seconds, mx, my, q = p) => {
    const o = { ...zero(), mx, my, sprint: true };
    for (let i = 0; i < Math.round(seconds * hz) && G.phase === 'live'; i++) step({ [q.id]: o });
  };
  return { p, r: G.players[1], step, run };
}

// 贴线急停；惯性、轻微斜推和同回合反复接触不耗掉下一次转向机会。
{
  const { p, run } = setup('duel');
  const wall = 7.5 - K.lineInset;
  Object.assign(p, { x: wall - 0.05, vx: 8 });
  run(0.23, 1, 0);
  assert(close(p.x, wall) && p.vx === 0 && G.phase === 'live');
  const y = p.y;
  run(0.65, 0.18, 0.96);
  assert(close(p.x, wall) && p.y > y + 1.5, 'glancing off the line leaves the tangential run free');
  run(0.22, 1, 0); run(1 / 60, 0, 0); run(0.22, 1, 0);
  assert(close(p.x, wall) && G.phase === 'live', 'separate outward taps do not add up');
  run(0.16, -1, 0);
  assert(p.x < wall - 0.15, 'turning back takes effect immediately');
  for (let i = 0; i < 60 && p.x < wall; i++) run(1 / 60, 1, 0);
  run(0.2, 1, 0);
  assert(close(p.x, wall) && G.phase === 'live', 'return to the same line in the same possession');
  run(0.7, 1, 0);
  assert.equal(G.phase, 'check');
  assert.equal(G.stats[p.id].tov, 1);
}
// 慢帧不漏防，快帧不延长；1V1 的下沿仍吹原有的回场违例。
for (const hz of [30, 60, 120]) {
  const { p, run } = setup('duel', hz);
  p.y = K.lineInset; p.vy = -7;
  run(0.3, 0, -1);
  assert(close(p.y, K.lineInset) && G.phase === 'live');
  run(0.3, 0, -1);
  assert.equal(G.phase, 'check');
  assert.equal(G.banner.text, '回场违例');
}
// 底角两条线独立：先顶右、再顶底，只能先穿过确实持续顶着的那条线。
{
  const { r, run } = setup('t3');
  Object.assign(r, { x: 7.5 - K.lineInset, y: 14 - K.lineInset });
  run(0.24, 1, 0, r); run(0.24, 0, 1, r);
  assert(close(r.x, 7.5 - K.lineInset) && close(r.y, 14 - K.lineInset));
  run(0.29, 0.7, 0.7, r);
  assert(close(r.x, 7.5 - K.lineInset) && r.y > 14 && G.phase === 'live');
}
// 同一笔传球：线内接球时脚步站稳；已经主动跑出界再接，不能被拉回场内。
for (const outside of [false, true]) {
  const { p, r, step, run } = setup('t3');
  Object.assign(r, { x: 7.3, y: p.y, vx: 7 });
  run(outside ? 0.85 : 0.22, 1, 0, r);
  assert.equal(r.x > 7.5, outside);
  const out = { ...zero(), mx: outside ? 0 : 1, sprint: true };
  step({ [p.id]: { ...zero(), pass: true, passKind: 'chest', mx: 1 }, [r.id]: out });
  assert.equal(T3.T.pass?.to?.id, r.id);
  for (let i = 0; i < 120 && T3.T.pass; i++) step({ [r.id]: out });
  if (outside) {
    assert.equal(G.phase, 'check');
    assert.equal(G.stats[r.id].tov, 1);
  } else {
    assert.equal(T3.holder()?.id, r.id);
    run(K.lineCatch + 0.22, 1, 0, r);
    assert(close(r.x, 7.5 - K.lineInset) && T3.holder() === r && G.phase === 'live');
    run(0.2, -1, 0, r);
    assert(r.x < 7.1 && G.stats[r.id].tov === 0);
  }
}
// 全场中线可自由穿过，另一侧底线持续顶住仍会吹罚；界外发球人在原地正常发球。
{
  const { p, run } = setup('t5');
  p.y = -0.4;
  run(0.45, 0, 1);
  assert(p.y > 0.6);
  p.y = -14 + K.lineInset; p.vy = -6;
  run(0.22, 0, -1); run(0.06, 0, 0); run(0.22, 0, -1);
  assert(close(p.y, -14 + K.lineInset) && T5.T.cnt.oob === 0);
  run(0.4, 0, -1);
  assert.equal(T5.T.cnt.oob, 1);
  assert.equal(T5.T.phase, 'dead');
}
{
  const { p, r, step, run } = setup('t5');
  Object.assign(r, { x: 7.3, y: p.y, vx: 6, stun: 0 });
  assert(T5.doPass(p, r, 'chest'));
  assert.equal(T5.T.ctl.id, r.id, 'control switches to the receiver while the pass is in flight');
  for (let i = 0; i < 120 && T5.T.ps; i++) step({ [r.id]: { ...zero(), mx: 1, sprint: true } });
  assert.equal(T5.holder()?.id, r.id);
  run(K.lineCatch + 0.22, 1, 0, r);
  assert(close(r.x, 7.5 - K.lineInset) && T5.T.cnt.oob === 0);
  run(0.5, 1, 0, r);
  assert.equal(T5.T.cnt.oob, 1, 'continuing to push after the catch can still cost possession');
}
{
  const { p, run } = setup('t5');
  p.x = 7.95;
  Object.assign(T5.T, { phase: 'inb', inb: { by: p, t0: T5.T.time, wait: 2 } });
  run(0.4, 1, 0);
  assert(close(p.x, 7.95) && T5.holder() === p && T5.T.phase === 'inb');
}
// 球本身从不受墙约束；关闭参数时，普通移动也沿用原判罚。
{
  const { p, run } = setup('duel');
  p.hasBall = false;
  Object.assign(G.ball, { state: 'loose', holder: -1, x: 8, y: 6, z: 0.2, vx: 1, vy: 0, vz: 0, noPick: 1 });
  run(0.2, 0, 0);
  assert.equal(G.banner.text, '球出界');
}
{
  const { p, run } = setup('duel');
  TUNE.set('l1_lineHold', 0);
  p.x = 7.4; p.vx = 7;
  run(0.1, 1, 0);
  assert.equal(G.stats[p.id].tov, 1);
}
console.log('PASS: repeatable boundary holds, sliding and turns, frame rates, independent corner edges, legal/illegal catches, full court, inbounds and loose-ball whistles.');
