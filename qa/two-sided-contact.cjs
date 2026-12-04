// 走共享比赛帧，比较双方对抗反馈开启与关闭；不替换实际碰撞或姿态函数。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');

const DT = 1 / 60, OFF = { l1_bdBracePose: 0, l1_bdBraceDist: 0 };
const profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const near = (a, b, message) => assert(Math.abs(a - b) < 1e-7, `${message}: ${a} / ${b}`);
const PH = load(), { game, TUNE, T3 } = PH, { G, K, t5: A } = game;
const zero = A.zeroInp;

function setup(mode, extra = {}) {
  TUNE.load({ ...profile, l1_bdRnd: 0, l1_bdFat: 0, l1_bdSpd: 0, ...extra });
  if (mode === '2p') game.newGame({ mode, arch0: 'lebron', arch1: 'lebron', fouls: false });
  else if (mode === 't3') T3.start({ slots: Array.from({ length: 6 }, () => ({ arch: 'lebron', role: 'human' })), replay: false });
  else A.begin(Array.from({ length: 10 }, (_, i) => {
    const tm = Number(i >= 5);
    return Object.assign(A.makePlayer(i, 'lebron', 'p1', game.TEAMS[tm]), { tm });
  }));
  game.seed(7);
  Object.assign(G, { phase: 'live', time: 10, intro: null, needClear: false, fouls: false, off: 0, bumpT: -99, pushT: -99 });
  G.players.forEach((p, i) => Object.assign(p, { x: (i % 5 - 2) * 2.4, y: 2 + Math.floor(i / 5) * 9,
    z: 0, vx: 0, vy: 0, vz: 0, action: null, stun: 0, stam: 100, hasBall: i === 0, r: { ...p.r, badges: [] } }));
  Object.assign(G.ball, { state: 'held', holder: 0, dead: false });
  return [G.players[0], G.players[mode === '2p' ? 1 : mode === 't3' ? 3 : 5]];
}
function frame(p, input = {}) {
  const get = q => (q === p ? { ...zero(), ...input } : zero());
  if (G.mode === '2p') game.tick(DT, get);
  else A.step(G.players.map(get), DT);
}
function impact(mode, { speed, ratio, extra = {}, side = 1, from = 0, crowd = false }) {
  const [los, win] = setup(mode, extra);
  win.r.bw += game._qa.bodyPow(los) * (ratio - 1) / 0.55;
  Object.assign(win, { x: from, y: 7, face: side > 0 ? Math.PI : 0 });
  Object.assign(los, { x: from - (K.bdR + 0.012) * side, y: 7, vx: speed * side, face: side > 0 ? 0 : Math.PI });
  const blocker = crowd ? G.players[win.id + 1] : null;
  if (blocker) Object.assign(blocker, { x: from + (K.bdR + 0.2) * side, y: 7 });
  frame();
  assert.equal(G.bumpT, G.time, `${mode}: actual running body contact`);
  const initial = G.players.flatMap(p => [p.x, p.y, p.vx, p.vy, p.stun, p.stunK, p.stam, p.bodyGuardUntil]);
  const start = win.x, b = win.bodyBrace, lbrace = !!los.bodyBrace, hit = G.bumpT;
  assert.equal(win.bodyGuardUntil, 0, 'winner has no new protection');
  // 接触以后移开原对手，只量单次回让；两组仍由真实步态和比赛时钟推进。
  Object.assign(los, { x: -5 * side, vx: 0 });
  let maxTilt = 0, minLean = Infinity, arms, limit = Math.abs(win.x), gap = Infinity;
  for (let n = 0; G.time < 10.54; n++) {
    assert(n < 145, 'match clock is running');
    frame();
    maxTilt = Math.max(maxTilt, Math.abs(win.pose.tilt));
    minLean = Math.min(minLean, win.pose.lean);
    limit = Math.max(limit, Math.abs(win.x));
    if (blocker) gap = Math.min(gap, (blocker.x - win.x) * side);
    if (win.bodyBrace && G.time > win.bodyBrace.at + 0.08 && !arms) arms = PH.rig(win).handR;
  }
  assert(!win.bodyBrace, 'short response expires');
  return { initial, dist: side * (win.x - start), maxTilt, minLean, arms, b, lbrace, limit, gap, repeats: G.bumpT !== hit || win.stun > 0, phase: G.phase };
}

for (const mode of ['2p', 't3', 't5']) {
  const options = { speed: 6.1, ratio: 1.16 };
  const on = impact(mode, options), off = impact(mode, { ...options, extra: OFF });
  assert.deepEqual(on.initial, off.initial, `${mode}: no extra hard stun, force decision, protection or stamina loss`);
  assert(on.b && on.b.force > 0.7 && !on.lbrace, 'high energy, small lead: only the bracing response was added to the winner');
  near(on.dist - off.dist, 0.70, 'strong sample meets the 70 cm target');
  near(on.dist - off.dist, on.b.dist, 'one contact spends only its own give');
  assert(on.minLean < off.minLean - 0.06, 'winner visibly shifts away even when standing square');
  assert(on.arms?.every(Number.isFinite), 'added presentation produces a finite live rig');
  const mirror = impact(mode, { ...options, side: -1 });
  near(mirror.dist, on.dist, 'contact normal is symmetric');
  console.log(`${mode}: winner yields ${((on.dist - off.dist) * 100).toFixed(1)} cm, then recovers without stun`);
}

