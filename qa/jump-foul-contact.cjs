// node qa/jump-foul-contact.cjs [profile.json]
// 弧顶按投篮键，防守人保持举手或按封盖。用同一随机种子对照远扑、打手和干净封盖。
'use strict';
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load();
if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8')));
const { game, T3 } = PH, { G, t5: A } = game, dt = 1 / 60;

function pointArm(h, a, b) {
  const v = b.map((x, i) => x - a[i]), w = h.map((x, i) => x - a[i]);
  const dot = (x, y) => x.reduce((s, n, i) => s + n * y[i], 0);
  const t = Math.max(0, Math.min(1, dot(w, v) / (dot(v, v) || 1)));
  return Math.hypot(...w.map((x, i) => x - v[i] * t));
}

function take(mode, { x = 0, y = 2.1, lead = .12, guard = 'mcdaniels', shooter = 'chazlanier', seed = 87192, drought = 0, fouls = true } = {}) {
  T3.stop(); game.seed(seed);
  if (mode === 3) {
    const slots = [shooter, 'tatum', 'queta', 'edwards', guard, 'gobert'].map(arch => ({ arch, role: 'human' }));
    T3.start({ slots, local: 0, replay: false, target: 999, fouls });
    Object.assign(T3.T, { acquired: 9, nextPick: Infinity, defTeam: 1, switchAt: Infinity });
  } else {
    game.newGame({ mode: '2p', arch0: shooter, arch1: guard, target: 999, fouls });
    A.checkStep(9);
  }
  const p = G.players[0], d = G.players[mode === 3 ? 4 : 1];
  Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, shotClock: 18,
    clearOk: null, tape: null, chk: null, illId: -1, foulDrought: drought });
  G.vopt.replay = false;
  for (const q of G.players) Object.assign(q, { x: q.id % 2 ? 6 : -6, y: 3 + 2 * Math.floor(q.id / 2),
    hasBall: q === p, stam: 100, action: null, vx: 0, vy: 0, vz: 0, z: 0, speed: 0, stun: 0, cd: 0, stance: false });
  Object.assign(p, { x: 0, y: A.HOOP.y - 7.1, face: Math.PI / 2, gotT: 8 });
  Object.assign(d, { x, y: p.y + y, face: Math.atan2(-y, -x), stance: true });
  Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, x: 0, y: p.y, z: 1.05, dead: false });
  const button = q => {
    const o = A.zeroInp(), a = p.action;
    if (q === p) o.a1 = !a || !a.released && a.t + 1.5 * dt < a.ideal;
    if (q === d) { o.a1 = !!a && !a.released && a.ideal - a.t < lead; o.a3 = !o.a1; }
    return o;
  };
  // 分别测量最后持球帧与本次松键。两者之间仍在蹬地、伸臂，也可能刚好被盖。
  function gaps(s, b) {
    const f = PH.dishRig(d), palms = [f.handL, f.handR];
    return { hand: Math.min(...palms.map(h => pointArm(h, s.elR, s.handR))),
      ball: Math.min(...palms.map(h => Math.hypot(...h.map((v, j) => v - b[j])))) };
  }
  let action, hand, ball, release;
  for (let i = 0; i < 180; i++) {
    if (!G.lastShot && p.action?.type === 'shot') {
      if (!action) {
        action = p.action;
        let old = action.released;
        Object.defineProperty(action, 'released', { configurable: true, get() { return old; }, set(v) {
          if (v && !old) {
            const s = PH.dishRig(p);
            release = gaps(s, s.handR.map((x,i) => .86*x + .14*s.handL[i] + (i === 2 ? .12 : 0)));
          }
          old = v;
        } });
      }
      ({ hand, ball } = gaps(PH.dishRig(p), [G.ball.x, G.ball.y, G.ball.z]));
    }
    if (mode === 1) game.tick(dt, button);
    else T3.tick(dt, Object.fromEntries(G.players.map(q => [q.id, button(q)])));
    if (G.lastShot && (G.ft || G.ball.state !== 'shot')) break;
  }
  assert(action && G.lastShot?.who === p.id && action.pts === 3 && action.v === 'set');
  assert(!action.lefty, '此组量右侧投篮前臂');
  const st = G.stats[p.id];
  return { hand, ball, release, foul: !!action.shootingFoul, by: action.foulDef, defender: d.id, pf: G.stats[d.id].pf || 0,
    first: action.shotTouches?.[d.id], attempts: [st.fga, st.tpa, st.fg, st.tp], blocks: G.stats[d.id].blk,
    last: G.ball.lastTouch, holder: G.ball.holder, dead: G.ball.dead, phase: G.phase, free: G.ft?.id,
    trip: G.ft?.total || 0, and: G.ft?.and || 0, points: G.score[0], blocked: !!G.lastShot.blocked,
    contest: G.lastShot.contest, drought: G.foulDrought };
}

function madeThree(r, andOne) {
  assert.deepEqual(r.attempts, [1,1,1,1]);
  assert(r.dead && r.holder === -1 && r.last === 0 && !r.blocks && !r.blocked && r.points === 3);
  if (andOne) {
    assert(r.first?.side === 'R' && !r.first.ball && r.foul && r.by === r.defender && r.pf === 1);
    assert(r.phase === 'foul' && r.free === 0 && r.and === 3 && r.trip === 1, '投手获得一次加罚');
  } else {
    assert(!r.first && !r.foul && !r.pf && !r.trip && r.phase === 'dead', '无接触三分入账');
    // 继续走到发球，不从最后触球人猜下一回合的球权。
    for (let i=0; i<600 && G.phase==='dead'; i++) {
      if (G.mode==='t3') T3.tick(dt,{}); else game.tick(dt,A.zeroInp);
    }
    assert(G.phase === 'check' && G.off === 1, '正常三分后换防守方发球');
  }
}

