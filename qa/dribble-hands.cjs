// 真实 3V3 手柄链路：不按技能键的换手、接着拨杆、低拍前后打断，以及同拍输入优先级。
const assert = require('node:assert/strict');
const { stage } = require('./spin-footwork.cjs');
const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
const PH = require('./replay-record.cjs').load(pad);
function setup(hand, hz = 120, key = 'joe') {
  pad.axes.fill(0); PH.input.endTick(); PH.input.read3(true); PH.input.endTick();
  const { p, G } = stage(PH, key, { hand, gap: 5, dt: 1 / hz });
  p.handX = .33 * hand; p.drib = 0;
  const moves = [];
  function tick(lx = 0, ly = 0, rx = 0, ry = 0) {
    pad.axes.splice(0, 4, lx, -ly, rx, -ry);
    PH.T3.tick(1 / hz, { 0: PH.input.read3(p.hasBall, true) }); PH.input.endTick();
    if (p.action && p.action.type === 'move' && moves.at(-1) !== p.action) moves.push(p.action);
  }
  return { p, G, tick, moves };
}
for (const hz of [30, 60, 120]) for (const hand of [-1, 1]) {
  const { p, G, tick, moves } = setup(hand, hz);
  const stamina = p.stam, y = p.y;
  let switches = 0, prev = hand, lastX = p.handX;
  for (let i = 0; i < hz * .85; i++) {
    tick(-hand);
    if (p.hand !== prev) {
      assert(Math.abs(p.handX) < .14 && G.ball.z < .44, '球要在两手之间低拍时换手');
      prev = p.hand; switches++;
    }
    assert(Math.abs(p.handX-lastX) < .21, '左右手之间不能跳球'); lastX=p.handX;
  }
  assert.equal(switches, 1); assert.equal(p.hand, -hand);
  assert(p.x * -hand > .6 && Math.abs(p.y-y) < .01);
  assert.equal(moves.length, 0); assert.equal(p.dribbleCombo?.shown || 0, 0); assert.equal(p.stam, stamina);
  // 左杆继续移；右杆反手横拨。正在低运的那一手出球，一次拨杆只执行一次。
  tick(-hand, 0, hand); const a = moves[0];
  assert.equal(a?.kind, 'cross'); assert.equal(a.h0, -hand); assert.equal(a.h1, hand);
  for (let i = 0; i < hz * .65; i++) tick();
  assert.equal(p.hand, hand); assert.equal(moves.length, 1);
  const straight = setup(hand, hz);
  for (let i = 0; i < hz * .8; i++) straight.tick(-hand * .16, .8);
  assert.equal(straight.p.hand, hand); assert.equal(straight.moves.length, 0);
}
for (const hand of [-1, 1]) {
  // 左杆指反侧、右杆指同侧，这是同手挂球；右杆优先。
  const s = setup(hand); s.tick(-hand, 0, hand);
  assert.equal(s.p.action?.mv, 'hang'); assert.equal(s.p.action.h1, hand);
  for (let i = 0; i < 75; i++) s.tick();
  assert.equal(s.p.hand, hand); assert.equal(s.moves.length, 1);
  const jog = setup(hand); for (let i = 0; i < 90; i++) jog.tick(i % 4 < 2 ? hand : -hand);
  assert.equal(jog.p.hand, hand); assert.equal(jog.moves.length, 0, '抖动不出招');
  for (const phase of ['发球前', '背打', '硬直', '无球']) {
    const f = setup(hand);
    if (phase === '发球前') f.G.phase = 'check';
    if (phase === '硬直') f.p.stun = 3;
    if (phase === '无球') { f.p.hasBall = false; f.G.ball.state = 'pass'; f.G.ball.holder = -1; }
    pad.buttons[6].pressed = phase === '背打';
    for (let i = 0; i < 35; i++) f.tick(-hand);
    pad.buttons[6].pressed = false;
    assert.equal(f.p.hand, hand, phase); assert.equal(f.p.handSwap || null, null, phase);
  }
  // 提前或稍晚接第二拨：同一物理方向，球还没弹过来就继续跨手，已经弹过来就挂球。
  for (const crossed of [false, true]) {
    const f = setup(hand); f.tick(0, 0, -hand);
    const a = f.p.action; assert.equal(a.kind, 'legs');
    f.tick(); while (a.t / a.T < (crossed ? .61 : .13)) f.tick();
    f.tick(0,0,-hand);
    for (let i=0;i<80 && f.moves.length<2;i++) f.tick();
    const next = f.moves[1]; assert(next); assert.equal(next.h0, crossed ? -hand : hand);
    assert.equal(next.kind === 'hesi', crossed);
  }
}
// 一次带方向的快拨，量完整招式的净位移（两杆同向，收招帧仍由招式控制）。
function sideStep(key, hand, hz, run = false, edge = false, weak = false) {
  const { p, G, tick, moves } = setup(hand, hz, key), angle = edge ? Math.PI * .42 : Math.PI / 2;
  const dx = hand * Math.sin(angle), dy = Math.cos(angle);
  if (run) Object.assign(p, { vy: 4, speed: 4 });
  if (weak) Object.assign(p.r, { str: .3, hnd: .3 });
  if (edge) p.x = hand * (7.5 - PH.game.K.mvEdge - .18);
  const ox = p.x, oy = p.y;
  tick(dx, dy, dx, dy); const a = p.action;
  assert.equal(a?.type, 'move');
  let dip = Infinity, spent = 1;
  while (p.action === a && spent++ < hz) {
    tick(dx, dy);
    if (p.action === a && a.t / a.T > .5) dip = Math.min(dip, G.ball.z);
  }
  assert.notEqual(p.action, a); assert.equal(moves.length, 1); assert.equal(p.hand, hand);
  const x = p.x - ox, y = p.y - oy;
  assert(Math.abs(x * dy - y * dx) < .015, '出招和撞边都不能沿另一轴滑步');
  return { name: a.mv || a.kind, dist: x * dx + y * dy, dip };
}
for (const h of [-1, 1]) for (const hz of [30, 60, 120]) {
  const george = sideStep('pgeorge', h, hz);
  assert.equal(george.name, 'hang'); assert(george.dist > 1.1 && george.dist < 2.0, '乔治空位横拨要能拉开约一个身位');
  assert(george.dip < .40, '挂球后外手送一记低拍');
  const line = sideStep('pgeorge', h, hz, false, true);
  assert(Math.abs(line.dist * Math.sin(Math.PI * .42) - .18) < .012);
  const curry = sideStep('curry',h,hz);
  assert.equal(curry.name,'tbb'); assert(curry.dist > george.dist, '库里的招牌组合保留更长的位移');
  assert.equal(sideStep('kyrie',h,hz,true).name,'inout');
  assert.equal(sideStep('lebron',h,hz,true).name,'shoulder');
}
assert.equal(sideStep('lebron',1,120,true,false,true).name,'hang', '力量不够仍走基本同侧蹬步');
assert.equal(sideStep('kyrie',1,120,true,false,true).name,'hang', '不会内外晃时仍能朝持球侧基本蹬步');
const normal = sideStep('pgeorge',1,120).dist, cross = PH.game.K.dmCross, back = PH.game.K.hesiBack;
PH.TUNE.set('l1_hesiBack',0);
assert(Math.abs(sideStep('pgeorge',1,120).dist - normal) < .01, '关闭犹豫后移不影响同侧突破');
PH.TUNE.set('l1_dmCross',cross*.7);
assert(Math.abs(sideStep('pgeorge',1,120).dist / normal - .7) < .02, '同侧悬停使用横向变向的位移调参');
PH.TUNE.set('l1_dmCross',cross); PH.TUNE.set('l1_hesiBack',back);
console.log('PASS: 3V3 gamepad natural bounce changes hands once without a skill or stamina charge, both directions at 30/60/120 Hz; manual priority, neutral/jitter, state guards, buffered handoffs, lateral stride and signature packages.');
