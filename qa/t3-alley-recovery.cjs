// 米切尔漏接空接：用末回合掉球时的站位 / 速度，验证手球接触和落地连续性。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const config = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const point = p => [p.x, p.y, p.z];
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
function run({ mirror = 1, dt = 1 / 60, kind = 'jump', key = 'zion', mate = false }) {
  const PH = load(), { game: gm, T3 } = PH, { G, t5: A } = gm;
  if (config) PH.TUNE.load(config);
  gm.seed(41);
  const who = mate ? 1 : 4, keys = ['mitchell', 'mcdaniels', 'clingan', 'white', 'zion', 'kessler']; keys[who] = key;
  T3.start({ local: 1, clock: 24, replay: false, slots: keys.map(arch => ({ arch, role: 'human' })) });
  A.checkStep(2);
  Object.assign(G, { time: 4, off: 0, phase: 'live', chk: null, intro: null, tips: null, needClear: false, shotClock: 19 });
  for (const [i, p] of G.players.entries()) Object.assign(p, { x: (i % 2 ? 6 : -6), y: 2 + i, z: 0, vx: 0, vy: 0, vz: 0,
    speed: 0, off: false, hasBall: false, cd: 0, action: null, prev: {}, gather: false });
  const p = G.players[who], b = G.ball, high = kind === 'jump' || kind === 'miss', dive = kind === 'dive';
  Object.assign(p, { x: mirror * (dive ? -2.1 : -0.045), y: 11.149, vx: high ? mirror * 4.498 : 0, vy: high ? 1.058 : 0,
    speed: high ? 4.62 : 0, face: mirror > 0 ? 0.151 : Math.PI - 0.151 });
  const bx = mirror * (kind === 'miss' ? -2.245 : high || dive ? -0.582 : -0.045);
  A.looseBall({ x: bx, y: high || dive ? 11.575 : p.y, z: high ? 2.994 : 0.13 }, high ? -0.023 * mirror : 0, high ? 0.472 : 0, high ? 0.19 : 0, 0, 'alley');
  b.wasShot = false; T3.T.missedPass = G.players[0];
  let caught, landed, prior = point(b), lastZ = p.z, maxGrip = 0, landV = 0, triedDive = false;
  for (let frame = 0; frame < Math.ceil(1.95 / dt); frame++) {
    const inp = { ...A.zeroInp(), a1: high && frame === 0, a2: dive && frame === 0 };
    const old = { s: b.state, vx: b.vx, vy: b.vy, vz: b.vz };
    T3.tick(dt, { [who]: inp });
    const now = point(b), h = PH.dishRig(p), gap = Math.min(distance(now, h.handL), distance(now, h.handR));
    triedDive ||= p.action?.type === 'dive';
    if (high && !caught && prior[2] > 0.5) {
      // 第一次触球仍须落在原来的弹道上：提前弯向远手即使最后贴球也不合格。
      assert(distance(now, prior.map((x, i) => x + [old.vx, old.vy, old.vz][i] * dt)) < 1e-6);
    }
    if (old.s === 'loose' && b.state === 'held') {
      assert.equal(b.holder, who); assert(gap <= PH.render.BALL_R + 1e-6, '球面确实已到画出来的手');
      caught = { at: G.time, z: p.z }; assert(G.players.filter(q => q.hasBall).length === 1);
    }
    if (p.hasBall && (!landed || G.time - landed <= dt)) maxGrip = Math.max(maxGrip, gap);
    if (lastZ > 0 && p.z === 0) landed = G.time;
    if (p.hasBall && landed && G.time - landed < 0.13) landV = Math.max(landV, distance(now, prior) / dt);
    if (kind === 'miss' && !caught) assert(!G.needClear && !G.stats[0].tov, '扑空不换进攻方、不记失误');
    prior = now; lastZ = p.z;
  }
  if (kind === 'miss') { assert(!caught && b.state === 'loose'); return; }
  assert(caught, kind + ' 可达的球不能一直捡不起来');
  if (kind === 'jump') { assert(caught.z > 0.5 && landed > caught.at); assert(landV < 9, '落地不能从头顶一帧跳至腰下'); }
  if (dive) assert(triedDive, '真正进入过扑球动作');
  assert(maxGrip <= PH.render.BALL_R + 0.002, '接到、收回到落地都有一只手护住球');
  assert.equal(G.stats[0].tov, mate ? 0 : 1); assert.equal(G.needClear, !mate);
  assert(G.stats.every(s => !s.reb && !s.stl && !s.fga), '捡回漏传不是篮板、主动截传或投篮');
  assert.equal(b.holder, who);
  const to = G.players[mate ? 2 : 5]; T3.tick(dt, { [who]: { ...A.zeroInp(), pass: true, passKind: 'chest', to } });
  assert.equal(T3.T.pass?.to, to, '落地后仍可以传球');
}
for (const mirror of [-1, 1]) for (const dt of [1/30, 1/60, 1/120]) for (const kind of ['jump','miss']) run({ mirror, dt, kind });
for (const key of ['zion','wemby','shaq','curry']) { run({ key, kind: 'floor' }); run({ key, kind: 'floor', mate: true, mirror: -1 }); }
run({ kind: 'dive', key: 'rodman' });
// 两人同时伸手；站得再近也不能越过已有的禁抢时间，取走球的瞬间只结算一份球权。
for (const winner of [1, 4]) {
  const PH = load(), T3 = PH.T3, { G, t5: A } = PH.game;
  if (config) PH.TUNE.load(config);
  T3.start({ local: 1, clock: 24, replay: false, slots: ['mitchell','mcdaniels','clingan','white','zion','kessler'].map(arch => ({ arch, role: 'human' })) });
  A.checkStep(2); Object.assign(G, { time: 5, off: 0, phase: 'live', chk: null, intro: null, needClear: false, shotClock: 19 });
  const loser = winner === 1 ? 4 : 1, b = G.ball;
  for (const p of G.players) Object.assign(p, { x: 5, y: 2 + p.id, z: 0, vx: 0, vy: 0, vz: 0, hasBall: false, stun: 0, action: null });
  for (const [i, s] of [[1, -1],[4, 1]]) Object.assign(G.players[i], { x: s * 0.4, y: 9, face: s < 0 ? 0 : Math.PI, noGrabT: i === loser ? 5.9 : 0 });
  A.looseBall({ x: 0, y: 9, z: 0.13 }, 0, 0, 0, 0, 'alley'); T3.T.missedPass = G.players[0];
  let swaps = 0;
  for (let i = 0; i < 80; i++) {
    const prev = b.holder; T3.tick(1 / 60, {});
    if (b.holder !== prev) {
      swaps++; assert.equal(b.holder, winner);
      const rig = PH.dishRig(G.players[winner]); assert(Math.min(...[rig.handL, rig.handR].map(h => distance(h, point(b)))) <= PH.render.BALL_R + 1e-6);
    }
  }
  assert.equal(swaps, 1); assert.equal(G.players.filter(p => p.hasBall).length, 1);
  assert(!G.players[loser].pose.passHands?.loose);
  assert.equal(G.stats[0].tov, winner === 1 ? 0 : 1);
}
console.log('PASS: 3V3 missed alley; both wings and 30/60/120 Hz, untouched flight until palm contact, chest/landing continuity, grounded recovery, dive and possession accounting.');
