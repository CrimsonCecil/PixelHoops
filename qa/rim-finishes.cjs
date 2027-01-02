// 真实终结结算：空中被挡停、空位触筐、左右底线正手姿势、扣篮分档和录像。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
ctx.window = ctx;
for (const n of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'tape', 'team3']) {
  let src = fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8');
  if (n === 'game') src = src.replace('PH.game = {', 'PH.finQA = { updatePlayer, updateBall, dunkTakeoff, d2l, laySide }; PH.game = {');
  vm.runInContext(src, ctx, { filename: n + '.js' });
}
const { game: GM, T3, render: R, finQA: Q } = ctx.PH, G = GM.G, H = R.HOOP, dt = 1 / 60;
const cfg = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const slots = (key) => ['fox', 'rip', 'turner', 'lamelo', key, 'jjj'].map((arch, i) => ({ arch, role: i === 4 ? 'human' : 'cpu' }));
const v0 = () => GM.t5.zeroInp();
function setup(key) {
  T3.start({ slots: slots(key), local: 4, replay: false, target: 99 });
  Object.assign(G, { off: 1, phase: 'live', chk: null, needClear: false, shotClock: 24 });
  G.vopt.replay = false;
  for (const p of G.players) Object.assign(p, { hasBall: p.id === 4, off: p.id !== 4, action: null, stun: 0, z: 0, vx: 0, vy: 0 });
  const p = G.players[4];
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, noPick: 0 });
  return p;
}
function dunk(kind, { stalled = false, heavy = false, alley = false, side = 1, key = 'jgreen' } = {}) {
  const p = setup(key), audio = [];
  GM.introEnd();
  GM.setAudioSink((...event) => audio.push(event));
  const fwd = Math.atan2(1.1, -side * 2.42);
  Object.assign(p, { x: side * 2.42, y: H.y - 1.126, face: fwd, vx: -side * 5.5, vy: 2.5, speed: 6 });
  Object.assign(G.ball, { x: p.x, y: p.y, z: 1.1 });
  G.forceDunk = kind;
  GM._dbg.startDunk(p, GM._dbg.finPlan(p), 'a2', 'side', -side);
  const a = p.action;
  Q.dunkTakeoff(p, a);
  if (alley) a.alley = { grade:'green', team3:true, from:3, ability:.9, quality:1, pressure:0 };
  if (stalled) Object.assign(a, { stall: { x: p.x, y: p.y, dx: side, dy: 0 }, bodyPen: heavy ? 0.5 : 0.3, esc: true });
  GM.seed(17);
  for (let i = 0; i < 100 && !G.lastShot; i++) {
    G.time += dt; Q.updatePlayer(p, v0(), dt);
  }
  assert(G.lastShot, '扣篮完成结算');
  GM.setAudioSink(null);
  return { shot: { ...G.lastShot }, ball: { ...G.ball }, score: G.score[1], p, a, F: G.fx, audio };
}
for (const side of [-1, 1]) {
  const r = dunk('one', { stalled: true, side });
  assert.equal(r.shot.made, false);
  assert.equal(r.shot.prob, 0);
  assert.equal(r.shot.blocked, false);
  assert(r.shot.forcedRim && !r.shot.dropped && G.stats[r.p.id].fga === 1 && G.stats[r.p.id].tov === 0);
  assert(r.ball.state==='shot' && r.ball.vz>0 && r.ball.shot.attempt===r.a);
  assert(r.ball.vx*(H.x-r.ball.x)+r.ball.vy*(H.y-r.ball.y)>0,'左右两侧都向篮筐出手');
  assert(!r.audio.some(([,n])=>['dunkDrop','rim','board','bigblock'].includes(n)));
  assert.equal(r.ball.slam, null);
  assert.equal(r.score, 0);
  assert.equal(r.F.rimImpact, undefined);
  assert(Math.hypot(r.ball.x - H.x, r.ball.y - H.y) > 0.8, '球从真实手位投出');
}
// 已接稳时沿用本次空接出手，不能掉进未接稳的散球流程。
{
  const {shot,p,ball} = dunk('two', {stalled:true,alley:true});
  assert(shot.forcedRim && shot.alley.from===3 && ball.state==='shot' && ball.vz>0);
  assert.equal(G.stats[p.id].alleyFga,1);
  assert.equal(G.stats[p.id].fga,1);
  assert.equal(G.stats[p.id].tov,0);
}
for (const outcome of ['defense', 'offense', 'out']) {
  const { p } = dunk('one', { stalled: true });
  const q = G.players[outcome === 'offense' ? 3 : 0];
  for (let f=0;f<120 && G.ball.state==='shot';f++) {
    G.time += dt; Q.updatePlayer(p,v0(),dt); Q.updateBall(dt);
  }
  assert(G.ball.state==='loose' && G.ball.wasShot);
  G.shotClock = 7.5;
  if (outcome === 'out') {
    Object.assign(G.ball, { x: 7.9, y: H.y, z: 0.14, vx: 0, vy: 0, vz: 0 });
    Q.updateBall(dt);
    assert.equal(G.phase, 'check');
  } else {
    Object.assign(q, { off: false, x: G.ball.x, y: G.ball.y });
    Object.assign(G.ball, { z: 0.22, vx: 0, vy: 0, vz: 0, noPick: 0 });
    Q.updateBall(dt);
    for (let i = 0; i < 60 && G.ball.state === 'loose'; i++) {
      G.time += dt; Q.updatePlayer(q, v0(), dt); Q.updateBall(dt);
    }
    assert.equal(G.ball.holder, q.id);
    assert.equal(G.stats[q.id].reb, 1);
    assert.equal(G.stats[q.id].stl, 0);
    if (outcome === 'offense') assert(G.shotClock>7.5,'进攻篮板回表');
  }
  assert.equal(G.stats[p.id].fga, 1);
  assert.equal(G.stats[p.id].tov, 0);
}
for (const heavy of [false, true]) {
  const { p } = dunk('one', { stalled: true, heavy, key: 'jjj' });
  const audio = [];
  let posed = false, crossedGround = false;
  GM.setAudioSink((...event) => audio.push({ event, z: p.z, knockT: p.knockT }));
  for (let i = 0; i < 150; i++) {
    G.time += dt; Q.updatePlayer(p, v0(), dt);
    if (p.z > 0 && Math.abs(p.pose.tilt) > 0.12) posed = true;
    if (p.z === 0 && p.knock === (heavy ? 'fall' : 'stagger')) crossedGround = true;
  }
  GM.setAudioSink(null);
  assert(posed && crossedGround && !p.knock && p.stun === 0, '空中歪身，按接触强度落地，再恢复控制');
  const hit = audio.filter(x => x.event[1] === 'hardLand' || x.event[2] === 'dunkFall');
  assert.deepEqual(hit.map(x => x.event), heavy ? [['play', 'hardLand'], ['vo', 'jjj', 'dunkFall', undefined]] : []);
  if (heavy) assert(hit.every(x => x.z === 0 && x.knockT >= 0.30), '撑地后才发出摔地声和短句');
}
console.log('PASS: 受阻强投记一次出手，防守篮板或出界不记失误，进攻篮板回表；轻撞踉跄、重撞侧倒和落地配音。');
for (const [variant, tier, key] of [['one', 1, 'jgreen'], ['tomahawk', 2, 'jgreen'], ['windmill', 2, 'carter']]) {
  const v = dunk(variant, { key });
  assert(v.shot.prob > 0.7, variant + ' 空位能触筐');
  assert(v.shot.made && v.score === 2, variant + ' 正常得分');
  assert(!v.audio.some(([, n, ev]) => n === 'dunkDrop' || ev === 'contactEffort'), '空位扣进不播掉球或受力声');
  assert(Math.hypot(v.ball.slam.x - H.x, v.ball.slam.y - H.y) <= 0.23);
  if (!v.a.sigMove && !v.a.long) assert.equal(v.F.rimImpact.tier, tier);
}
console.log('PASS: 杰伦·格林左右空中挡停时不吸进；空位单手、战斧、卡特风车正常触筐得分。');

