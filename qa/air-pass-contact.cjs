// 「3V3 布克等 12-03 20:45」38.167s 的库里-大本站位：实际推进撞击、散球、落地和球权。
const assert = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60;
let seed = 1;
const P = load(null, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
// 离手后五人场切到接球人，空摇杆也要给出完整轴值。
P.input.read5 = () => ({ lx: 0, ly: 0, rx: 0, ry: 0 });
const { game, T3, T5 } = P, G = game.G, A = game.t5;
const profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '')) : {};
const observe = process.env.PH_DISH_OBSERVE === '1';
const check = (v, msg) => { if (!observe) assert(v, msg); };
function scene({ mode = 't3', n = 7, rating, spill, light = false, space = true, policy = true, ground = false, twice = false } = {}) {
  seed = n; game.seed(n);
  P.TUNE.load(profile);
  if (spill != null) P.TUNE.set('l1_dishSpillP', spill);
  if (light) P.TUNE.set('l1_bdT1', 1);
  const full = mode === 't5', pos = full ? T5.T : T3.T;
  if (full) T5.start({ home: 'LAL', away: 'BOS', human: 0, travel: policy });
  else T3.start({ slots: (twice ? ['wemby', 'jjj', 'klay', 'jgreen', 'curry', 'markkanen'] :
    ['booker', 'jjj', 'bwallace', 'curry', 'lebron', 'shaq']).map(arch => ({ arch, role: 'human' })),
    local: 3, replay: false, clock: 24, travel: policy });
  const p = G.players[full ? 0 : 3], d = G.players[full ? 9 : twice ? 0 : 2], r = G.players[full ? 1 : 4];
  if (full) { T5.setCtl(p, 'manual'); Object.assign(pos, { phase: 'live', sclock: 20, gclock: 220 }); }
  else Object.assign(pos, { nextPick: 99, nextPass: 0 });
  Object.assign(G, { phase: 'live', time: 10, bumpT: -9, pushT: -9, off: p.tm, needClear: false, chk: null, intro: null, shotClock: 20 });
  const z = ground ? 0 : 0.777;
  for (const q of G.players) Object.assign(q, { x: (q.id % 2 ? -1 : 1) * (5.35 + q.id % 3 * 0.55), y: 2 + q.id * 0.75,
    hasBall: q === p, vx: 0, vy: 0, z: 0, vz: 0, stun: 0, action: null, bodyGuardUntil: 0 });
  Object.assign(p, { x: 0.315, y: 9.053, z, vx: -0.482, vy: 4.246, vz: ground ? 0 : 2.7, face: 1.62, action: { type: 'layup', t: 0.23, ideal: 0.42 } });
  Object.assign(d, { x: 0.31, y: 9.95, z: ground ? 0 : 0.886, vx: -0.43, vy: -3.565, vz: ground ? 0 : 3.5 });
  Object.assign(r, { x: -3.43, y: 6.022 });
  if (full) { p.r.bw = 0.82; p.r.str = 0.4; d.r.bw = 1.23; d.r.str = 0.93; }
  if (light) { d.r.bw = p.r.bw; d.r.str = p.r.str; d.h = p.h; }
  if (twice) {
    // 让默认和 C1 两种身体半径都能在第一帧轻碰。
    d.y = 9.90;
    p.vx = 2.8;
    Object.assign(G.players[1], { x: 1.4, y: 9.02, face: Math.PI });
  }
  if (!space) Object.assign(G.players.find(q => q.tm !== p.tm && q !== d), { x: r.x + 0.2, y: r.y + 0.35 });
  if (rating != null) {
    p.r.hnd = rating;
    if (full) p.r5.raw.pac = p.r5.raw.vis = 100 * rating;
    else Object.assign(p.tendency, { accuracy: rating, vision: rating, pass: rating });
  }
  Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, dead: false, wasShot: false, x: 0.1, y: 9.16, z: z + 1.10 });
  const tick = o => full ? T5.tick(dt) : T3.tick(dt, { [p.id]: { ...A.zeroInp(), ...o } });
  if (full) { assert(T5.doPass(p, r, 'chest')); tick(); }
  else tick({ pass: true, to: r });
  return { p, d, r, pos, tick, off: p.tm, mode };
}
function run(f) {
  const { p, off, mode, tick, pos } = f;
  let hit, release, frames = 0;
  for (let i = 0; i < 100; i++) {
    if (p.stun && !hit) hit = p.stunT0;
    if (G.off !== off || G.phase !== 'live') { release = 'travel'; break; }
    if (G.ball.state === 'loose') { release = 'loose'; break; }
    if (G.ball.state === 'pass') { release = 'pass'; break; }
    if (!p.action && p.hasBall && p.z <= 0) { release = 'held'; break; }
    tick(); frames++;
  }
  return { mode, hit, release, z: p.z, frames, tov: G.stats[p.id].tov, passes: pos.cnt.jp || 0 };
}
function catchLive(f, who) {
  const { p, tick } = f;
  const b = G.ball;
  for (const q of G.players) Object.assign(q, { x: q.id % 2 ? -6.3 : 6.3, y: -2 + q.id * 0.6, vx: 0, vy: 0, vz: 0, z: 0, stun: 0, action: null });
  Object.assign(who, { x: 0, y: 7 });
  Object.assign(b, { x: who.x, y: who.y, z: 0.8, vx: 0, vy: 0, vz: 0, noPick: 0 });
  tick();
  return G.stats[p.id].tov;
}
for (const mode of ['t3', 't5']) {
  const travel = scene({ mode, rating: 0.45, spill: 0 }), w = run(travel);
  console.log('Hold:', w);
  check(w.hit && w.release === 'travel' && w.tov === 1 && w.passes === 0, mode + ': 持球落地只吹一次走步');
  check(mode === 't3' ? G.banner?.text === '走步' : travel.pos.cnt.viol === 1 && travel.pos.cnt.tov === 1, mode + ': 判罚和失误正确入账');

  // 原开放站位仍由同样的重撞触发，验证同一个目标确实收到定向传球。
  const elite = scene({ mode, n: 7, rating: 0.98, spill: 1 }), saved = run(elite);
  const flight = mode === 't3' ? elite.pos.pass : elite.pos.ps;
  console.log('Recovered:', saved);
  check(saved.hit >= 0.4 && saved.release === 'pass' && saved.z > 0 && saved.passes === 1 &&
    !saved.tov && flight.from === elite.p && flight.to === elite.r, mode + ': 传控高手受重撞后仍能向原队友传出');
  for (let n = 0; n < 60 && G.ball.state === 'pass'; n++) elite.tick();
  check(Number.isFinite(elite.r.x + elite.r.y) && elite.r.hasBall && !G.stats[elite.p.id].tov, mode + ': 受撞后队友接稳');
  const cutoff = scene({ mode, n: 7, rating: 0.98, spill: 1 });
  const a = cutoff.p.action;
  for (let n = 0; n < 30 && a.releaseAt - a.t > dt; n++) cutoff.tick();
  check(a.recovery === 'pass' && a.releaseAt > a.t && a.releaseAt - a.t <= dt, mode + ': 已稳住、尚差一帧离手');
  G.shotClock = (a.releaseAt - a.t) / 2;
  cutoff.tick();
  check(!a.released && !cutoff.pos.cnt.jp && G.stats[cutoff.p.id].tov === 1, mode + ': 帧内先响计时器只记一次违例');

  const sealed = scene({ mode, n: 7, rating: 0.98, spill: 0 });
  const act = sealed.p.action;
  for (let n = 0; n < 5 && !act.recovery; n++) sealed.tick();
  check(act.recovery === 'pass', mode + ': 最初有安全线路');
  const guard = G.players.find(q => q.tm !== sealed.off && q !== sealed.d);
  Object.assign(guard, { x: sealed.r.x + .2, y: sealed.r.y + .35 });
  // 撞击会短暂停帧，等到下一个实际推进的动作帧再检查。
  const last = act.t;
  for (let i = 0; i < 10 && act.t === last; i++) sealed.tick();
  check(act.t > last && act.recovery === 'hold', mode + ': 接应人被封立即丢失线路');
  Object.assign(guard, { x: 6, y: 2 });
  const stopped = run(sealed);
  check(stopped.release === 'travel' && stopped.tov === 1 && !stopped.passes, mode + ': 失线后不能反复重试');

  // 同样的满级传控、撞击和种子，封住传线才能检验失衡抛球与后续球权。
  let f, kick;
  for (const n of [7, 8, 9, 10, 11]) {
    f = scene({ mode, n, rating: 0.98, spill: 1, space: false }); kick = run(f);
    if (kick.release === 'loose') break;
  }
  console.log('Spill:', kick);
  check(kick.hit && kick.release === 'loose' && kick.z > 0 && kick.tov === 0 && kick.passes === 0, mode + ': 球在着地前离手，未预先记失误');
  check(!G.ball.wasShot && G.ball.holder === -1 && G.ball.lastTouch === f.p.id && G.ball.dishFrom === f.p.id, mode + ': 确实是活球');
  if (kick.release === 'loose') {
    check(catchLive(f, f.d) === 1 && f.d.hasBall && G.stats[f.d.id].stl === 0, mode + ': 对手捡到记一次失误，不加抢断');
    check(mode !== 't5' || f.pos.cnt.tov === 1, '5V5 也只按球权丢失记一次全队失误');
  }
  f = scene({ mode, rating: 0.45, spill: 0, policy: false }); kick = run(f);
  check(kick.release === 'loose' && G.off === f.off, mode + ': 关闭走步规则时不响哨，改为让球离手');
}
{
  const f = scene({ rating: 0.98, light: true, spill: 0 }), o = run(f);
  console.log('Light contact:', o);
  check(o.hit && o.release === 'pass' && o.passes === 1 && T3.T.pass.to === f.r && o.tov === 0, '轻撞时有安全线路，高手还能传给原定队友');
}
{
  const f = scene({ rating: 0.95, spill: 1, ground: true }), o = run(f);
  check(o.release === 'held' && !o.tov, '起跳前被打断正常持球，不判起跳落地');
}
for (const who of ['receiving team', 'self']) {
  let f, o;
  for (const n of [7, 8, 9, 10]) {
    f = scene({ n, rating: 0.98, spill: 1, space: false }); o = run(f); if (o.release === 'loose') break;
  }
  if (o.release !== 'loose') { check(false, '场景需先抛成活球'); continue; }
  if (who === 'self') {
    check(catchLive(f, f.p) === 1 && G.off !== f.off && G.phase === 'check', '抛球者先捡触发走步');
  } else {
    check(catchLive(f, f.r) === 0 && G.off === f.off && f.r.hasBall && !G.ball.dishFrom, '同队捡回不记失误，结束这次散球');
  }
}
{
  // 同一送球动作先遭轻碰，再被第二名防守人顶回。不能沿用第一次的零偏差。
  const f = scene({ twice: true, n: 87126 }), a = f.p.action;
  check(a.bump && a.bump.t <= game.K.bdK1T && a.recovery === 'pass', '应先遇到轻碰');
  const first = a.balanceError, target = a.targetId;
  const o = run(f);
  check(a.bump.t >= game.K.bdK2T && a.balanceError > first && o.release === 'pass' &&
    o.passes === 1 && T3.T.pass.to.id === target && !o.tov, '二次受撞沿用同一目标，收紧控球把握，只离手一次');
}
const rates = [0.45, 0.94].map(rating => {
  let toss = 0;
  for (let n = 1; n <= 60; n++) if (run(scene({ n, rating, space: false })).release === 'loose') toss++;
  return toss;
});
console.log('Same contact, 60 seeds: loose releases at lower / higher handling and passing =', rates);
check(rates[0] + 12 < rates[1], '同样撞击下，传控能力更高应更常在落地前抛掉');
if (!observe) console.log('PASS: air pass interrupted by real body contact, recovery, loose-ball pickup, and travelling in 3V3 / 5V5.');
