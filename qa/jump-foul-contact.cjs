// node qa/jump-foul-contact.cjs [profile.json]
// 拉尼尔在弧顶按投篮键，防守人保持举手或按封盖。用同一随机种子对照远扑、打手和干净封盖。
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

function take(mode, { x = 0, y = 2.1, lead = .12, guard = 'mcdaniels', seed = 87192, drought = 0, fouls = true } = {}) {
  T3.stop(); game.seed(seed);
  if (mode === 3) {
    const slots = ['chazlanier', 'tatum', 'queta', 'edwards', guard, 'gobert'].map(arch => ({ arch, role: 'human' }));
    T3.start({ slots, local: 0, replay: false, target: 999, fouls });
    Object.assign(T3.T, { acquired: 9, nextPick: Infinity, defTeam: 1, switchAt: Infinity });
  } else {
    game.newGame({ mode: '2p', arch0: 'chazlanier', arch1: guard, target: 999, fouls });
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
  let action, hand, ball;
  for (let i = 0; i < 180; i++) {
    if (!G.lastShot && p.action?.type === 'shot') {
      action = p.action;
      const s = PH.dishRig(p), f = PH.dishRig(d), b = [G.ball.x, G.ball.y, G.ball.z];
      const palms = [f.handL, f.handR];
      hand = Math.min(...palms.map(h => pointArm(h, s.elR, s.handR)));
      ball = Math.min(...palms.map(h => Math.hypot(...h.map((v, j) => v - b[j]))));
    }
    if (mode === 1) game.tick(dt, button);
    else T3.tick(dt, Object.fromEntries(G.players.map(q => [q.id, button(q)])));
    if (G.lastShot && (G.ft || G.ball.state !== 'shot')) break;
  }
  assert(action && G.lastShot?.who === p.id && action.pts === 3 && action.v === 'set');
  return { hand, ball, foul: !!action.shootingFoul, by: action.foulDef, defender: d.id, pf: G.stats[d.id].pf || 0,
    trip: G.ft?.total || 0, and: G.ft?.and || 0, points: G.score[0], blocked: !!G.lastShot.blocked,
    contest: G.lastShot.contest, drought: G.foulDrought };
}

for (const mode of [1, 3]) {
  const far = take(mode), dry = take(mode, { seed: 61, drought: 7 });
  assert(far.hand > .65 && far.ball > .65 && far.contest > .3, '远扑真实干扰但没接触');
  assert(!far.foul && !far.trip && !far.pf && far.points === 3, '远扑不送加罚');
  assert(!dry.foul && dry.drought === 7, '无接触不累计罚球荒');

  // 以最终可见手位复现。两套参数里，布克打到前臂，麦克丹尼尔斯能先碰球。
  const strike = { guard: 'booker', x: -.05, y: .9, lead: .10 };
  const touch = take(mode, strike);
  assert(touch.hand < .09 && touch.ball > PH.render.BALL_R + .12, '防守手碰到投篮前臂、没碰球');
  assert(touch.foul && touch.by === touch.defender && touch.pf === 1 && touch.points === 3 &&
    touch.and === 3 && touch.trip === 1 && !touch.blocked, '真实打手保留一次加罚');
  const off = take(mode, { ...strike, fouls: false });
  assert(!off.foul && !off.pf && !off.trip, '关闭犯规时不送罚球');

  const short = take(mode, { x: .58, y: 1 });
  assert(short.ball > PH.render.BALL_R + .12 && !short.blocked && !short.foul, '没够到球或手臂不能判封盖或打手');
  const clean = take(mode, { x: -.25, y: 1.05, lead: .12 });
  assert(clean.ball <= PH.render.BALL_R + .12 && clean.hand > .25, '干净封盖先碰球，未碰投篮前臂');
  assert(clean.blocked && !clean.foul && !clean.pf && !clean.trip, '手先碰球仍可完成干净封盖');
}
const contest = take(1, { lead: 0, seed: 2494568, y: 1.85 });
assert(contest.contest > .2 && !contest.foul && !contest.trip, '一对一原地举手不会隔空犯规');
console.log('PASS 1v1 and 3v3 jump-shot contact, legal block and and-one');
