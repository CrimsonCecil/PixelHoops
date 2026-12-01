// 3V3 助攻判定：接球后快速出手（含直接突破）记助攻；拖太久、拍球过多、背身单打不记
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 与 qa/3v3.cjs 的 tactics() 同一套固定局面：0 号传球给 1 号，之后强制各种结局
function tactics() {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  const slots = ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map((arch) => ({ arch, role: 'human' }));
  T3.start({ slots, target: 21, clock: 14, replay: false });
  const G = game.G, api = game.t5;
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  assert.equal(G.phase, 'live', 'check ball reaches the offense');
  G.time = 5; T3.T.acquired = G.time;
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  const run = (n, inputs = {}) => {
    for (let i = 0; i < n; i++) T3.tick(1 / 60, Object.fromEntries(Object.entries(inputs).map(([id, v]) => [id, { ...api.zeroInp(), ...v }])));
  };
  put(0, -1, 5); put(1, 5, 7); put(2, -5, 7); put(3, 0, 11.5); put(4, -6, 11); put(5, -4, 12);
  Object.assign(G.ball, { x: -1, y: 5, z: 1.25 });
  run(1, { 0: { pass: true, passKind: 'chest', mx: 1 } });
  for (let i = 0; i < 120 && T3.T.pass; i++) run(1);
  assert.equal(T3.holder()?.id, 1, 'the chest pass is caught');
  return { ctx, G, Gm: game, api, T3, run, r: T3.holder() };
}

// 接球即投：出手动作一出现就记分，助攻成立
function shoot(c) {
  c.Gm._dbg.startShot(c.r, c.api.zeroInp(), 'a1');
  c.api.scoreBy(1, 2, 'shot');
  return c.G.stats[0].ast;
}

{
  const c = tactics();
  assert.equal(shoot(c), 1, 'catch-and-shoot earns the passer an assist');
  console.log('PASS: 3V3 catch-and-shoot earns an assist.');
}

{
  const c = tactics();
  c.run(10, { 1: { my: 1 } });
  c.Gm._dbg.startMove(c.r, { mx: -0.5, my: 1 }, 'cross');
  for (let i = 0; i < 60 && c.r.action; i++) c.run(1, { 1: { my: 1 } });
  c.run(30, { 1: { my: 1, mx: -0.4, sprint: true } });
  assert(c.r.lastMoveT > c.T3.T.lastPass.at, 'a dribble move happened after the catch');
  assert.equal(shoot(c), 1, 'one crossover then a quick drive still earns an assist');
  console.log('PASS: 3V3 pass -> one crossover -> quick drive still earns an assist.');
}

{
  const c = tactics();
  c.run(204); // 持球 3.4 秒（大于 t3astT = 3）再出手
  c.r.drib = 0; // 隔离时间条件，排除拍球次数干扰
  assert.equal(shoot(c), 0, 'holding the ball past the window voids the assist');
  console.log('PASS: 3V3 holding past the 3 s window voids the assist.');
}

{
  const c = tactics();
  c.run(30);
  c.r.drib = 4 * Math.PI + 0.1; // 出手前已拍 4 次（大于 t3astDrib = 3）
  assert.equal(shoot(c), 0, 'four dribbles before the shot voids the assist');
  console.log('PASS: 3V3 more than three dribbles before the shot voids the assist.');
}

{
  const c = tactics();
  c.run(20, { 1: { post: true } }); // 接球后转入背身要位
  assert.equal(c.r.post, true, 'the receiver posted up after the catch');
  c.run(1);
  c.r.drib = 0;
  assert.equal(shoot(c), 0, 'posting up after the catch voids the assist');
  console.log('PASS: 3V3 posting up after the catch voids the assist.');
}

{
  const c = tactics();
  c.ctx.PH.TUNE.set('t3astT', 5); // 放宽到 5 秒：同样的 3.4 秒持球仍记助攻
  c.run(204);
  c.r.drib = 0;
  assert.equal(shoot(c), 1, 'the assist window follows the t3astT tuning value');
  console.log('PASS: 3V3 assist window follows the t3astT tuning value.');
}