function secondImpact(delay, extra) {
  setup('t3', extra);
  const [holder, a, b, d, e] = G.players;
  // 两组都无球，单独检查全场冲撞间隔；不会被低速顶回或第一组球员的个人保护遮住。
  function rush(p, q) {
    Object.assign(p, { x: 0, y: 7 });
    Object.assign(q, { x: K.bdR + 0.012, y: 7, vx: -5 });
    frame();
  }
  assert(holder.hasBall);
  rush(a, d);
  const first = G.bumpT;
  assert(first === G.time && a.stun > 0 && d.stun > 0);
  a.off = d.off = true;
  G.time = first + delay - DT;
  Object.assign(G.fx, { hit: 0, slow: 0 });
  rush(b, e);
  near(Math.hypot(b.x - e.x, b.y - e.y), K.bdR, 'bodies are still solid during the cooldown');
  return { triggered: G.bumpT > first, stun: b.stun, cooldown: K.bdCd };
}
assert(secondImpact(0.60, { l1_bdCd: 0.45 }).triggered, 'previous value would admit the second impact at 0.60 s');
const cooldown = secondImpact(0.88);
near(cooldown.cooldown, 0.90, 'new cooldown value');
assert(!cooldown.triggered && cooldown.stun === 0, 'no new bump before the longer cooldown expires');
assert(secondImpact(0.92).triggered, 'real impact triggers again after cooldown');
console.log('PASS: a second off-ball pair is still solid at 0.88 s and can collide at 0.92 s.');

{
  const options = { speed: 6.1, ratio: 1.16 };
  const line = impact('t3', { ...options, from: 7.22 });
  const crowd = impact('t3', { ...options, crowd: true });
  assert(line.dist > 0.05 && line.phase === 'live', 'the winner can still yield at the sideline without a dead ball');
  near(line.limit, 7.5 - K.lineInset, 'existing sideline assistance bounds the added displacement');
  assert(crowd.gap >= K.bdR - 1e-7, 'a teammate behind the winner is still solid');
  assert(!line.repeats && !crowd.repeats, 'passive movement does not start another hit or stun');
  console.log('PASS: at release strength, extra motion does not leave the court or create a new collision chain.');
}

const strong = impact('2p', { speed: 6.1, ratio: 1.16 });
const medium = impact('2p', { speed: 3.15, ratio: 1.16 });
const light = impact('2p', { speed: 3.15, ratio: 1.47 });
assert(strong.b.force > medium.b.force && medium.b.force > light.b.force && light.b.force > 0);
assert(strong.b.dist > medium.b.dist && medium.b.dist > light.b.dist);
for (const [r, ratio, goal] of [[light, 1.47, 0.50], [medium, 1.16, 0.60]]) {
  const prior = impact('2p', { speed: 3.15, ratio, extra: OFF });
  assert(Math.abs(r.dist - prior.dist - goal) < 0.015, 'actual ground displacement is within 1.5 cm of the target');
}
console.log('Example winner displacement, light / medium / strong (cm):', [light, medium, strong].map(x => (x.b.dist * 100).toFixed(1)).join(' / '));

function parity(mode, extra) {
  const [p, d] = setup(mode, extra);
  Object.assign(p, { x: -K.bdR - 0.012, y: 7, vx: 4.5 });
  Object.assign(d, { x: 0, y: 7 });
  frame();
  assert.equal(G.bumpT, G.time, 'real tie contact');
  const pos = [p.x, d.x], stun = [p.stun, d.stun], guard = [p.bodyGuardUntil, d.bodyGuardUntil];
  const v = [p.vx, d.vx], pose = Boolean(p.bodyBrace?.tie && d.bodyBrace?.tie);
  for (let n = 0; G.time < 10.54; n++) { assert(n < 145); frame(); }
  return { retreat: [pos[0] - p.x, d.x - pos[1]], guard, stun, v, pose };
}
for (const mode of ['2p', 't3', 't5']) {
  const tie = parity(mode), old = parity(mode, OFF), oldWithPose = parity(mode, { l1_bdBraceTieD: 0 });
  assert(tie.pose && oldWithPose.pose);
  assert.deepEqual(tie.stun, old.stun, 'equal collision keeps the existing stun');
  assert.deepEqual(tie.guard, [0, 0], 'a tie does not grant protection');
  tie.retreat.forEach(dist => near(dist, 0.40, `${mode}: both actually give up 40 cm`));
  assert.deepEqual(oldWithPose.v, old.v, 'tie distance 0 restores the original impulse');
}

