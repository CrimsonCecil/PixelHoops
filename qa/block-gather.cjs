// 12-26 经理人场次的两种落地：钉板回收、直接抓帽。走比赛步进，检查球心、手和接下来的球权。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => 0.36);
const { game: gm, T3 } = PH, { G, t5: A } = gm;
const point = p => [p.x, p.y, p.z];
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

function court(off, inside, other) {
  T3.stop();
  const slots = ['flagg', 'edgecombe', inside, 'herro', 'mpj', other].map(arch => ({ arch, role: 'human' }));
  T3.start({ slots, local: 2, replay: false });
  Object.assign(G, { time: 50, phase: 'live', intro: null, chk: null, off, needClear: false });
  G.players.forEach((p, i) => Object.assign(p, { x: -5 + i * 2, y: 3, z: 0, action: null, hasBall: false, gather: false }));
  gm.seed(42 * 7919);
  const inputs = G.players.map(() => A.zeroInp());
  return { b: G.ball, inputs, step: dt => T3.tick(dt, inputs) };
}

function land(ctx, p, dt, run) {
  const { b, inputs, step } = ctx;
  let touches = 0, landed = false, prior = point(b);
  // 盖帽特写会停帧；按比赛时间观察，不把停顿重复计作手球接触。
  for (let i = 0, start = G.time; G.time - start < 0.64 && i * dt < 4; i++) {
    const time = G.time;
    const air = !!p.action;
    if (!air && run) inputs[p.id].mx = -1;
    step(dt);
    if (G.time === time) continue;
    assert.equal(b.holder, p.id);
    assert(p.hasBall && b.state === 'held');
    if (air) {
      assert(Math.abs(prior[2] - b.z) < 15 * dt, '球高度突变');
      assert(dist(prior, point(b)) < 22 * dt, '球心瞬移');
      const k = PH.dishRig(p);
      if (Math.min(dist(k.handL, point(b)), dist(k.handR, point(b))) <= PH.render.BALL_R + 0.01) touches++;
      if (!p.action) {
        assert(Math.abs(prior[2] - b.z) < 0.06, '举手持球直切胸前');
        assert(Math.abs(b.z - p.h * 1.08 / 1.95) < 0.09);
        landed = true;
      }
    } else if (run) {
      assert(!p.pose.passHands?.blockHold, '起步后旧手位不能接管运球');
    } else {
      const k = PH.dishRig(p);
      assert(Math.min(dist(k.handL, point(b)), dist(k.handR, point(b))) <= PH.render.BALL_R + 0.01, '站稳后手不能松开');
    }
    prior = point(b);
  }
  assert(landed && touches * dt > 0.05);
  assert.equal(p.gather, !run);
  assert.equal(G.stats[p.id].reb, 0);
  if (!run) {
    const rim = PH.render.HOOP;
    assert(Math.cos(p.face - Math.atan2(rim.y - p.y, rim.x - p.x)) > 0.99, '原地站定后应仍能转回面框');
    const to = G.players[4];
    T3.tick(dt, { [p.id]: { ...A.zeroInp(), pass: true, passKind: 'chest', to } });
    assert.equal(T3.T.pass?.to?.id, to.id, '站定后的胸前传球应正常送出');
  }
}

// 杜伦扣篮被特纳钉板。球弹开期间仍是自由球，禁抢结束后由原有捡球逻辑决定归属。
function pin(dt, run) {
  const ctx = court(0, 'duren', 'turner'), { b, step } = ctx, p = G.players[5];
  Object.assign(p, { x: 0.30, y: 12.077, z: 0.851, vx: -1.432, vy: 0.689, vz: 3.52,
    face: 4.054, sq: 1.24, hand: -1, anim: 'block',
    action: { type: 'block', t: 0.18, rel: 1, bst: 'swat', hitT: 0.18, zmax: 1.32, pinQ: true } });
  Object.assign(p.pose, { aRp: 2.819, aRq: 0.055, aRe: 0.123, lean: -0.023, bob: 0.012, reachR: 1 });
  gm._qa.blockBall(p, G.players[2], { x: 0.234, y: 12.08, z: 3.503 }, 'swat');
  assert(b.pin);
  for (let i = 0; b.state === 'loose' && i * dt < 0.6; i++) {
    assert(!p.pose.passHands?.blockHold);
    step(dt);
  }
  assert.equal(b.holder, p.id);
  assert(p.z > 0.6 && b.z > 2.9);
  land(ctx, p, dt, run);
}

// 触地前的最后几帧才收回反弹球，手和球都要延续到站稳，不能把球留在半空。
function late(dt) {
  const { b, step } = court(0, 'duren', 'turner'), p = G.players[5];
  Object.assign(p, { x: 0.15, y: 11.9, z: 0.16, vz: -3.8, face: 4, anim: 'block',
    action: { type: 'block', t: 0.58, bst: 'swat', hitT: 0.18, zmax: 1.25, rel: 1 } });
  Object.assign(p.pose, { aRp: 3, aRe: 0.06, aRq: 0.13, aLp: 2.7, reachR: 1, reachL: 1 });
  A.looseBall({ x: 0.15, y: 11.7, z: 2.4 }, 0, 0, -1, p.id);
  b.noPick = 0;
  for (let i = 0; i * dt < 0.3; i++) {
    const z = b.z;
    step(dt);
    assert.equal(b.holder, p.id);
    assert(Math.abs(b.z - z) < 13 * dt);
    if (!p.action) {
      const k = PH.dishRig(p);
      assert(Math.min(dist(k.handL, point(b)), dist(k.handR, point(b))) < 0.35, '手不能先跳回胸前');
    }
  }
  assert(!p.action && !p.blockGather && p.gather);
  assert(Math.abs(b.z - p.h * 1.08 / 1.95) < 0.01);
}