for (const side of [-1, 1]) {
  const p = setup('rip'), d = G.players[0];
  Object.assign(p, { x: side * 2.75, y: H.y - 1.18, vx: -side * 4, vy: 2.1, speed: 4.5, face: Math.atan2(2.1, -side * 4) });
  Object.assign(d, { x: side * 2.7, y: H.y - 1.62, off: false, action: null });
  G.forceSty = 'glass';
  GM.seed(99);
  assert(GM._dbg.startFinish(p, v0(), 'lay'));
  const a = p.action;
  for (let i = 1; i < 48; i++) {
    GM.seed(i * 7919);
    a.hand = side;
    Q.laySide(p, a, GM._dbg.finPlan(p), d, true);
    assert.notEqual(a.lsv, 'rev', '底线正常换手不再用反手姿势');
  }
  d.off = true;
  let seen = false;
  for (let i = 0; i < 105 && !G.lastShot; i++) {
    G.time += dt; Q.updatePlayer(p, v0(), dt);
    if (!a.inSteps && a.t > a.ideal * 0.88) {
      seen = true;
      assert(Math.abs(p.pose.tilt) < 0.2 && Math.abs(p.pose.yaw) < 0.22, '出手时肩线收正');
      const toward = Math.atan2(H.y - p.y, H.x - p.x);
      assert(Math.cos(toward - p.face - p.pose.yaw) > Math.cos(0.65), '出手时身体面向篮筐');
    }
  }
  assert(seen && G.lastShot?.who === p.id);
}
for (const side of [-1, 1]) {
  const p = setup('rip');
  Object.assign(p, { x: side * 1.8, y: H.y - 0.32, vx: -side * 4, vy: 0.5 });
  assert(GM._dbg.startFinish(p, v0(), 'lay'));
  assert.equal(p.action.v, 'reverse', '真正走反篮路线仍保留');
  for (let i = 0; i < 90 && !G.lastShot; i++) { G.time += dt; Q.updatePlayer(p, { ...v0(), a1: true }, dt); }
  assert(G.lastShot?.who === p.id && p.x * side < H.x * side, '真反篮从篮筐另一侧出手');
  const delta = Math.atan2(H.y - p.y, H.x - p.x) - p.face - p.pose.yaw;
  assert(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) > Math.PI / 5, '绕到另一侧仍有明显的反手转肩');
}
console.log('PASS: 左右底线正常上篮朝筐、换手不借用反手姿势；真反篮仍可触发。');