const crush = impact('2p', { speed: 6.1, ratio: 1.85 });
const crushOff = impact('2p', { speed: 6.1, ratio: 1.85, extra: OFF });
near(crush.dist - crushOff.dist, 0.30, 'decisive winner only yields 30 cm');
assert.deepEqual(crush.initial, crushOff.initial, 'crush leaves the loser result and winner control alone');
const gapWin = impact('2p', { speed: 3.15, ratio: 1.48, extra: { l1_bdBracePow: 1.45 } });
near(gapWin.b.dist, 0.30, 'a very big strength gap also reduces the response to 30 cm');
console.log('PASS: ties yield 40 cm each; decisive wins yield 30 cm without new stun.');

const poseOnly = impact('2p', { speed: 6.1, ratio: 1.16, extra: { l1_bdBraceDist: 0 } });
const footOnly = impact('2p', { speed: 6.1, ratio: 1.16, extra: { l1_bdBracePose: 0 } });
const disabled = impact('2p', { speed: 6.1, ratio: 1.16, extra: OFF });
near(poseOnly.dist, disabled.dist, 'distance knob independent from pose');
near(poseOnly.minLean, strong.minLean, 'no extra pose change from the distance knob');
near(footOnly.minLean, disabled.minLean, 'pose knob does not turn off the displacement');
near(footOnly.dist, strong.dist, 'same displacement without the pose');

{
  // 高速撞赢后，持球者下一步仍能投篮；已有对抗不延迟新输入，也不补回被动作截断的让位。
  const [p, d] = setup('2p');
  p.r.bw += game._qa.bodyPow(d) * 0.17 / 0.55;
  Object.assign(p, { x: -K.bdR - 0.012, y: 7, vx: 5.4, face: 0 });
  Object.assign(d, { x: 0, y: 7 });
  frame();
  assert(p.bodyBrace && !p.stun && p.hasBall);
  Object.assign(d, { x: 2.5, y: 9, vx: 0, vy: 0 });
  Object.assign(G.fx, { hit: 0, slow: 0 });
  frame(p, { a1: true });
  assert.equal(p.action?.type, 'shot');
  assert.equal(p.bodyBrace?.dist, 0);
}

function slowHold(extra) {
  const [p, d] = setup('2p', extra);
  d.r.bw += game._qa.bodyPow(p) * 0.22 / 0.55;
  Object.assign(p, { x: -K.bdR - 0.005, y: 7, vx: 1.6, face: 0 });
  Object.assign(d, { x: 0, y: 7, face: Math.PI });
  frame(p, { mx: 0.25 });
  assert.equal(G.pushT, G.time, 'low speed defensive hold');
  assert(d.bodyBrace && p.vx < 0 && d.stun === 0);
  return d.bodyBrace.dist;
}
const slow = slowHold();
assert(slow < medium.b.dist, 'slower contact has a smaller response');
near(slow, slowHold({ l1_bdBraceDist: 1.2 }), 'lowering the strong grade does not change the low-speed hold');
near(slow / 2, slowHold({ l1_bdBraceSlowD: 0.5 }), 'low-speed hold still responds to its own tuning');

{
  // 背身靠打已触发该拍的原判定，不靠新动作判胜负。
  const [p, d] = setup('2p', { l1_poRnd: 0 });
  Object.assign(p, { x: -K.bdR - 0.005, y: 7, vx: 1.7, face: 0 });
  Object.assign(d, { x: 0, y: 7, face: Math.PI, r: { ...d.r, intD: p.r.post } });
  frame(p, { post: true, mx: 0.24 });
  assert.equal(G.postBumpT, G.time);
  assert(p.bodyBrace && d.bodyBrace && !p.stun && !d.stun);
  assert.equal(p.bodyBrace.dist + d.bodyBrace.dist, 0, 'even backdown keeps the current physical hold');
}

function lay(extra) {
  const [p, d] = setup('2p', { l1_ctThruP: 0, l1_ctThruPM: 0, ...extra });
  Object.assign(p, { x: 0, y: 10, vy: 5, speed: 5, face: Math.PI / 2 });
  Object.assign(d, { x: 0, y: 10.58, face: -Math.PI / 2 });
  assert(game._dbg.startFinish(p, zero(), 'lay'));
  Object.assign(p.action, { skill: null, inSteps: true, run0: 0.8, sx: p.x, sy: p.y, fumbleChecked: true });
  frame();
  assert(p.action.cHit && p.hasBall && p.action.bump > 0, 'paired layup contact settles on the original gather');
  return { brace: [p.bodyBrace, d.bodyBrace], result: JSON.stringify([p.action, p.stun, d.stun, p.x, p.y, d.x, d.y]) };
}
const gathered = lay({}), original = lay(OFF);
assert(gathered.brace.every(b => b && b.dist === 0), 'contest with a scripted gather adds just the pose');
assert.equal(gathered.result, original.result, 'same finish timing, path, control and contest penalty');
console.log('PASS: force progression, draws, clean wins, independent controls, shoot input, low-speed defense, backdown and layup gather.');
