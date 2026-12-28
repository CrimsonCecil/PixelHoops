const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'r5', 'r2k', 'game']) {
  let code = fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8');
  if (name === 'game') code = code.replace('PH.game = {', 'PH.foulQA = { finContact, collide, updateAction }; PH.game = {');
  vm.runInContext(code, ctx, { filename: name + '.js' });
}
const { game: gm, TUNE: tune, foulQA: qa } = ctx.PH;
const { G, _dbg: dbg, t5: t } = gm;
G.vopt.replay = false;
const audio = [];
let bounces = 0;
gm.setAudioSink((...event) => {
  if (event[0] === 'play' && event[1] === 'bounce') bounces++;
  if (event[1] === 'foulWhistle' || (event[0] === 'vo' && event[2].startsWith('foul'))) audio.push(event);
});
function heardFoul(event) {
  assert.deepEqual(audio.splice(0), [['play', 'foulWhistle'], ['vo', 'curry', event, 'pri']]);
  assert.equal(G.banner.text, event === 'foulCharge' ? '进攻犯规' : '防守犯规');
  assert(G.banner.foul, 'the call is tagged for the shared wipe');
}
const dt = 1 / 120;
const set = (key, value) => tune.set('l1_' + key, value);
const tick = (hold = false, step = dt) => gm.tick(step, (p) => ({ ...t.zeroInp(), a1: hold && p.id === G.off }));
function until(test, hold = false, step = dt) {
  for (let i = 0; i < 800 && !test(); i++) tick(hold, step);
  assert(test(), 'simulation did not reach expected state');
}
function duel(o = {}) {
  gm.newGame({ mode: '2p', arch0: 'curry', arch1: 'curry', ...o });
  t.checkStep(9); G.phase = 'live';
  const [p, d] = G.players;
  Object.assign(p, { face: Math.PI / 2, x: 0, y: 7, vx: 0, vy: 0 });
  Object.assign(d, { face: -Math.PI / 2, x: 0, y: 7.4, vx: 0, vy: 0, stance: true });
  Object.assign(d.r, { def: 0.95, intD: 0.95, dcon: 0.5 });
  return [p, d];
}
function releaseJumper(y, made, fouls) {
  const [p, d] = duel({ fouls, glen: 180 });
  p.y = y;
  gm.seed(3);
  // 从辅助手侧起跳，开关犯规共用同一站位，不能在关闭犯规时先击中球。
  // 新封盖手型提前五帧跳会在关哨后挡球。晚两帧从同侧碰辅助手，隔离犯规开关。
  const a = require('./t3-free-throws.cjs').contestedJump(ctx.PH, p, d, { side: -.1, jump: 3 });
  if (G.fouls) assert.equal(a.shotTouches[d.id].side, 'L');
  gm.seed(made ? 9999 : 1730);
  dbg.releaseShot(p, made ? 0 : 1, 'shot');
  assert.equal(G.lastShot.made, made);
  return [p, d];
}
function jumper(y, made, fouls, hold = true) {
  const players = releaseJumper(y, made, fouls);
  until(() => G.ball.state !== 'shot' && (!G.ft || G.phase === 'ft'), hold);
  return players;
}
function freeThrow(green, pause = 0.7, stalled = false) {
  const p = G.players[G.ft.id], phase = G.ft.index;
  // A button held through the whistle must not start a new attempt.
  until(() => G.phaseT === 0, true);
  tick(true);
  assert.equal(p.action, null);
  tick();
  tick(true);
  assert(p.action?.meter && p.action.ft, 'the normal shot button starts the timing meter');
  if (green) until(() => p.action.t + dt >= p.action.ideal - dt / 2, true);
  tick();
  until(() => G.ball.state === 'shot');
  assert.equal(G.ball.shot.kind, 'ft');
  assert.equal(G.ball.shot.made, green);
  if (phase === G.ft.total) {
    until(() => !G.ft);
    return;
  }
  until(() => G.ball.state !== 'shot');
  assert.equal(G.ball.state, 'loose');
  assert(G.ball.dead && !p.hasBall && G.ball.z > 0.13);
  const rimTime = G.time;
  const checkWait = () => {
    assert.equal(G.phase, 'ft');
    assert.equal(G.ft.index, phase);
    assert.equal(G.ball.state, 'loose');
    assert(G.ball.dead && !p.hasBall && p.action === null);
  };
  if (stalled) {
    G.ball.vz = 40;
    while (G.time - rimTime < 1.5 - dt) { checkWait(); tick(true); }
    assert(G.ball.z > 0.13, 'safety timeout is tested with the ball still airborne');
  } else {
    while (G.ball.z > 0.13 && G.time - rimTime < 1.5) { checkWait(); tick(true); }
    assert(G.ball.z <= 0.13, 'the ball reaches the floor before the safety timeout');
  }
  const start = stalled ? rimTime + 1.5 : G.time;
  assert(G.time > rimTime + dt);
  while (G.time < start + pause - dt) { checkWait(); tick(true); }
  until(() => G.ft.index !== phase, true);
  assert(G.time >= start + pause - 1e-9 && G.time <= start + pause + dt * 2);
  assert.equal(G.ft.index, phase + 1);
  assert.equal(G.ball.state, 'held');
  assert(p.hasBall && p.action === null);
}

