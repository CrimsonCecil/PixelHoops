// 3V3 助攻判定：接球后快速出手（含直接突破）记助攻；拖太久、拍球过多、背身单打不记，篮下接球护球后直接终结仍计
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 与 qa/3v3.cjs 的 tactics() 同一套固定局面：0 号传球给 1 号，之后强制各种结局
function tactics(rim) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  const slots = ['curry', rim?.arch || 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map((arch) => ({ arch, role: 'human' }));
  T3.start({ slots, target: 21, clock: 14, replay: false });
  const G = game.G, api = game.t5;
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  assert.equal(G.phase, 'live', 'check ball reaches the offense');
  G.time = 5; T3.T.acquired = G.time;
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  const run = (n, inputs = {}) => {
    for (let i = 0; i < n; i++) T3.tick(1 / 60, Object.fromEntries(Object.entries(inputs).map(([id, v]) => [id, { ...api.zeroInp(), ...v }])));
  };
  put(0, -1, 5); put(1, rim?.x ?? 5, rim?.y ?? 7); put(2, -5, 7);
  put(3, rim ? 5 : 0, rim ? 5 : 11.5); put(4, -6, 11); put(5, -4, 12);
  Object.assign(G.ball, { x: -1, y: 5, z: 1.25 });
  const aim = rim ? { mx: (rim.x + 1) / 6, my: (rim.y - 5) / 6 } : { mx: 1 };
  run(1, { 0: { pass: true, passKind: 'chest', ...aim } });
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

// 26–23 经理人录像的四次篮下接应。真实胸传、背身输入和起手，只固定最后的命中结果。
function rimPlay({ x = 1, y = 10.5, arch = 'robwilliams', post = 12, move, wait = 0, want = 'auto',
                   putback = false, timeLimit, expected }) {
  const { G, Gm, T3, ctx, api, r, run } = tactics({x, y, arch});
  const pass = T3.T.lastPass;
  if (timeLimit != null) ctx.PH.TUNE.set('t3astT', timeLimit);
  const h = Math.hypot(x, api.HOOP.y - y);
  const input = { post: true, mx: -x / h, my: (api.HOOP.y - y) / h };
  run(post, { 1: input });
  assert.equal(r.post, true, 'receiver actually secured the pass with his back to the rim');
  if (move) {
    Gm._dbg.startMove(r, { ...api.zeroInp(), ...input }, move);
    assert.equal(r.action.kind, move);
    for (let i = 0; i < 60 && r.action; i++) run(1);
    assert.equal(r.action, null);
  }
  run(wait);
  assert.ok(Gm._dbg.startFinish(r, api.zeroInp(), want, 'a2', true));
  const type = r.action.type;
  assert.ok(type === 'dunk' || type === 'layup');
  run(1, { 1: { a2: true } });
  assert.ok(pass.shotAt > pass.at);
  assert.equal(T3.T.lastPass, pass);
  if (putback) G.ball.shot = { pb: true };
  G.time += 3.1; // 飞行或颠筐不会把已经起手的球变成超时
  api.scoreBy(1, 2, type);
  assert.equal(G.score[0], 2);
  assert.deepEqual(Array.from(G.stats, s => s.ast), [expected, 0, 0, 0, 0, 0],
    [arch, x, y, post, move, wait, type, pass.shotAt - pass.at].join(' '));
  assert.equal(T3.T.lastPass, null);
}

rimPlay({ x: 1, y: 10.41, wait: 2, expected: 1 }); // 14–17
rimPlay({ x: 2.03, y: 11.54, move: 'postface', wait: 11, want: 'lay', expected: 1 }); // 18–19
rimPlay({ x: -2.2, y: 11.56, expected: 1 }); // 24–23
rimPlay({ x: -.48, y: 10.64, post: 4, expected: 1 }); // 26–23
rimPlay({ arch: 'edwards', want: 'lay', expected: 1 });
console.log('PASS: brief protection or a face-up into an immediate rim finish preserves the assist.');

rimPlay({ x: 0, y: 9.6, want: 'lay', expected: 0 }); // 在篮下范围外接球，顶进来才起手
rimPlay({ post: 20, expected: 0 });
rimPlay({ move: 'postspin', want: 'lay', expected: 0 });
rimPlay({ wait: 42, expected: 0 });
rimPlay({ timeLimit: .1, expected: 0 });
rimPlay({ putback: true, expected: 0 });
console.log('PASS: back-down, spin, delayed finish, short tuned window and putback remain unassisted.');

// 低位接稳后直接起手。分别覆盖短暂护球后的勾手、翻身投篮，以及接球后先收脚再护球。
function quickPost(arch, x, y, kind, settle, protect, expected) {
  const { G, Gm, api, r, run, T3 } = tactics({ arch, x, y });
  const pass = T3.T.lastPass;
  run(settle);
  run(protect, { 1: { post: true, my: 1 } });
  assert.ok(r.post);
  if (kind === 'dunk') Gm._dbg.startFinish(r, api.zeroInp(), 'auto', 'a2', true);
  else Gm._dbg.startShot(r, { ...api.zeroInp(), post: true }, 'a1', kind);
  assert.equal(kind === 'dunk' ? r.action.type : r.action.v, kind);
  run(1, { 1: { post: true, a1: kind !== 'dunk', a2: kind === 'dunk' } });
  assert.ok(pass.shotAt > pass.at);
  api.scoreBy(1, 2, kind === 'dunk' ? 'dunk' : 'shot');
  assert.equal(G.stats[0].ast, expected, arch + ' ' + kind);
}
quickPost('wemby', 2.2, 10, 'hook', 0, 12, 1);
quickPost('jokic', -2, 10.1, 'postfade', 0, 12, 1);
quickPost('shaq', 1, 10.35, 'dunk', 5, 15, 1);
quickPost('jokic', -2, 10.1, 'postfade', 0, 21, 0);
quickPost('wemby', 2.2, 10, 'hook', 40, 12, 0);
console.log('PASS: quick post catches use actual protection time, with the original finish deadline.');

for (const [delay, expected] of [[25, 1], [195, 0]]) {
  const c = tactics();
  const pass = c.T3.T.lastPass;
  c.Gm._dbg.startShot(c.r, c.api.zeroInp(), 'a1');
  c.run(3, { 1: { a1: true } });
  assert.ok(pass.shotAt > pass.at);
  c.run(2);
  assert.equal(c.r.action.type, 'fake');
  c.run(delay);
  assert.equal(shoot(c), expected, 'a pump fake cannot freeze the assist window');
  assert.ok(Math.abs(pass.shotAt - c.G.time) < 1e-8);
}
console.log('PASS: the real shot after a pump fake determines the assist deadline.');

function handles(n, limit, expected) {
  const c = tactics(), pass = c.T3.T.lastPass;
  if (limit != null) c.ctx.PH.TUNE.set('t3astDrib', limit);
  c.run(3, { 1: { my: 1 } });
  for (let i = 0; i < n; i++) {
    c.Gm._dbg.startMove(c.r, { ...c.api.zeroInp(), mx: -1 }, i % 2 ? 'inout' : 'cross');
    assert.equal(c.r.action.type, 'move');
    for (let j = 0; j < 60 && c.r.action; j++) c.run(1);
    assert.equal(c.r.action, null);
  }
  assert.equal(Math.floor(c.r.drib / Math.PI), 0, 'no ordinary floor contact');
  assert.equal(shoot(c), expected);
  assert.equal(pass.b, n, 'count actual move bounces once');
}
handles(3, null, 1);
handles(4, null, 0);
handles(4, 4, 1);
console.log('PASS: move bounces follow the same tunable limit as ordinary dribbles.');

{
  const c = tactics({ x: 0, y: 6, arch: 'curry' }), pass = c.T3.T.lastPass;
  c.run(4, { 1: { mx: 1 } });
  c.run(4, { 1: { my: 1 } });
  c.run(1, { 1: { mx: 1, a3: true } });
  const action = c.r.action;
  assert.equal(action.cb, 'twinLeg');
  for (let i = 0; i < 80 && c.r.action === action; i++) {
    c.run(1);
    assert.equal(pass.moveBounces || 0, action.handleHits || 0, 'count only contacts already made');
  }
  assert.equal(action.handleHits, 2);
  assert.equal(shoot(c), 1);
  assert.equal(pass.b, 2);
  console.log('PASS: a two-bounce combo contributes exactly two contacts to the passer’s assist window.');
}
