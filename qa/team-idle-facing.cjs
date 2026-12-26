// 无球停步：3V3 / 5V5 共用朝向与各自完整的传接投流程。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60, rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const toward = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const place = (p, x, y) => Object.assign(p, { x, y, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, stun: 0, action: null, knock: null, recT: 0, post: false });
function fixture(five = false) {
  const pad = five ? { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) } : null;
  const PH = load(pad), { game, T3, T5 } = PH, G = game.G, A = game.t5;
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
  return { PH, T3, T5, game, G, A, self, mates, foes, held, step, pad };
}

for (const five of [false, true]) {
  const f = fixture(five), { self: p, mates, foes, held, step, PH, G } = f;
  const [sender] = mates, [mark, handler] = foes;
  const fromRim = () => delta(toward(p, PH.render.HOOP), p.face);
  place(p, 0, 5); place(sender, -4.8, 5); held(sender);
  p.face = 0;
  step(6, { mx: 1 }); assert(p.speed > 1 && Math.abs(p.face) < 0.1, 'moving away keeps movement facing');
  place(p, 0, 5); step(40);
  assert(Math.abs(fromRim() - rad(40.5)) < rad(2), 'with ball and rim at right angles, body opens toward the ball while staying rim-side');
  const at = [p.x, p.y]; step(8);
  assert(Math.hypot(p.x - at[0], p.y - at[1]) < 0.01, 'turning from rest does not walk');

  // Same angle, only physical ratings vary. The body must rotate over several frames.
  const agility = value => five ? { acc:value, lat:value, spd:value } : { agi:value };
  place(p, 0, 5); p.face = Math.PI / 2; p.r = { ...p.r, ...agility(.55) };
  step(3); const slow = Math.abs(delta(Math.PI / 2, p.face));
  p.face = Math.PI / 2; p.r = { ...p.r, ...agility(.92) };
  step(3); const quick = Math.abs(delta(Math.PI / 2, p.face));
  assert(quick > slow + rad(5) && quick < rad(80), 'agile players turn faster without snapping');
  p.face = 0; step(10, { lookInput: true, k3: { LB: true } });
  assert(Math.abs(p.face) < 0.01, 'buttons retain control even if the movement axes are centered');
  PH.TUNE.set('teamIdleTurn', 0); step(10);
  assert(Math.abs(p.face) < 0.01, 'zero turn speed restores the old idle facing');
  PH.TUNE.set('teamIdleTurn', 520); step(34);

  place(sender, -0.1, 1.4); step(28);
  assert(Math.abs(fromRim() - rad(65)) < rad(2), 'a passer behind the receiver cannot turn the body farther than the offensive cap');
  place(sender, 0.1, 1.4); step(15);
  assert(fromRim() > rad(63), 'the open side does not flip as the passer crosses directly behind');
  place(sender, 4.8, 5); step(32);
  assert(Math.abs(fromRim() + rad(40.5)) < rad(2), 'opens toward the opposite side when the new passing lane is clear');
  PH.TUNE.set('teamIdleAttackBallBias', 0.2); step(18);
  assert(Math.abs(fromRim() + rad(18)) < rad(2), 'offensive opening ratio can be tuned on its own');
  PH.TUNE.set('teamIdleAttackBallCap', 10); step(18);
  assert(Math.abs(fromRim() + rad(10)) < rad(2), 'offensive cap can be tuned on its own');
  assert.equal(PH.TUNE.meta('teamIdleAttackBallCap').max, 85, 'the angle slider never allows a back-to-rim stance');
  PH.TUNE.load({ teamIdleAttackBallBias: 2, teamIdleAttackBallCap: 180 });
  place(sender, 0.1, 1.4); step(28);
  assert(Math.abs(fromRim() + rad(85)) < rad(2), 'an imported setting cannot make the receiver turn his back to the rim');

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
  console.log('PASS: ' + (five ? '5V5' : '3V3') + ' rim-first offensive stance, both sides, rear stability, tuning, input/rating priority and 65/35 defence.');
}