// 正常按键、正常松开，核查离手的球心而不只看人物中心。
for (const side of [-1, 1]) {
  const p = setup('rip');
  GM.seed(721);
  Object.assign(p, { x: side * 1.8, y: H.y - .32, vx: -side * 4, vy: .5, speed: 4.03 });
  assert(GM._dbg.startFinish(p, v0(), 'lay'));
  const a = p.action;
  for (let f = 0; f < 95 && !G.lastShot; f++) {
    G.time += dt;
    Q.updatePlayer(p, { ...v0(), a1: a.inSteps || a.t + dt < a.ideal }, dt);
  }
  assert.equal(a.v, 'reverse');
  assert(-p.x * side > .44 && -G.ball.x * side > .55, '正常松开时身体过筐，球从远侧离手');
  assert.equal(G.ball.shot?.mk?.ty, 'bank');
}

// 玩家仍可主动走反篮。电脑未拿到可达的过筐路线时，同样的底线位置必须走正手。
function sameSideReverse(side, stalled, ctrl) {
  const p = setup('herro');
  p.ctrl = ctrl;
  // 15:08 录像的希罗：右底线收球前约 (4.871,12.691)，面朝篮筐。
  Object.assign(p, { x: side * (stalled ? 1.8 : 4.871), y: H.y + (stalled ? -0.32 : 0.266),
    vx: -side * (stalled ? 4 : 0.088), vy: stalled ? 0.5 : -0.078, speed: stalled ? 4.03 : 0.12 });
  p.face = Math.atan2(H.y - p.y, H.x - p.x);
  Object.assign(G.ball, { x: p.x - side * 0.438, y: p.y - 0.33, z: 0.315 });
  GM.seed(23);
  assert(GM._dbg.startFinish(p, v0(), 'lay'));
  assert.equal(p.action.v, ctrl === 'cpu' ? 'normal' : 'reverse', '由控制方式和过筐路线决定是否反篮');
  const a = p.action;
  let sameSideT = 0, maxError = 0, errorAtRelease = 0;
  for (let i = 0; i < 105 && !a.released; i++) {
    if (stalled && !a.inSteps) p.vx = p.vy = 0; // 仍在篮筐同侧就被挤停
    G.time += dt; Q.updatePlayer(p, v0(), dt);
    if (!a.inSteps && p.z > 0) {
      const angle = Math.atan2(H.y - p.y, H.x - p.x) - p.face - p.pose.yaw;
      const error = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
      if ((p.x - H.x) * side > 0.35) { sameSideT++; maxError = Math.max(maxError, error); }
      if (a.released) errorAtRelease = error;
    }
  }
  assert(a.released && G.ball.state === 'shot' && sameSideT > 4 && (p.x - H.x) * side > 0.35, '在篮筐同侧完成空中出手');
  assert(maxError < 0.85 && errorAtRelease < 0.65, '同侧没有绕过篮筐，不应转身背筐出手：' + Math.round(errorAtRelease * 180 / Math.PI) + '°');
}
function lastKumingaLayup(side, ctrl) {
  const p = setup('kuminga');
  p.ctrl = ctrl;
  // 17:26 (2)，录像 2:03 的末攻：库明加收球前的位置、速度与体力，另测左右镜像。
  Object.assign(p, { x: side * 4.038, y: 11.836, vx: -side * 2.566, vy: 2.014, speed: Math.hypot(2.566, 2.014),
    face: side > 0 ? 2.523 : Math.PI - 2.523, stam: 97.62 });
  Object.assign(G.ball, { x: side * 3.684, y: 12.481, z: 1.066 });
  GM.seed(23);
  assert(GM._dbg.startFinish(p, v0(), 'lay'));
  assert.equal(p.action.v, ctrl === 'cpu' ? 'normal' : 'reverse');
  const a = p.action, angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let releaseFace, driftedAcross = false, landed = false;
  for (let i = 0; i < 100 && p.action === a; i++) {
    const fromFace = p.face;
    G.time += dt; Q.updatePlayer(p, v0(), dt); Q.updateBall(dt);
    if (!a.released) continue;
    if (releaseFace == null) {
      releaseFace = p.face;
      const toward = Math.atan2(H.y - p.y, H.x - p.x);
      assert((p.x - H.x) * side > 0 && p.z > 0, '仍在篮筐同侧就已出手');
      assert(Math.abs(angle(p.face + p.pose.yaw - toward)) < 0.65, '离手时肩线仍对着篮筐');
    }
    if (p.action === a) {
      assert(Math.abs(angle(p.face - releaseFace)) < 0.08, '离手后过筐的惯性不能翻转身体');
      if ((p.x - H.x) * side < -0.2 && p.z > 0) driftedAcross = true;
      if (p.z <= 0) landed = true;
    } else assert(Math.abs(angle(p.face - fromFace)) < 0.3, '落地接回无球移动时不甩身');
  }
  if (ctrl === 'p1') assert(driftedAcross, '玩家反篮离手后仍然惯性过筐');
  assert(landed && !p.action, '覆盖落地和正常收招');
}
for (const tune of cfg ? [{}, cfg] : [{}]) {
  ctx.PH.TUNE.load(tune);
  for (const side of [-1, 1]) for (const ctrl of ['p1','cpu']) {
    sameSideReverse(side, false, ctrl);
    sameSideReverse(side, true, ctrl);
    lastKumingaLayup(side, ctrl);
  }
}
ctx.PH.TUNE.load({});
console.log('PASS: 希罗、库明加的录像站位及镜像，同侧面筐出手，离手后即使漂过篮筐也不补翻身。');