set('foulJump', 1);
set('foulBlock', 4);
set('foulContestMin', 0);
set('foulRating', 3);
set('ftBase', 0); set('ftRating', 0); set('ftTiming', 1);

const ballPos = () => [G.ball.x, G.ball.y, G.ball.z];
const ballShift = (from) => Math.hypot(...ballPos().map((v, i) => v - from[i]));
function handGap(p) {
  const rig = ctx.PH.rig(p);
  return Math.min(ballShift(rig.handL), ballShift(rig.handR));
}
{
  const [p] = jumper(7, true, true, false);
  heardFoul('foulAndOne');
  const before = bounces;
  const floor = [];
  for (let i = 0; i < 145; i++) {
    tick();
    if (G.ball.z < 0.14) floor.push(i);
  }
  assert.equal(bounces - before, 2);
  assert(floor.length >= 2 && floor.at(-1) - floor[0] > 40, 'both dribbles reach the floor');
  const gathered = ballPos();
  assert(gathered[2] > 0.9 && handGap(p) < 0.16);
  for (let i = 0; i < 240; i++) tick();
  assert.equal(bounces - before, 2, 'the gathered shooter no longer dribbles');
  assert(ballShift(gathered) < 0.04 && handGap(p) < 0.16);
  tick(true);
  assert.equal(p.action.t, 0);
  assert(p.action.meter && p.action.ft, 'shooting starts immediately from the gather');
}
for (const [dribble, low] of [[1, false], [2, false], [1, true], [2, true]]) {
  const [p] = jumper(7, true, true, false);
  heardFoul('foulAndOne');
  const before = bounces;
  until(() => G.ft.prep >= (dribble - 1) * 0.5 && G.ball.z < (low ? 0.4 : 0.85), false, 1 / 60);
  if (dribble === 1) assert(G.phaseT > 0, 'setup has not finished during the first dribble');
  let last = ballPos();
  tick(true, 1 / 60);
  assert.equal(p.action.t, 0);
  assert(p.action.meter && p.action.ft, `shooting starts immediately during dribble ${dribble}`);
  assert(ballShift(last) <= 0.1, 'the shot press does not jump the ball to the hand');
  const c = p.action.ftCatch;
  assert.equal(c.contactT == null, low, 'a reachable ball is caught immediately; a low ball continues its bounce');
  until(() => {
    assert(ballShift(last) <= 0.100001, 'the ball stays continuous throughout the catch');
    last = ballPos();
    const gap = handGap(p);
    if (c.contactT != null) {
      assert(gap < 0.16, `dribble ${dribble} catch at ${p.action.t.toFixed(3)}s: hand gap ${gap.toFixed(3)}m`);
      assert(handGap(G.rec.at(-1).p[p.id]) < 0.16, 'the recorded pose keeps the hand on the ball');
    }
    return c.done;
  }, true, 1 / 60);
  assert.equal(bounces - before, dribble - (low ? 0 : 1), 'only an already-started low bounce can finish before the catch');
}
{
  const [p] = jumper(7, true, true, false);
  heardFoul('foulAndOne');
  p.ctrl = 'cpu';
  const before = bounces;
  until(() => p.action?.ft);
  assert.equal(bounces - before, 2, 'CPU completes two bounces before shooting');
  assert(handGap(p) < 0.16);
  until(() => G.ball.shot?.kind === 'ft');
}
console.log('PASS FT routine: two floor bounces, steady gather, continuous ball and hand contact on either dribble, CPU routine');