for (const mode of [1, 3]) {
  const far = take(mode), dry = take(mode, { seed: 61, drought: 7 });
  assert(far.hand > .65 && far.ball > .65 && far.contest > .3, '远扑真实干扰但没接触');
  assert(!far.foul && !far.trip && !far.pf && far.points === 3, '远扑不送加罚');
  assert(!dry.foul && dry.drought === 7, '无接触不累计罚球荒');

  // 保留拉尼尔原回合。新举球线下原站位已不是深打手。C1 的 3V3 仍在手掌接触半径内擦到右臂。
  const oldStrike = { guard: 'booker', x: -.05, y: .9, lead: .10 };
  const edge = take(mode, oldStrike);
  assert(edge.ball > .35 && edge.hand > .11 && edge.hand < .16);
  const graze = edge.hand <= .126; // armOverlap 的手掌半径，只用于复核原站位的边缘接触
  if (!process.argv[2]) assert(!graze, '默认参数下两种模式均未碰到前臂');
  if (game.K.shotJump === .15 && game.K.foulJump === .08)
    assert.equal(graze, mode === 3, 'C1 只有 3V3 擦到前臂');
  madeThree(edge, graze);
  const oldOff = take(mode, { ...oldStrike, fouls:false });
  assert(!oldOff.foul && !oldOff.pf && !oldOff.trip);

  // 布克站位、按键和随机种子不变。换成欧文的个人包，右前臂确实进入深接触范围。
  const original = { ...oldStrike, shooter: 'kyrie' };
  const grazeArm = take(mode, original);
  assert(grazeArm.hand < .126 && grazeArm.release.hand < .126 && grazeArm.ball > PH.render.BALL_R + .12);
  madeThree(grazeArm, true);
  // 保留深打手阈值。向投篮侧横移六厘米，持球末帧和松键瞬间都要在九厘米内。
  const strike = { ...original, x: -.11 };
  const touch = take(mode, strike);
  for (const f of [touch, touch.release])
    assert(f.hand < .09 && f.ball > PH.render.BALL_R + .12, '防守手碰到投篮前臂、没碰球');
  madeThree(touch, true);
  for (const pos of [original, strike]) {
    const off = take(mode, { ...pos, fouls: false });
    assert(!off.foul && !off.pf && !off.trip, '关闭犯规时不送罚球');
  }

  const short = take(mode, { x: .58, y: 1 });
  assert(short.ball > PH.render.BALL_R + .12 && !short.blocked && !short.foul, '没够到球或手臂不能判封盖或打手');
  const oldBlock = { x: -.25, y: 1.05, lead: .12 };
  function cleanBlock(clean) {
    assert(clean.release.ball <= PH.render.BALL_R + .12 && clean.release.hand > .126);
    assert(clean.blocked && !clean.foul && !clean.pf && !clean.trip, '手先碰球仍可完成干净封盖');
    assert(clean.first?.ball && clean.blocks === 1 && !clean.points && clean.last === clean.defender);
    assert(!clean.dead && clean.phase === 'live' && clean.holder === -1, '封盖后活球待争抢');
    assert.deepEqual(clean.attempts, [1,1,0,0]);
  }
  // 原 1.05 米边界在松手帧跨过碰撞半径，分别锁定两种模式和两套参数的实际结果。
  const boundary = take(mode, oldBlock);
  assert(boundary.ball > PH.render.BALL_R + .12, '最后持球帧还没碰球');
  const hit = boundary.release.ball <= PH.render.BALL_R + .12;
  if (!process.argv[2]) assert.equal(hit, mode === 1);
  if (game.K.shotJump === .15 && game.K.foulJump === .08) assert.equal(hit, mode === 3);
  if (hit) cleanBlock(boundary); else madeThree(boundary, false);
  cleanBlock(take(mode, { ...oldBlock, y: .95 }));
  const miss = take(mode, { ...oldBlock, y: 1.15 });
  for (const f of [miss, miss.release])
    assert(f.ball > .30 && f.hand > .31, '出手前后既未碰球也没碰手臂');
  madeThree(miss, false);
  const clean = take(mode, { ...oldBlock, x: -.27, y: 1 });
  assert(clean.ball <= PH.render.BALL_R + .12 && clean.hand > .25, '干净封盖先碰球，未碰投篮前臂');
  cleanBlock(clean);
  const gaps = r => [r.hand.toFixed(4),r.ball.toFixed(4)];
  console.log(mode+'v'+mode, '前臂 / 球心距离 (m)', {
    oldStrike:gaps(edge), strike:gaps(touch), boundary:gaps(boundary.release), miss:gaps(miss), block:gaps(clean)
  });
}
const contest = take(1, { lead: 0, seed: 2494568, y: 1.85 });
assert(contest.contest > .2 && !contest.foul && !contest.trip, '一对一原地举手不会隔空犯规');
console.log('PASS 1v1 and 3v3 jump-shot contact, legal block and and-one');
