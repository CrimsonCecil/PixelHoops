// 跑真实 3V3 输入和球的飞行；期望值来自出手、比分、助攻及录像。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dt = 1 / 60;
const sources = ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'tape', 'team3'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), { filename: name + '.js' }));

function setup({ key = 'carter', mirror = 1, depth = 2.05, run = 0, cpu = false, cover = false, team = false,
  localReceiver = false, pad = null } = {}) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {}, navigator: { getGamepads: () => pad ? [pad] : [] } });
  ctx.window = ctx; sources.forEach(s => s.runInContext(ctx));
  const { game: GM, T3, TAPE } = ctx.PH, { G, t5: A } = GM, H = A.HOOP;
  GM.seed(6 * 7919);
  T3.start({ slots: ['nash', key, 'kat', 'white', 'ad', 'zion'].map((arch, i) => ({ arch, role: cpu && i === 0 ? 'cpu' : 'human' })),
    local: cpu || localReceiver ? 1 : 0, teamControl: team, target: 99, clock: 0, replay: false });
  const [h, p, s, a, b, d] = G.players;
  Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, shotClock: 24, chk: null });
  const put = (pl, x, y, o) => Object.assign(pl, { x: mirror * x, y, vx: 0, vy: 0, vz: 0, z: 0, stun: 0, action: null, speed: 0, hasBall: false,
    face: Math.PI / 2, off: false, prev: {}, cutUntil: 0, ...o });
  put(h, -4.8, H.y - 5.7, { hasBall: true });
  put(p, 0.85, H.y - depth, { vy: run, speed: run, cutUntil: run ? 12 : 0 });
  put(s, 6.4, 5.4); put(a, -6.6, 1.8); put(b, cover ? 1.3 : 5.7, cover ? H.y - 0.22 : 6.2); put(d, -5.1, 10);
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.25, dead: false, noPick: 0 });
  Object.assign(T3.T, { acquired: 8, nextPass: 9.8, nextPick: Infinity });
  const input = (o = {}) => ({ ...A.zeroInp(), ...o });
  const steer = run ? { my: 1 } : {};
  const step = (a = {}, b = {}) => {
    T3.tick(dt, { [h.id]: input(a), [p.id]: input(b) });
    if (p.action?.alley && G.ball.state === 'held' && G.ball.holder === p.id) {
      const rig = ctx.PH.dishRig(p), ball = G.ball;
      const gap = h => Math.hypot(h[0]-ball.x, h[1]-ball.y, h[2]-ball.z);
      assert(Math.min(gap(rig.handL), gap(rig.handR)) <= ctx.PH.render.BALL_R + 0.002, 'visible palm stays on ball for layups and different dunk styles');
    }
  };
  function throwY(heldBefore = false) {
    const aim = { mx: 0.8 * mirror, my: 0.6 };
    step({ ...aim, k3: { Y: true } }, { ...steer, k3: { X: heldBefore } });
    assert(!T3.T.pass, 'first Y waits for the double tap');
    for (let i = 0; i < 4; i++) step({ ...aim, k3: {} }, { ...steer, k3: { X: heldBefore } });
    step({ ...aim, k3: { Y: true } }, { ...steer, k3: { X: heldBefore } });
    return T3.T.pass;
  }
  function receive(P, mode, motion = 'approach') {
    let pressed = false, airborne, metered = false;
    for (let n = 0; n < 140 && T3.T.pass === P; n++) {
      const left = P.duration - P.t, tap = mode === 'hold' || mode === 'hit' && P.t >= 0 && left <= P.oop.lead && !pressed ||
        mode === 'early' && !pressed || mode === 'repeat' && n % 3 === 0;
      if (tap) pressed = true;
      const move = motion === 'away' ? { mx: mirror, my: -0.2, sprint: true } : run && p.y < P.ty - 0.25 ? steer : {};
      step({}, { ...move, k3: { X: tap } });
      metered ||= !!p.oopCue?.manual;
      if (p.action?.type === 'alleyReach' && !airborne) airborne = { z: p.z, state: G.ball.state };
    }
    assert.notEqual(T3.T.pass, P, 'the pass ends even without an input');
    return { airborne, metered, action: p.action, z: p.z };
  }
  const resolve = () => { for (let i = 0; i < 120 && (G.ball.state === 'shot' || !G.lastShot); i++) step(); return G.lastShot; };
  const stat = (pl, k) => G.stats[pl.id][k] || 0;
  return { PH: ctx.PH, G, H, GM, T3, TAPE, A, h, p, a, step, throwY, receive, resolve, stat };
}