jumper(7, true);
assert.equal(G.phase, 'ft');
assert.equal(G.stats[1].pf, 1);
assert.equal(G.stats[0].fga, 1);
assert.equal(G.ft.total, 1);
assert.equal(G.score[0], 2);
heardFoul('foulAndOne');
const gameClock = G.gclock;
freeThrow(true);
assert.equal(G.gclock, gameClock);
assert.equal(G.score[0], 3);
assert.equal(G.stats[0].ftm, 1);
until(() => G.phase === 'check');
assert.equal(G.off, 1, 'made last free throw gives the other player the check-ball');

jumper(4.65, false);
assert.equal(G.phase, 'ft');
assert.equal(G.ft.total, 3);
heardFoul('foulShot');
assert.equal(G.stats[0].fga, 0, 'missed fouled shot does not count as a field goal attempt');
freeThrow(false);
assert.equal(G.phase, 'ft', 'missed intermediate attempt is dead');
set('ftBetween', 0.35);
freeThrow(true, 0.35);
freeThrow(false);
assert.equal(G.score[0], 1);
assert.equal(G.stats[0].fta, 3);
assert.equal(G.phase, 'live');
assert(G.ball.wasShot && !G.ball.dead);
for (let i = 0; i < 600 && G.ball.state === 'loose'; i++) {
  gm.tick(dt, (p) => {
    const mx = G.ball.x - p.x, my = G.ball.y - p.y, distance = Math.hypot(mx, my);
    return { ...t.zeroInp(), mx: mx / Math.max(0.1, distance), my: my / Math.max(0.1, distance) };
  });
}
until(() => G.stats[0].reb + G.stats[1].reb === 1);
assert.equal(G.ball.state, 'held');
assert.deepEqual(audio, [], 'free throws do not repeat the foul call');

jumper(4.65, false);
heardFoul('foulShot');
freeThrow(false, 0.35, true);
console.log('PASS FT pacing: made and missed intermediate throws stay dead until floor contact plus the tuneable pause; airborne timeout recovers');

jumper(7, true, false);
assert.equal(G.phase, 'dead');
assert.equal(G.ft, null);
assert.equal(G.stats[1].pf ?? 0, 0);
assert.deepEqual(audio, [], 'disabling fouls also disables foul audio');

