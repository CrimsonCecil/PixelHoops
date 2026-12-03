// 实际队伍物理 + 手柄抢断键：左右镜像的来球、近球扑空、远球挥手、同队及高球。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60, profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
let seed = 1;
const PH = load(pad, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const { game, T3, T5, TUNE } = PH, { G, t5: A, K } = game;
function stage(mode, { side = 1, wide = false, high = false, early = false, late = false, own = false, miss = false, kind = 'chest', rng = 11 } = {}) {
  pad.buttons.forEach(b => b.pressed = false); PH.input.endTick();
  TUNE.load(profile);
  if (miss) TUNE.set('l1_stlPassGrip', 0);
  game.seed(rng); seed = rng;
  const M = mode === 't3' ? T3 : T5, T = M.T;
  if (mode === 't3') T3.start({ slots: ['luka','rip','shaq','daniels','gordon','carter'].map(arch => ({ arch, role: 'human' })), local: 3, replay: false, clock: 0 });
  else T5.start({ home: 'LAL', away: 'BOS', human: 1 });
  const d = G.players.find(p => p.tm === 1), [from, to] = G.players.filter(p => p.tm === (own ? 1 : 0) && p !== d);
  if (mode === 't5') T5.setCtl(d);
  Object.assign(G, { time: 10, phase: 'live', off: from.tm, needClear: false, intro: null, bumpT: G.time, pushT: G.time });
  Object.assign(T, { time: 10, phase: 'live', off: from.tm, trans: false, gclock: 150, sclock: 24, nextPick: Infinity });
  G.players.forEach((p, i) => Object.assign(p, { x: i % 2 ? -6 : 6, y: 1 + 2 * i % 10, z: 0, vx: 0, vy: 0, vz: 0,
    speed: 0, action: null, stun: p === d || p === to ? 0 : 2, hasBall: false, cd: 0, stam: 100, face: Math.PI / 2 }));
  const x = side * (wide ? 4.5 : 0.79), y = 6, z = high ? 2.6 : 1.2;
  Object.assign(d, { x: 0, y, r: { ...d.r, stl: 0.95 } });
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
    if (mode === 't3') {
      const inp = PH.input.read3(d.hasBall, G.off === d.tm); PH.input.endTick();
      T3.tick(dt, { [d.id]: inp });
    } else T5.tick(dt);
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
for (const mode of ['t3','t5']) {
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
}
console.log('PASS: 两种团队模式的左右方向、真实手球接触、统计、落空失衡、普通挥手与按键防重复');
