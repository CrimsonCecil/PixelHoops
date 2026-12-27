// 实际队伍物理 + 手柄抢断键：左右镜像的来球、近球扑空、远球挥手、同队及高球。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
let seed = 1;
const PH = load(pad, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const { game, T3, T5, TUNE } = PH, { G, t5: A, K } = game;
function stage(mode, { side = 1, wide = false, high = false, early = false, late = false, own = false, miss = false, kind = 'chest', rng = 11, hz = 60, defender = 'daniels', natural = false } = {}) {
  const dt = 1 / hz;
  pad.buttons.forEach(b => b.pressed = false); PH.input.endTick();
  TUNE.load(profile);
  if (miss) TUNE.set('l1_stlPassGrip', 0);
  game.seed(rng); seed = rng;
  const M = mode === 't3' ? T3 : T5, T = M.T;
  if (mode === 't3') T3.start({ slots: ['luka','rip','shaq',defender,'gordon','carter'].map(arch => ({ arch, role: 'human' })), local: 3, replay: false, clock: 0 });
  else T5.start({ home: 'LAL', away: 'BOS', human: 1 });
  const d = G.players.find(p => p.tm === 1), [from, to] = G.players.filter(p => p.tm === (own ? 1 : 0) && p !== d);
  if (mode === 't5') T5.setCtl(d);
  Object.assign(G, { time: 10, phase: 'live', off: from.tm, needClear: false, intro: null, bumpT: G.time, pushT: G.time });
  Object.assign(T, { time: 10, phase: 'live', off: from.tm, trans: false, gclock: 150, sclock: 24, nextPick: Infinity });
  G.players.forEach((p, i) => Object.assign(p, { x: i % 2 ? -6 : 6, y: 1 + 2 * i % 10, z: 0, vx: 0, vy: 0, vz: 0,
    speed: 0, action: null, stun: p === d || p === to ? 0 : 2, hasBall: false, cd: 0, stam: 100, face: Math.PI / 2 }));
  const x = side * (wide ? 4.5 : 0.79), y = 6, z = high ? 2.6 : 1.2;
  Object.assign(d, { x: 0, y });
  if (!natural) d.r = { ...d.r, stl: 0.95 };
  Object.assign(from, { x, y: 3 }); Object.assign(to, { x, y: 10 });
  const passAge = mode === 't3' ? (late ? 0.34 : 0.20) : (late ? 0.39 : 0.24);
  const P = { from, to, kind, t: early ? -0.12 : passAge, windup: 0.15, faced: true,
    x, y: 3, z, x0: x, y0: 3, z0: z, tx: x, ty: 10, tz: z, ex: x, ey: 10, ez: z, T: 0.75, duration: 0.75,
    ap: high ? 0.1 : kind === 'lob' ? 0.42 : 0.03, v: 10, er: 0, miss: 0, face0: from.face, error: 0 };
  if (early && mode === 't5') {
    const h = PH.rig(from); P.gather = h.handR; P.handAxis = [0.10, 0, 0];
    from.pose.passHands = { L: h.handL, R: h.handR, follow: 0.1 };
  }
  T[mode === 't3' ? 'pass' : 'ps'] = P;
  Object.assign(G.ball, M.passPoint(P), { state: 'pass', holder: -1, lastTouch: from.id, dead: false, wasShot: false, vx: 0, vy: 9, vz: 0 });
  const tick = (press = false) => {
    pad.buttons[2].pressed = press;
    // Successful steals have extra impact and slow-motion frames. Measure only physics steps.
    const start = G.time;
    for (let guard = 0; guard < hz && G.time === start; guard++) {
      if (mode === 't3') {
        const inp = PH.input.read3(d.hasBall, G.off === d.tm); PH.input.endTick();
        T3.tick(dt, { [d.id]: inp });
      } else T5.tick(dt);
    }
    assert(G.time > start, 'interception simulation must advance');
  };
  return { d, from, to, P, tick, x, y };
}
function attempt(mode, options = {}) {
  const { d, from, P, tick, y } = stage(mode, options);
  let contact = null;
  const original = A.passIntercept;
  A.passIntercept = (p, local, hand) => {
    if (p === d && hand) contact = { hand: hand.slice(), gap: Math.hypot(hand[0] - G.ball.x, hand[1] - G.ball.y, hand[2] - G.ball.z) };
    return original(p, local, hand);
  };
  try {
    tick(true);
    const a = d.action, q = a?.passSteal, first = q && { side: q.side, x: q.aim.x, y: q.aim.y };
    let tilt = 0, travel = 0, frames = 1, newSteal = 0;
    for (; frames < 74 && d.action === a && a; frames++) {
      tick(true);
      if (G.off === from.tm) { tilt = Math.max(tilt, Math.abs(d.pose.tilt)); travel = Math.max(travel, Math.hypot(d.x, d.y - y)); }
    }
    for (let i = 0; i < 7; i++) { tick(true); if (d.action?.type === 'steal' && d.action !== a) newSteal++; }
    return { first, result: q?.result, swipe: !!a?.passSwipe, type: a?.type, frames, travel, tilt, contact, stl: G.stats[d.id].stl, tov: G.stats[from.id].tov, newSteal, attempted: P.activeSteals?.size ?? 0 };
  } finally { A.passIntercept = original; }
}

// 按下时是普通伸手，判定时已经传走或原本就够不着。不能把远处对位的距离加成 1 秒多的锁人。
function emptyReach(mode, ballLeaves) {
  const { d, from, P, tick } = stage(mode, { wide: true });
  const T = mode === 't3' ? T3.T : T5.T, slot = mode === 't3' ? 'pass' : 'ps';
  T[slot] = null; from.hasBall = true; d.opp = d.mark = from;
  Object.assign(G.ball, { state: 'held', holder: from.id, x: from.x, y: from.y, z: 1.1 });
  tick(true);
  const swipe = d.action;
  const label = mode + (ballLeaves ? ' 起手后球离手' : ' 远距离够不到球');
  assert(swipe?.type === 'steal' && !swipe.passSteal && !swipe.passSwipe, label);
  if (ballLeaves) {
    from.hasBall = false; T[slot] = P;
    Object.assign(G.ball, (mode === 't3' ? T3 : T5).passPoint(P), { state: 'pass', holder: -1, lastTouch: from.id });
  }
  let ticks = 1;
  while (ticks < 100 && d.action === swipe) { tick(true); ticks++; }
  assert(swipe.done && d.action !== swipe, label + '：空挥应当收招');
  assert(ticks <= Math.ceil(K.stlT * 60) + 1, label + '：无目标不能延长挥手，实际 ' + ticks + ' 帧');
  for (let i = 0; i < 6; i++) { tick(true); assert(d.action?.type !== 'steal', label + '：按住 X 不会重开'); }
  assert.equal(G.stats[d.id].stl, 0, label);
  assert.equal(G.fx.slow, 0, label);
}
// 回合 105.33 秒，协防人伸手时对位切走，原持球人仍在 1.15 米内。每步走真实输入、碰撞和判定。
function switchedReach(mode, defender, event) {
  const { d, from, to } = stage(mode, { defender, natural:true });
  if (mode === 't3') T3.T.pass = null; else T5.T.ps = null;
  const hold = p => {
    from.hasBall = false;
    Object.assign(p, { x:0, y:7.15, face:-Math.PI/2, hasBall:true, stun:0, gather:true });
    Object.assign(G.ball, { state:'held', holder:p.id, x:0, y:6.9, z:1.1, dead:false });
  };
  hold(from);
  d.opp = event === 'help' ? to : from;
  const step = () => A.step(G.players.map(p => ({ ...A.zeroInp(), a2:p === d })), 1/60);
  step();
  const a = d.action;
  assert.equal(a?.type, 'steal');
  assert.equal(a.targetId, from.id);
  if (event !== 'stay') d.opp = to;
  if (event === 'pass') { from.x = -4; hold(to); }
  if (event === 'far') from.x = 4;
  for (let i = 0; i < 15 && !a.done; i++) step();
  assert(a.done);
  assert.equal(G.stats[to.id].tov, 0, '不能改判给新接球人');
  const result = [!!a.reach, !!a.poked, a.T, G.stats[d.id].stl, G.stats[from.id].tov];
  if (event === 'pass' || event === 'far') assert.deepEqual(result, [false,false,K.stlT,0,0]);
  else assert(a.reach, '原持球人仍在范围内要结算这次伸手');
  return result;
}
for (const mode of ['t3','t5']) {
  for (const defender of mode === 't3' ? ['daniels', 'robwilliams'] : ['team']) {
    const ordinary = switchedReach(mode, defender, 'stay');
    for (const e of ['help', 'switch']) assert.deepEqual(switchedReach(mode, defender, e), ordinary, mode + ' ' + e);
    for (const e of ['pass', 'far']) switchedReach(mode, defender, e);
  }
  for (const side of [-1, 1]) {
    const f = attempt(mode, { side });
    assert(f.first && f.first.side === side && f.first.x * side > 0, mode + ': 选择来球侧的手');
    assert(f.result === 'grab' && f.contact && f.contact.gap <= K.stlPassHand + 1e-8, JSON.stringify(f));
    assert.equal(f.stl, 1); assert.equal(f.tov, 1); assert.equal(f.newSteal, 0);
    console.log(mode + ' ' + (side < 0 ? '左' : '右') + ': 触球时球心距手 ' + f.contact.gap.toFixed(3) + 'm，抢断和失误各记一次');
    const miss = attempt(mode, { side, miss: true });
    assert(miss.first?.side === side && miss.result === 'miss' && miss.stl === 0 && miss.tov === 0, JSON.stringify(miss));
    assert(miss.frames > f.frames + 8 && miss.travel > 0.42 && miss.tilt > 0.3 && miss.newSteal === 0, JSON.stringify(miss));
    console.log(mode + ' ' + (side < 0 ? '左' : '右') + ': 扑空 ' + miss.frames + ' 帧，跨步及补步 ' + miss.travel.toFixed(2) + 'm');
  }
  for (const opts of [{ wide: true }, { high: true }, { early: true }]) {
    const f = attempt(mode, opts);
    assert(f.type === 'steal' && f.swipe && !f.first && !f.stl && f.attempted === 0, mode + ': 远球、过高和未离手只挥手');
  }
  const own = attempt(mode, { own: true });
  assert(!own.first && !own.swipe && !own.attempted, mode + ': 己方传球不能截');
  const late = attempt(mode, { late: true });
  assert(late.first?.side === 1 && late.result === 'miss' && !late.contact && !late.stl && late.travel > 0.6, mode + ': 来球已经掠过，晚按扑空，不吸回传球');
  for (const ballLeaves of [true, false]) emptyReach(mode, ballLeaves);
}
console.log('PASS: 两种团队模式的左右方向、真实手球接触、统计、落空失衡、传出后和超距空挥收招、按住防重复');

// 从实际画出的骨架验收：远端脚支撑到近端脚落地，落地时腿长且膝盖仍有余量；
// 身体随后移过固定的脚印。失衡要看得到补步，得手则要连续收到两手之间。
const delta = (a, b) => a.map((v, i) => v - b[i]);
const length = v => Math.hypot(...v);
const kneeAngle = (hip, knee, foot) => {
  const a = delta(hip, knee), b = delta(foot, knee);
  return Math.acos(Math.max(-1, Math.min(1, a.reduce((s, x, i) => s + x * b[i], 0) / (length(a) * length(b))))) * 180 / Math.PI;
};
function strideAudit(mode, side, hz, miss, defender) {
  const { d, from, tick } = stage(mode, { side, hz, late: miss, defender });
  const sd = side > 0 ? 'R' : 'L', far = side > 0 ? 'L' : 'R', log = [];
  const sample = () => {
    const k = PH.dishRig(d), flip = mode === 't5' && G.off !== from.tm ? -1 : 1;
    const court = v => [flip * v[0], flip * v[1], v[2]];
    const a = d.action?.passSteal, b = [G.ball.x, G.ball.y, G.ball.z];
    const neck = delta(k.head, k.pelvis);
    return { x: flip * d.x, lead: court(k['foot' + sd]), trail: court(k['foot' + far]), angle: kneeAngle(k['hip' + sd], k['knee' + sd], k['foot' + sd]),
      result: a?.result, held: d.hasBall, gap: length(delta(k['hand' + sd], b)), other: length(delta(k['hand' + far], b)),
      lean: Math.atan2(Math.hypot(neck[0], neck[1]), neck[2]), span: length(delta(k.handL, k.handR)) };
  };
  log.push(sample());
  for (let i = 0; i < hz * 0.9; i++) { tick(i === 0); log.push(sample()); }
  const name = [mode, sd, hz, miss ? 'miss' : 'grab', d.arch.key].join('/');
  const start = log[0], lift = log.findIndex(f => f.lead[2] > start.lead[2] + 0.055);
  const land = log.findIndex((f, i) => i > lift && f.lead[2] < start.lead[2] + 0.012);
  assert(lift > 0 && land > lift, name + ': 同侧脚先抬再踩实');
  const mark = log[land], plant = log.slice(land, land + 1 + Math.round(hz * 0.065));
  const peak = Math.max(...log.slice(lift, land + 1).map(f => f.angle));
  assert(peak >= 150 && peak < 178 && (mark.lead[0] - start.lead[0]) * side > 0.49, name + ': 迎球脚向外伸展且没有锁膝');
  assert(log.slice(0, land).every(f => length(delta(f.trail, start.trail)) < 0.035), name + ': 对侧蹬地脚不滑行');
  assert(plant.every(f => length(delta(f.lead, mark.lead)) < 0.045) && side * (plant.at(-1).x - mark.x) > 0.10, name + ': 身体跟进，鞋留在第一个脚印');
  assert(plant.some(f => f.angle < peak - 12), name + ': 着地后屈膝承重');
  assert(log.every(f => f.lean < 0.70 && f.lead[2] > -0.005 && f.trail[2] > -0.005), name + ': 躯干未折叠，脚不穿过地面');
  if (miss) {
    const follow = log.slice(land + 2), braced = follow.find(f => (f.lead[0] - mark.lead[0]) * side > 0.33 && f.lead[2] < start.lead[2] + 0.025);
    assert(braced && side * log.at(-1).x > 0.90 && follow.some(f => f.result === 'miss' && f.span > 1.0), name + ': 扑空后张臂、第二步向外踩住');
  } else {
    const hold = log.findIndex(f => f.held), end = log.findLastIndex(f => f.result === 'grab'); assert(hold > 0 && end > hold);
    assert(log.slice(hold + 1, end + 3).every(f => f.gap < PH.render.BALL_R + 0.04), name + ': 伸手、落地及交回持球姿势时球都在手边');
    assert(log.some(f => f.result === 'grab' && f.gap < 0.16 && f.other < 0.16), name + ': 回收期间两只手合抱球');
  }
  assert(d.pose.laneW == null, name + ': 脚步结束交回普通姿态');
  return peak;
}
const angles = [];
for (const mode of ['t3','t5']) for (const side of [-1, 1]) for (const hz of [60, 120]) {
  angles.push(strideAudit(mode, side, hz, true));
  if (hz === 60) angles.push(strideAudit(mode, side, hz, false));
}
for (const key of ['iverson','yao']) angles.push(strideAudit('t3', 1, 60, true, key));
console.log('PASS 60/120Hz 左右镜像和不同身材：支撑脚落点、膝髋承重、补步和双手收球；同侧膝峰值 ' + Math.min(...angles).toFixed(0) + '–' + Math.max(...angles).toFixed(0) + '°');
for (const side of [-1, 1]) {
  const { d, tick } = stage('t3', { side, late: true, hz: 120 });
  const lead = side > 0 ? 'footR' : 'footL', trail = side > 0 ? 'footL' : 'footR';
  d.speed = 5; d.vx = side * 4;
  let lift = 0, entry;
  for (let i = 0; i < 16; i++) {
    d.runPh = i * Math.PI / 8; PH.gait.run(d, d.pose);
    const height = PH.dishRig(d)[trail][2];
    if (height > lift) { lift = height; entry = { ...d.pose }; }
  }
  d.pose = entry;
  const floor = PH.dishRig(d)[lead][2], poses = [];
  for (let i = 0; i < 32; i++) { tick(i === 0); poses.push(PH.dishRig(d)); }
  assert(lift > floor + 0.15 && poses.some(k => k[trail][2] < floor + 0.015 && k[lead][2] > floor + 0.06));
  assert(poses.every(k => Math.min(k[lead][2], k[trail][2]) < floor + 0.03 && k.pelvis[2] > 0.48), '跑步切入时须先有一脚接地，髋不塌到膝下');
}
console.log('PASS 跑步切入左右截传：摆动脚先收回并落地，再由同侧脚迈出');