for (const side of [-1, 1]) {
  const p = setup('kuminga');
  Object.assign(p, { x: side * 4.05, y: H.y - 0.8, vx: -side * 5.5, vy: 1, face: Math.atan2(0.8, -side * 4.05) });
  Object.assign(G.ball, { x: p.x, y: p.y, z: 1.1 });
  GM.seed(10);
  GM._dbg.startDunk(p, GM._dbg.finPlan(p), 'a2');
  assert(Q.d2l(p, p.action, 0.55), '收球时被挡后开始补救上篮');
  const a = p.action;
  assert.equal(a.v, 'normal');
  assert.equal(a.cv, 'dunk2lay');
  assert(a.wp.length > 0, '保留沿底线收球的步伐');
  for (let i = 0; i < 90 && !a.released; i++) {
    G.time += dt; Q.updatePlayer(p, { ...v0(), a2: a.inSteps || a.t < a.ideal }, dt);
    if (!a.inSteps) {
      const toward = Math.atan2(H.y - p.y, H.x - p.x);
      assert((p.x - H.x) * side > 0.35 && Math.cos(toward - p.face - p.pose.yaw) > Math.cos(0.6), '空中一直在同侧面筐');
    }
  }
  assert(a.released && G.ball.state === 'shot' && p.z > 0, '在空中出手');
}
console.log('PASS: 左右底线扣篮在收球时改上篮，保留步伐，在筐同侧全程面筐出手。');

let lastSpring = 0, lastNet = 0;
for (const [name, tier] of [['单手扣篮', 1], ['空接暴扣', 2], ['隔人暴扣', 3]]) {
  const p = setup('jgreen');
  GM.t5.scoreBy(p.id, 2, 'dunk', name);
  const F = G.fx, I = F.rimImpact;
  assert.equal(I.tier, tier);
  const deflect = ctx.PH.rimMotion(I);
  assert(deflect.spring > lastSpring && deflect.net > lastNet);
  lastSpring = deflect.spring; lastNet = deflect.net;
  T3.tick(dt, {});
  assert(G.tape.frames.some(f => f.rimImpact?.tier === tier), '录像收录篮筐回弹');
  assert.equal(G.tape.frames[0].rimImpact.t, Math.round(I.t * 1000) / 1000);
  T3.tick(dt, {});
  assert(G.tape.frames[0].rimImpact.t < I.t, '保存的回弹时间不随现场继续推进');
}
console.log('PASS: 普通、强力、隔扣的回弹分档，并写入动态录像帧。');