set('foulInside', 1);
for (const kind of ['lay', 'dunk']) {
  const [p, d] = duel();
  Object.assign(p, { x: 0, y: 10, z: 0.3, vy: 5 });
  Object.assign(d, { x: 0, y: 10.35, z: 0, stance: true });
  Object.assign(p.r, { close: 0.99, lay: 0.99, dunk: 0.99 });
  if (kind === 'lay') assert(dbg.startFinish(p, t.zeroInp(), 'lay'));
  else dbg.startDunk(p, dbg.finPlan(p), 'a2', 'one');
  const a = p.action;
  a.inSteps = false;
  gm.seed(1);
  qa.finContact(p, d);
  assert(a.cAir && a.foulContact === d.id && p.action === a, '内线碰撞记录实际接触人');
  gm.seed(7);
  if (kind === 'lay') dbg.releaseShot(p, 0, 'lay');
  else {
    Object.assign(a, { t: a.T * 0.8, sx: p.x, sy: p.y });
    qa.updateAction(p, t.zeroInp(), 0);
  }
  assert(p.z > 0, 'the contact occurs while the shooter is still airborne');
  if (kind === 'dunk') assert.equal(G.phase, 'foul', 'a resolved dunk still waits for its landing');
  assert.equal(gm.replayFlow.foulProgress(G.banner), 1);
  assert.deepEqual(audio, G.lastShot.made ? [['play', 'foulWhistle']] : [], 'only an and-one whistles on airborne contact');
  until(() => p.z === 0 && p.knock === 'fall' && p.knockT >= 0.34);
  assert(G.phase !== 'ft', 'the shooter lands and finishes falling before the cut');
  const land = G.time;
  until(() => G.phase === 'ft');
  assert(G.time - land >= 0.2, 'the camera holds briefly on the completed fall');
  assert.equal(G.ft.total, G.lastShot.made ? 1 : 2);
  heardFoul(G.lastShot.made ? 'foulAndOne' : 'foulShot');
}
console.log('PASS shooting fouls: jumper, layup, dunk, and-one, three-shot miss, FT timing and both possession outcomes');

G.vopt.replay = true;
for (const [y, pts, skip] of [[7, 2, false], [4.65, 3, true]]) {
  const [p] = releaseJumper(y, true, true);
  assert.equal(p.action.foulAt, G.time);
  assert.deepEqual(audio, [['play', 'foulWhistle']], 'the whistle sounds on the foul frame');
  until(() => G.replay);
  const R = G.replay;
  assert.equal(R.q.andOne, pts);
  assert.equal(G.phase, 'foul', 'free throw setup waits for the replay');
  assert(R.fr.at(-1).p.every(p => p.z === 0), 'the replay keeps the landing');
  assert.equal(G.score[0], pts);
  assert.equal(G.stats[1].pf, 1);
  assert(R.fr.some(f => f.t >= R.q.contactAt && f.t < R.q.contactAt + 0.3 && Math.abs(f.p[0].pose.tilt) > 0.25), 'replay contains visible torso recoil');
  assert.deepEqual(audio, [['play', 'foulWhistle']], 'the call waits for the replay without a second whistle');
  const clock = G.gclock;
  until(() => R.view);
  if (skip) R.skip = true;
  for (let i = 0; G.replay && i < 1600; i++) tick();
  assert.equal(G.replay, null);
  assert.equal(G.gclock, clock);
  assert.equal(G.phase, 'ft');
  assert.equal(G.ft.total, 1);
  heardFoul('foulAndOne');
  assert.equal(gm.replayFlow.foulProgress(G.banner), 0);
  tick(true);
  assert.equal(G.players[0].action, null, 'holding shoot across the replay does not start the free throw');
}
G.vopt.replay = false;
console.log('PASS and-ones: one whistle at contact, then two- and three-point highlights and one free throw after finish or skip');