// 经理人场上全是电脑。停步规则须覆盖电脑，并且跟随换防，而非始终看初始对位。
for (const five of [false, true]) {
  const { self:p, mates:[sender], foes:[mark,handler,other], held, step } = fixture(five);
  p.ctrl='cpu';
  place(p,6.916,11.985); place(sender,3.34,10.058); p.face=12.746;
  held(sender);
  const error=()=>Math.abs(deg(delta(p.face,toward(p,sender))));
  assert(error()>140);
  step(3);
  assert(p.idleFacing && error()<140 && error()>60,'先转身，不瞬间跳到最终朝向');
  step(30);
  assert(error()<22 && p.speed===0,'停在底角面向传球侧');
  place(p,0,5); place(mark,4,5); place(handler,0,10); place(other,-4,5);
  held(handler); p.opp=mark; step(36);
  assert(Math.abs(delta(p.face,rad(31.5)))<rad(2),'兼看对位和球');
  p.opp=other; step(36);
  assert(Math.abs(delta(p.face,rad(148.5)))<rad(2),'换防后重新开身');
  step(5,{mx:1});
  assert(!p.idleFacing,'跑动时退出停步开身');
}

function catchShot(five, rate, kind = 'chest') {
  const { PH, G, self: shooter, mates, foes, T3, T5, A, held, step, pad } = fixture(five);
  PH.TUNE.set('teamIdleTurn', rate);
  const sender = mates[0];
  place(shooter, 5.2, 6.45); shooter.face = 0;
  place(sender, 2, 2); place(mates[1], -5.9, 7.55);
  foes.forEach((p, i) => place(p, -6 + i * 3, five ? -7 : 11.9));
  held(sender);
  const rimError = () => Math.abs(deg(delta(shooter.face, toward(shooter, PH.render.HOOP))));
  const tick = () => five ? T5.tick(dt) : T3.tick(dt, {});
  if (five) {
    step(38);
    assert(T5.doPass(sender, shooter, kind), 'real 5V5 pass starts');
    sender.stun = 3;
  } else {
    Object.assign(T3.T, { acquired: G.time, nextPick: 99, nextPass: 99 });
    for (let i = 0; i < 38; i++) tick();
    T3.tick(dt, { [sender.id]: { ...A.zeroInp(), pass: true, passKind: kind, to: shooter } });
  }
  assert.equal((five ? T5.T.ps : T3.T.pass)?.to, shooter, 'target is the stopped player');
  const prepared = rimError(), frames = [];
  for (let i = 0; i < 100 && !shooter.hasBall; i++) {
    tick();
    const P = five ? T5.T.ps : T3.T.pass;
    if (P && (five ? P.T - P.t : P.duration - P.t) < 0.25) frames.push(rimError());
  }
  assert(shooter.hasBall && !shooter.action && frames.length > 0, 'pass settles in the hands');
  const inHands = rimError();
  if (five && kind === 'lob') {
    assert.equal(shooter.f5.ck.k, 'high', 'the high pass keeps its dedicated catch');
    return { inHands, frames };
  }
  if (five) {
    pad.buttons[2].pressed = true;
    tick();
  } else T3.tick(dt, { [shooter.id]: { ...A.zeroInp(), a1: true, k3: { X: true } } });
  assert.equal(shooter.action?.type, 'shot', 'normal jumper starts on the first post-catch press');
  return { prepared, inHands, frames, jT: shooter.action.jT, ideal: shooter.action.ideal };
}
for (const five of [false, true]) {
  const before = catchShot(five, 0), now = catchShot(five, 520);
  assert(now.prepared > 42 && now.prepared < 51, 'receiver is open between the ball and basket before the pass');
  assert(Math.max(...now.frames, now.inHands) < 65, 'a normal pass does not turn the player away from the rim on arrival');
  assert(now.inHands < before.inHands - 25, 'catch is closer to the rim than without the stance');
  assert.equal(now.jT, before.jT); assert.equal(now.ideal, before.ideal);
  console.log(`PASS: real ${five ? '5V5' : '3V3'} pass: ${before.inHands.toFixed(1)}° → ${now.inHands.toFixed(1)}° from the rim at receipt; first press starts a shot with the same timing.`);
}
const high = catchShot(true, 520, 'lob');
assert(Math.max(...high.frames) > 65, 'high pass can still turn the body to meet the ball');
