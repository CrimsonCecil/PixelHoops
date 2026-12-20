// PIXEL HOOPS - 急停跳投以最后离地位置判分，空中漂移不改变分值。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, addEventListener() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team3']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game: gm, input, T3, render: { HOOP } } = ctx.PH;
const { G } = gm;
const dt = 1 / 120;
function check(mode, label, x, y, vx, vy, start, pts, drift = 0, ready = false) {
  gm.seed(7);
  if (mode === 't3') {
    T3.stop();
    const slots = ['curry', 'edwards', 'jokic', 'zion', 'durant', 'giannis'].map(arch => ({ arch, role: 'human' }));
    T3.start({ slots, local: 0, replay: false });
  } else gm.newGame({ mode: '2p', arch0: 'curry', arch1: 'zion', replay: false });
  gm.t5.checkStep(9);
  Object.assign(G, { phase: 'live', needClear: false, off: 0, fouls: false, shotClock: 24 });
  const p = G.players[0];
  for (const q of G.players.slice(1)) Object.assign(q, { x: 4, y: 2 + q.id, hasBall: false, stun: 5 });
  Object.assign(p, { x, y, vx, vy, speed: Math.hypot(vx, vy), face: Math.atan2(HOOP.y-y, -x),
    gather: false, catchDribbled: true, gaUsed: true, action: null, stun: 0, cd: 0, hasBall: true });
  Object.assign(G.ball, { state: 'held', holder: 0, x, y, dead: false });
  function tick() {
    if (mode === 't3') { T3.tick(dt, { 0: input.read3(p.hasBall, true) }); input.endTick(); }
    else gm.tick(dt);
  }
  p.sk.ready = ready;
  input.keys.KeyJ = true; tick();
  const a = p.action;
  assert.equal(a?.type, 'shot', label);
  assert.equal(a.pts, start, label + ' 起手预估');
  if (ready) assert.equal(a.skill, 'curry');
  for (let i = 0; i < 90 && !a.jumped; i++) tick();
  assert(a.jumped);
  const dist = Math.hypot(p.x, p.y - HOOP.y);
  assert.equal(a.pts, pts, mode + ' ' + label + ' 起跳距离 ' + dist);
  if (drift) p.vy = drift;
  for (let i = 0; i < 90 && a.t + dt < a.ideal; i++) tick();
  if (drift) assert.equal(Math.hypot(p.x, p.y - HOOP.y) > 6.75, pts === 2, '空中跨线');
  input.keys.KeyJ = false; tick();
  assert.equal(G.ball.shot?.pts, pts);
  assert.equal(G.lastShot.pts, pts);
  assert.equal(G.lastShot.zone, pts === 3 ? 'three' : 'mid');
  if (ready && pts === 2) {
    assert(!a.skill && !G.ball.lastSk);
    assert.equal(G.stats[0].sk, 0, '冲入线内不能消耗三分技能');
  }
  assert.equal(G.stats[0].tpa, Number(pts === 3));
  for (let i = 0; i < 300 && !G.score[0]; i++) tick();
  assert.equal(G.score[0], pts, label + ' 记分牌');
  assert.equal(G.stats[0].tp, Number(pts === 3));
  console.log('PASS', mode, label, dist.toFixed(3), pts);
}
for (const mode of ['2p', 't3']) {
  check(mode, '左翼冲线急停', -3.972, 6.891, 0, 5.411, 3, 2);
  check(mode, '三分技能蓄满后冲线', 0, HOOP.y - 7.01, 0, 5.6, 3, 2, 0, true);
  check(mode, '线内后撤', 0, HOOP.y - 6.65, 0, -5, 2, 3);
  check(mode, '底角踩线', 6.6, 12, 0, 0, 2, 2);
  check(mode, '底角冲入', 6.72, 12, -5, 0, 3, 2);
  check(mode, '弧顶踩线', 0, HOOP.y - 6.75, 0, 0, 2, 2);
  check(mode, '三分起跳向内飘', 0, HOOP.y - 6.85, 0, 0, 3, 3, 2);
  check(mode, '两分起跳向外飘', 0, HOOP.y - 6.65, 0, 0, 2, 2, -2);
}