set('ctThruHi', -1); set('ctThruP', 1); set('ctThruQMin', 1);
function chargeTrial(i, edge = 0, fouls, dfr = {}, at = {}) {
  const [p, d] = duel({ fouls });
  Object.assign(p, { y: 10, vy: 5 });
  Object.assign(d, { y: 10.58, stance: false, face: -Math.PI / 2 }, at);
  p.y = (at.y ?? 10.58) - (at.x ? 0.2 : 0.58);
  Object.assign(p.r, { str: 0.55 + edge, lay: 0.55 + edge });
  Object.assign(d.r, { str: 0.55, intD: 0.55, dcon: 0.65, def: 0.65, lat: 0.65, badges: [] }, dfr);
  assert(dbg.startFinish(p, t.zeroInp(), 'lay'));
  p.action.skill = null;
  gm.seed(Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b) >>> 13);
  qa.finContact(p, d);
  if (G.phase !== 'foul') {
    if (!at.x) assert.equal(p.action.thru, 'fall', 'unwhistled contact still performs the existing knockdown');
    return p.action.thru === 'fall' ? false : null;
  }
  assert.equal(G.stats[0].pf, 1);
  assert.equal(G.score[0], 0);
  return true;
}
const rate = (edge, on, dfr, at) => {
  const r = Array.from({ length: 400 }, (_, i) => chargeTrial(i, edge, on, dfr, at)).filter(v => v !== null);
  assert(r.length > 200, 'contact knocks the defender down');
  return r.filter(Boolean).length / r.length;
};
const even = rate(0), edge = rate(0.42);
assert(even >= 0.45 && even <= 0.55, `even rating charge rate ${even}`);
assert(edge < even - 0.08, `dominant attacker charge rate ${edge}`);
assert.equal(rate(0, false), 0);
// 起步后撞倒防守人：力量碾压也照样常被吹，看防守意识和站位
const bully = rate(0, undefined, { str: 0.3 }), smart = rate(0, undefined, { str: 0.3, dcon: 0.95, def: 0.9, lat: 0.9 }), dumb = rate(0, undefined, { str: 0.3, dcon: 0.35, def: 0.4, lat: 0.4 });
assert(bully > 0.4, `strength gap alone barely lowers the charge rate ${bully}`);
assert(smart > bully + 0.12 && dumb < bully - 0.12, `defensive awareness drives the charge rate ${dumb} < ${bully} < ${smart}`);
const turned = rate(0, undefined, {}, { face: 0 }), side = rate(0, undefined, {}, { x: 0.55, y: 10.2 }), ra = rate(0, undefined, {}, { y: 11.6 });
assert(turned < even * 0.45 && turned > 0, `turned defender rarely draws the charge ${turned}`);
assert(side < even * 0.5, `glancing contact off the driving line is rarely a charge ${side}`);
assert.equal(ra, 0, 'no charge inside the restricted area');
const clampsRate = rate(0, undefined, { badges: ['clamps'] });
assert(clampsRate > even + 0.05, `clamps badge draws more charges ${clampsRate}`);

set('foulCharge', 1); set('foulChargeSlope', 0);
set('bdT3', 0); set('bdT2', 0); set('bdT1', 0); set('bdFallV', 0);
set('bdRnd', 0); set('bdSpd', 1);
const [driver, defender] = duel();
Object.assign(driver, { vy: 8, y: 8 });
Object.assign(defender, { y: 8.35 });
gm.seed(7);
qa.collide(driver, defender);
assert.equal(G.phase, 'foul');
assert.equal(defender.knock, 'fall');
assert.equal(gm.replayFlow.foulProgress(G.banner), 1);
until(() => defender.knockT >= 0.34);
assert.equal(G.phase, 'foul', 'the defender finishes falling before the charge wipe');
const chargeLand = G.time;
until(() => G.phase === 'check');
assert(G.time - chargeLand >= 0.2);
assert.equal(G.off, 1);
assert.equal(G.stats[0].tov, 1);
heardFoul('foulCharge');
console.log('PASS foul audio: exactly one whistle and one priority reaction per foul, no repeat on free throws or with fouls off');
console.log(`PASS offensive fouls: ${(even * 100).toFixed(1)}% at even ratings, ${(edge * 100).toFixed(1)}% for dominant attacker; weak defender ${(dumb * 100).toFixed(0)}% / ${(bully * 100).toFixed(0)}% / ${(smart * 100).toFixed(0)}% by awareness, turned ${(turned * 100).toFixed(0)}%, glancing ${(side * 100).toFixed(0)}%, restricted area 0, clamps ${(clampsRate * 100).toFixed(0)}%; live drive charge, no fouls when disabled`);