// 同站位换人、同一投手改变防守站位。固定命中判定的随机种子，真实地检测手与球接触。
function shot(dt, defender, shooter, away, expected, seed = 42, wing = null) {
  const ctx = court(1, defender, shooter), { b, step } = ctx, p = G.players[2], sh = G.players[5];
  Object.assign(sh, { x: 5.4, y: 7.15, z: 0.74 });
  Object.assign(p, { x: 4.76, y: 7.82, z: 1.28, vz: -0.05, face: -0.77, hand: -1, anim: 'block',
    action: { type: 'block', t: 0.37, zmax: 1.28, rel: 1 } });
  Object.assign(p.pose, { aRp: 3, aRe: 0.05, aRq: 0.05, reachR: 1, reachL: 1 });
  if (wing === 'out') { p.y -= 6.7; sh.y -= 6.7; }
  const [x, y, z] = PH.rig(p).handR;
  p.x -= away;
  gm.seed(seed * 7919);
  if (typeof wing === 'number') {
    // 换防守方或进攻方队友占同一个落点。触球起不再干预球或人。
    Object.assign(G.players[wing], { x: 4.1, y: 5.82 });
    G.shotClock = 9;
  }
  const attempt = { type: 'shot', t: 0.5, V: { blk: 1, name: 'test' } }, info = { who: sh.id, made: true };
  G.lastShot = info;
  Object.assign(b, { state: 'shot', holder: -1, dead: false, wasShot: false, x, y, z, vx: 0, vy: 0, vz: 1,
    shot: { t: 0, T: 1, shooter: sh.id, kind: 'shot', made: true, attempt, info } });
  step(dt);
  assert.equal(p.action.bst, expected);
  assert.equal(G.stats[p.id].blk, expected ? 1 : 0);
  if (expected === 'catch') {
    assert.deepEqual(point(b), [x, y, z], '抓帽不能从实际触球点跳到头顶');
    assert(info.blocked && !info.made);
    assert.equal(G.poss.why, 'block');
    land(ctx, p, dt, true);
    assert.equal(G.stats[p.id].blk, 1);
  } else {
    assert.equal(b.state, expected ? 'loose' : 'shot');
    assert(!p.hasBall && !p.blockGather);
    if (wing == null) return;
    assert(b.wasShot && b.holder === -1 && b.lastTouch === p.id && b.lk.id === sh.id && b.lk.id2 === p.id);
    const start = G.time;
    for (let f = 0; f * dt < 3 && G.phase === 'live' && b.state === 'loose'; f++) {
      assert.equal(G.off, 1);
      assert(G.players.every(q => !q.hasBall));
      step(dt);
    }
    assert(G.time - start > .4 && Math.hypot(b.x - x, b.y - y) > 1.3);
    if (wing === 'out') {
      assert.equal(G.phase, 'check');
      assert.equal(G.off, 1);
      assert.equal(G.stats.reduce((n, r) => n + r.reb + r.stl + r.tov, 0), 0);
      return;
    }
    assert.equal(b.holder, wing);
    assert.equal(G.off, G.players[wing].tm);
    assert.equal(G.stats[wing][wing < 3 ? 'dreb' : 'oreb'], 1);
    assert.equal(G.stats.reduce((n, r) => n + r.reb, 0), 1);
    assert.equal(G.stats.reduce((n, r) => n + r.blk, 0), 1);
    assert.equal(G.stats.reduce((n, r) => n + r.stl + r.tov, 0), 0);
    assert(!G.needClear && Math.abs(G.shotClock - (wing < 3 ? 24 : 14)) <= dt + 1e-6);
  }
}
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  pin(dt, false); pin(dt, true); late(dt);
  // 原来的 42 号种子会直接抓稳，现在先扇飞。172 号种子仍须逐帧验证真抓帽。
  for (const wing of [1, 4, 'out']) shot(dt, 'duren', 'turner', 0, 'swat', 42, wing);
  shot(dt, 'duren', 'herro', 0, 'swat');
  shot(dt, 'duren', 'turner', 0, 'catch', 172);
  shot(dt, 'duren', 'herro', 0, 'catch', 172);
  shot(dt, 'herro', 'turner', 0, 'swat', 172);
  shot(dt, 'herro', 'turner', 0, 'swat');
  shot(dt, 'duren', 'turner', 1, undefined);
}
const chance = gm._qa.catchBlockChance;
for (const kind of ['shot', 'lay', 'dunk']) {
  let prior = 0;
  for (let n = 0; n <= 110; n++) {
    const blk = n / 100, p = chance(blk, 1, kind);
    assert.equal(chance(blk, .6, kind), 0);
    assert(p >= prior && p <= (kind === 'shot' ? .30 : .21));
    if (n < 78) assert.equal(p, 0);
    else if (n <= 100) assert(p > prior);
    prior = p;
  }
}
console.log('PASS 30/60/120 Hz 扇飞后双方争球、回表、钉板回收、直接抓帽、临落地拿球、转身、传球和运球、换防和未触球');