function measureCuePace(speed, localReceiver) {
  const f = setup({ localReceiver }), P = f.throwY();
  f.PH.TUNE.set('l1_fxAlleyCueK', speed);
  let sim = 0, wall = 0, min = 1, late = false, approach = false;
  assert(P?.oop.manual);
  for (let i = 0; i < 90 && f.T3.T.pass === P; i++) {
    const q = f.p.oopCue, pace = f.GM.alleyPace(true);
    const offset = q?.left - q?.lead;
    if (q?.released && Math.abs(offset) <= q.width) { sim += dt; wall += dt / pace; }
    if (q?.released && offset > q.width && pace < 1) approach = true;
    if (offset < -q?.width) { assert.equal(pace, 1, 'missed the cue; clock immediately resumes'); late = true; }
    min = Math.min(min, pace);
    f.step();
  }
  assert(late && sim > 0.10, 'observe both the green interval and return to real time');
  return { sim, wall, min, approach };
}
{
  const normal = measureCuePace(1, true), slow = measureCuePace(0.5, true), passer = measureCuePace(0.5, false);
  assert.equal(normal.sim, slow.sim, 'same green frames and physics at fixed dt');
  assert(Math.abs(slow.wall / normal.wall - 2) < 0.05 && slow.approach && slow.min === 0.5, 'lead in before green, double the real reaction time');
  assert.equal(passer.min, 1, 'the passer does not trigger local catch slow motion');
  console.log('PASS 3V3 real green interval: ' + Math.round(normal.wall * 1000) + ' ms → ' + Math.round(slow.wall * 1000) + ' ms at 0.5×.');
}
{
  const pad = { connected:true, index:0, axes:[0,0,0,0], buttons:Array.from({ length:16 }, () => ({ pressed:false, value:0 })) };
  const f = setup({ localReceiver: true, pad }), P = f.throwY(), I = f.PH.input;
  for (let i = 0; i < 90 && P.duration - P.t > P.oop.lead; i++) f.step();
  const q = f.p.oopCue;
  assert(q?.manual && !q.used && f.GM.alleyPace(true) === 0.5);
  I.pollPads(q);
  pad.buttons[2].pressed = true; I.pollPads(q);
  pad.buttons[2].pressed = false; I.pollPads(q);
  const tap = I.read3(false, true, q);
  assert(!tap.k3.X && tap.oopTap === q.id, 'a controller tap can arrive and release between simulation frames');
  f.step({}, tap);
  assert(P.oop.used && P.finish.grade === 'green');
  assert.equal(f.GM.alleyPace(true), 1, 'accepted tap returns the flight to normal speed before catch');
}

for (const side of [-1, 1]) {
  const f = setup({ mirror: side }), P = f.throwY();
  assert(P?.oop.manual && P.to === f.p);
  assert.equal(f.GM.alleyPace(), 1, 'the local passer does not get slow motion before catch');
  const r = f.receive(P, 'hit');
  assert(r.metered && r.airborne?.state === 'pass' && r.airborne.z > 0, 'jump while the ball is flying');
  assert(r.action?.alley && !r.action.inSteps && r.z > 0.45, 'finish the same jump without taking new steps');
  const rates = [];
  for (let i = 0; i < 25 && !f.G.lastShot; i++) { rates.push(f.GM.alleyPace()); f.step(); }
  const q = f.G.lastShot;
  assert.equal(rates[0], 1, 'eases in at the catch');
  assert(Math.min(...rates) >= 0.75 && Math.min(...rates) < 0.8 && rates.at(-1) > 0.9, 'a brief slowdown eases out at the rim');
  assert.equal(f.GM.alleyPace(), 1, 'normal speed returns immediately on release or a dead ball');
  assert.equal(q.name, '空接');
  assert.equal(f.G.banner.text, '空接');
  assert(!f.G.floats.some(f => /空接|终结|起跳距离/.test(f.text)), 'the action is named once in the score banner');
  assert(q.made && q.alley.manual && q.alley.grade === 'green' && !f.p.oopCue);
  assert.deepEqual([f.stat(f.h, 'ast'), f.stat(f.h, 'alleyAst'), f.stat(f.p, 'alleyCatch'), f.stat(f.p, 'alleyFga'), f.stat(f.p, 'alleyDunk')], [1, 1, 1, 1, 1]);
  assert.equal(f.TAPE.finish().meta.alley[f.h.id].sent, 1);
}

