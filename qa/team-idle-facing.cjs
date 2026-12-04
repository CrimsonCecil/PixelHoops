// 无球停步：3V3 / 5V5 共用物理与真实的 3V3 连续传接投。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60, rad = d => d * Math.PI / 180;
const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const toward = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const place = (p, x, y) => Object.assign(p, { x, y, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, stun: 0, action: null, knock: null, recT: 0, post: false });
function fixture(five = false) {
  const PH = load(), { game, T3, T5 } = PH, G = game.G, A = game.t5;
  if (five) {
    T5.start({ home: 'LAL', away: 'BOS', human: 0, qlen: 120 });
    Object.assign(T5.T, { phase: 'live', time: 10, phaseT: 3, trans: false, holdT: 2, off: 0 });
  } else T3.start({ slots: ['curry', 'lebron', 'reaves', 'durant', 'giannis', 'jokic'].map(arch => ({ arch, role: 'human' })), local: 0, clock: 24, replay: false });
  Object.assign(G, { time: 10, phase: 'live', intro: null, chk: null, replay: null, off: 0, needClear: false });
  G.players.forEach((p, i) => place(p, [-6.2, -3.1, 0, 3.1, 6.2][i % 5], i < 5 ? 12.8 : -5));
  const self = five ? T5.T.ctl : G.players[0];
  const mates = G.players.filter(p => p.tm === self.tm && p !== self);
  const foes = G.players.filter(p => p.tm !== self.tm);
  function held(p) {
    G.players.forEach(q => { q.hasBall = q === p; });
    Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, x: p.x, y: p.y, z: 1, dead: false, noPick: 0 });
    G.off = p.tm;
  }
  function step(n, input = {}) {
    for (let i = 0; i < n; i++) A.step(G.players.map(p => ({ ...A.zeroInp(), ...(p === self ? input : {}) })), dt);
  }
  return { PH, T3, T5, game, G, A, self, mates, foes, held, step };
}

for (const five of [false, true]) {
  const f = fixture(five), { self: p, mates, foes, held, step, PH, G } = f;
  const [sender] = mates, [mark, handler] = foes;
  place(p, 0, 5); place(sender, -4.8, 5); held(sender);
  p.face = 0;
  step(6, { mx: 1 }); assert(p.speed > 1 && Math.abs(p.face) < 0.1, 'moving away keeps movement facing');
  step(40);
  assert(Math.abs(delta(p.face, toward(p, sender))) < rad(4), 'when grounded and stopped the receiver faces the actual ball carrier');
  const at = [p.x, p.y]; step(8);
  assert(Math.hypot(p.x - at[0], p.y - at[1]) < 0.01, 'turning from rest does not walk');

  // Same angle and mark, only physical ratings vary. The body must rotate over several frames.
  place(p, 0, 5); p.face = Math.PI / 2; p.r = { ...p.r, acc: .55, lat: .55, spd: .55 };
  step(5); const slow = Math.abs(delta(Math.PI / 2, p.face));
  p.face = Math.PI / 2; p.r = { ...p.r, acc: .92, lat: .92, spd: .92 };
  step(5); const quick = Math.abs(delta(Math.PI / 2, p.face));
  assert(quick > slow + rad(5) && quick < rad(80), 'agile players turn faster without snapping');
  p.face = 0; step(10, { lookInput: true, k3: { LB: true } });
  assert(Math.abs(p.face) < 0.01, 'buttons retain control even if the movement axes are centered');
  PH.TUNE.set('teamIdleTurn', 0); step(10);
  assert(Math.abs(p.face) < 0.01, 'zero turn speed restores the old idle facing');
  PH.TUNE.set('teamIdleTurn', 520);

  place(mark, 4.4, 5); place(handler, 0, 10.2); held(handler);
  p.opp = mark; p.face = 0;
  step(28);
  assert(Math.abs(delta(p.face, rad(31.5))) < rad(2), 'off-ball defence favours the assignment with an open view of the ball');
  place(handler, -5.9, 5.05); step(26);
  assert(p.face > rad(50) && p.face <= rad(56), 'ball behind the defender cannot pull him more than the cap');
  place(handler, -5.9, 4.95); step(10);
  assert(p.face > rad(50), 'the open side is stable through the rear angle wrap');
  held(mark); step(22);
  assert(Math.abs(delta(p.face, toward(p, mark))) < rad(2), 'straight to the ball when guarding its carrier');
  assert.equal(G.ball.holder, mark.id, 'facing never commands a possession change');
  console.log('PASS: ' + (five ? '5V5' : '3V3') + ' stopped face to ball, rating speed, command priority, 65/35 defence, cap and wrap.');
}

function catchShot(rate) {
  const { PH, G, self: shooter, mates, foes, T3, A, held } = fixture();
  PH.TUNE.set('teamIdleTurn', rate);
  const sender = mates[0];
  place(shooter, 5.2, 6.45); shooter.face = 0;
  place(sender, -0.9, 5.6); place(mates[1], -5.9, 7.55);
  foes.forEach((p, i) => place(p, -5 + i * 5.3, 11.9));
  held(sender);
  Object.assign(T3.T, { acquired: G.time, nextPick: 99, nextPass: 99 });
  for (let i = 0; i < 38; i++) T3.tick(dt, {});
  const prepared = Math.abs(delta(shooter.face, toward(shooter, sender)));
  T3.tick(dt, { [sender.id]: { ...A.zeroInp(), pass: true, passKind: 'chest', to: shooter } });
  assert(T3.T.pass?.to === shooter, 'real pass to the stopped player');
  for (let i = 0; i < 85 && !shooter.hasBall; i++) T3.tick(dt, {});
  assert(shooter.hasBall && !shooter.action, 'pass settles in the hands');
  T3.tick(dt, { [shooter.id]: { ...A.zeroInp(), a1: true, k3: { X: true } } });
  assert.equal(shooter.action?.type, 'shot', 'normal jumper starts on the first post-catch press');
  return { prepared, jT: shooter.action.jT, ideal: shooter.action.ideal };
}
const before = catchShot(0), now = catchShot(520);
assert(before.prepared > rad(100) && now.prepared < rad(4), 'standing body is ready before the pass is made');
assert.equal(now.jT, before.jT); assert.equal(now.ideal, before.ideal);
console.log('PASS: real 3V3 pass reaches the prepared player and the first shot starts immediately with unchanged timing.');