for (const mode of ['none', 'hold']) {
  const f = setup(), P = f.throwY(mode === 'hold'), r = f.receive(P, mode);
  assert(!P.oop.used && !f.stat(f.p, 'alleyTimed'), 'a held button before the pass is not a tap');
  assert(r.airborne && r.action?.type === 'layup' && r.action.alley.grade === 'save' && !r.action.alley.manual);
  f.resolve();
  assert(f.stat(f.p,'alleyFga') === 1 && f.stat(f.p,'alleyCatch') === 1 && !f.stat(f.p,'alleyDunk'), 'one real assisted layup');
}
{
  const f = setup({ cover:true }), P = f.throwY();
  assert(P?.oop.planted, 'a human passer can still force the lob over a set protector');
  const r = f.receive(P, 'none');
  assert(!r.airborne && !r.action?.alley && f.stat(f.p,'alleyFga') === 0, 'no automatic finish over a set protector');
}
for (const mode of ['early', 'repeat']) {
  const f = setup(), P = f.throwY(), r = f.receive(P, mode);
  assert(r.airborne && r.action?.type === 'layup' && r.action.alley.manual && r.action.alley.grade === 'ok');
  assert(P.oop.tapLeft > P.oop.lead + P.oop.width && !f.stat(f.p,'alleyTimed'), 'first tap is buffered; repeated taps do not upgrade it');
  f.resolve(); assert.equal(f.stat(f.p,'alleyFga'), 1);
}
{
  const f = setup(), P = f.throwY();
  f.step({}, { k3: {}, oopTap: P.oop.id - 1 }); assert(!P.oop.used, 'ignore a delayed tap from another pass');
  while (P.duration-P.t > P.oop.lead) f.step();
  f.step({}, { k3: {}, oopTap: P.oop.id }); // 主机只收到松键包，仍能读到本球轻点。
  f.receive(P,'none'); assert(f.resolve()?.alley.manual && f.stat(f.p,'alleyTimed') === 1);
}
{
  const f = setup(), P = f.throwY();
  f.receive(P, 'none', 'away');
  assert.equal(f.G.ball.state, 'loose');
  assert(!f.p.oopCue && f.stat(f.h, 'tov') === 0 && f.stat(f.p, 'alleyCatch') === 0);
  // 让防守人亲手捡回，而不是直接调用 pickup 绕过资格判定。
  const b = f.G.ball;
  const incoming = (0.25 / Math.expm1(0.25)) * Math.hypot(P.tx-P.x, P.ty-P.y) / P.duration;
  assert(Math.abs(Math.hypot(b.vx, b.vy) / incoming - 1) < .03, 'missed alley retains horizontal speed');
  assert((P.tx-P.x)*b.vx + (P.ty-P.y)*b.vy > 0 && b.vz < 0, 'miss continues along the arc');
  for (const q of f.G.players) if (q !== f.a) q.stun = 2;
  // 球会飞过原定接球点。把防守人放到落点等球，不让他站在球后方隔空捡球。
  const eta = (b.vz + Math.sqrt(b.vz*b.vz + 25 * (b.z - .75))) / 12.5;
  Object.assign(f.a, { x: b.x + b.vx * eta, y: b.y + b.vy * eta - 0.35, z: 0, vx: 0, vy: 0, vz: 0, face: Math.PI / 2, action: null, stun: 0 });
  for (let n = 0; n < 120 && b.state === 'loose'; n++) f.step();
  assert.equal(b.holder, f.a.id);
  assert.equal(f.stat(f.h, 'tov'), 1, 'only a defensive recovery gives the passer a turnover');
}

for (const [key, depth, run, type, style] of [['curry', 2.05, 0, 'layup', 'normal'], ['wemby', 2.05, 0, 'dunk', 'two'], ['carter', 2.95, 3, 'dunk', 'windmill']]) {
  const f = setup({ key, depth, run }), P = f.throwY();
  assert.equal(f.receive(P, 'hit').action.type, type);
  const q = f.resolve();
  assert.equal(q.alley.style, style);
  assert.equal(q.name, '空接');
}

{
  const f = setup({ key: 'ad', depth: 1.25 });
  Object.assign(f.p, { x: 1.05, vx: 3.2, speed: 3.2 });
  const d = f.GM.distHoop(f.p);
  f.step({ pass: true, passKind: 'alley', to: f.p });
  const P = f.T3.T.pass;
  assert(P?.oop && P.tx > 0 && f.GM.distHoop({ x: P.tx, y: P.ty }) <= d + 0.08,
    'a lateral cutter near the basket gets the lob on their own side, without chasing further away from the rim');
  const catchResult = f.receive(P, 'hit');
  assert(catchResult.action?.alley && !catchResult.action.inSteps);
}

for (const cover of [false, true]) {
  const f = setup({ cpu: true, cover, depth: 2.45, run: 2 });
  f.step({}, { k3: { Y: true }, my: 1 });
  for (let i = 0; i < 55 && !f.T3.T.pass?.oop; i++) f.step({}, { my: 1 });
  if (cover) assert.equal(f.stat(f.h, 'alleyPass'), 0, 'an established rim protector vetoes the lob');
  else {
    const P = f.T3.T.pass;
    assert(P?.oop.manual && P.to === f.p, 'AI honours an open human cutter calling for the alley');
    f.receive(P, 'hit');
    assert(f.resolve()?.alley?.manual);
  }
}
{
  const f = setup({ cpu: true, team: false, depth: 2.45, run: 2 });
  for (let i = 0; i < 12 && !f.T3.T.pass?.oop; i++) f.step({}, { my: 1 });
  assert(f.T3.T.pass?.oop && f.T3.T.pass.to === f.p, 'AI also sees a cutter without a call');
}
{
  const f = setup({ team: true });
  f.step({ pass: true, passKind: 'alley', to: f.p });
  const P = f.T3.T.pass;
  assert(P?.oop && !P.oop.manual);
  f.receive(P, 'none');
  assert(f.T3.T.control.p === f.p && f.resolve()?.alley?.manual === false, 'Team Play catches automatically and still switches control');
}
console.log('PASS: mirrored role timing, held/no tap, missed-pass recovery, three finish styles, CPU calls and safe reads, team control, and stat/tape accounting.');
