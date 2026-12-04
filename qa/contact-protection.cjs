// 用比赛帧推进冲撞、低速顶回、背打和上篮，验证失利保护只作用于同一个球员。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const { game, T3, TUNE } = load();
const { G, K, t5: A } = game;
const dt = 1 / 60;
const c1 = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const near = (a, b) => assert(Math.abs(a - b) < 1e-8, a + ' != ' + b);

function setup(mode, key = 'curry', opp = 'shaq', cfg = {}) {
  TUNE.load(cfg);
  if (mode === '2p') game.newGame({ mode, arch0: key, arch1: opp, fouls: false });
  if (mode === 't3') T3.start({ slots: [key, 'nash', 'lebron', opp, 'gobert', 'kareem']
    .map(arch => ({ arch, role: 'human' })), replay: false });
  if (mode === 't5') {
    const lineups = [key, 'nash', 'lebron', 'curry', 'lebron', opp, 'gobert', 'kareem', 'shaq', 'jokic'];
    A.begin(lineups.map((arch, i) => {
      const tm = i < 5 ? 0 : 1;
      return Object.assign(A.makePlayer(i, arch, 'p1', game.TEAMS[tm]), { tm });
    }));
  }
  game.seed(7);
  Object.assign(G, { time: 10, intro: null, phase: 'live', needClear: false, fouls: false, off: 0 });
  park();
  Object.assign(G.ball, { state: 'held', holder: 0, dead: false });
  return [G.players[0], ...G.players.filter(p => A.TM(p) === 1)];
}
function place(p, x, y, vx = 0) {
  Object.assign(p, { x, y, z: 0, vx, vy: 0, vz: 0, action: null });
}
function park() {
  G.players.forEach(p => place(p, -6 + (p.id % 5) * 2.5, 2 + Math.floor(p.id / 5) * 9));
  G.players.forEach(p => p.hasBall = p.id === 0);
}
function tick(p, input) {
  const options = q => q === p ? { ...A.zeroInp(), ...input } : A.zeroInp();
  if (G.mode === '2p') game.tick(dt, options);
  else A.step(G.players.map(options), dt);
}
function waitTo(t) {
  for (let n = 0; G.time < t; n++) {
    assert(n < 120, 'simulation clock is running');
    park();
    tick();
  }
}
function rush(p, q, side = 1, y = 6.5, speed = 5.3) {
  place(p, 0, y);
  place(q, side * (K.bdR + 0.015), y, -side * speed);
}

for (const [label, cfg] of [['default', {}], ...(c1 ? [['C1', c1]] : [])]) {
  for (const mode of ['2p', 't3', 't5']) {
    const [p, d, other = d] = setup(mode, 'curry', 'shaq', cfg);
    rush(p, d);
    tick();
    assert(G.bumpT === G.time && p.stun > 0 && p.vx < -1, 'first actual collision still knocks the losing player away');
    assert.equal(d.bodyGuardUntil, 0, 'winner has no new protection');
    const expires = p.bodyGuardUntil, stamp = G.bumpT;
    assert(expires - stamp >= 0.85 && expires - stamp <= 1.2, 'guard is roughly one second long');
    waitTo(expires - 2 * dt);
    assert.equal(p.stun, 0, 'the first hit has already worn off');
    assert(G.time - G.bumpT > K.bdCd, 'the match-wide cooldown is over');
    assert(G.time + dt < expires, 'probe still occurs inside personal protection');
    rush(p, other, -1); // 3V3、5V5 换另一个防守人来撞。
    tick();
    assert.equal(G.bumpT, stamp, 'protected contact does not consume the match-wide collision cooldown');
    assert.equal(p.stun, 0);
    assert.equal(p.vx, 0);
    assert.equal(p.bodyGuardUntil, expires, 'repeated contact does not renew protection');
    near(Math.hypot(p.x - other.x, p.y - other.y), K.bdR);
    assert(other.x < p.x, 'players still block each other and cannot pass through');
    waitTo(expires + dt);
    rush(p, other, -1);
    tick();
    assert(G.bumpT === G.time && p.stun > 0 && p.bodyGuardUntil > expires, 'next loss starts a fresh guard once it has expired');
  }
  console.log('PASS %s: 1V1 / 3V3 / 5V5 first hit, guard vs. a second opponent, solid bodies, expiry.', label);
}

{
  const [p, d, other, third] = setup('t3');
  rush(p, d);
  tick();
  waitTo(p.bodyGuardUntil - 2 * dt);
  const stamp = G.bumpT, teammate = G.players[1];
  rush(p, other);
  rush(teammate, third, 1, 9);
  tick();
  assert.equal(p.stun, 0);
  assert(G.bumpT > stamp && teammate.stun > 0, 'unrelated players can lose a collision in the same frame');
}
{
  const last = (key, cfg) => {
    const [p, d] = setup('2p', key, 'shaq', cfg);
    rush(p, d, 1, 6.5, 4.3);
    tick();
    assert(p.stun > 0);
    return p.bodyGuardUntil ? p.bodyGuardUntil - G.time : 0;
  };
  const curry = last('curry'), jordan = last('jordan');
  assert(jordan > curry + 0.1, 'footwork and strength matter independently of the impact');
  near(last('jordan', { l1_bdGuardVar: 0 }), 1);
  assert.equal(last('curry', { l1_bdGuardT: 0 }), 0);
  const [p, d] = setup('2p', 'curry', 'curry', { l1_bdRnd: 0, l1_bdSpd: 0 });
  rush(p, d);
  tick();
  assert(p.stun > 0 && d.stun > 0 && p.bodyGuardUntil === 0 && d.bodyGuardUntil === 0, 'a draw is not a loss');
}

function press(p, d, post) {
  place(p, 0, 7, 1.7);
  place(d, K.bdR + 0.005, 7);
  p.face = 0;
  d.face = Math.PI;
  tick(p, post ? { post: true, mx: 0.24 } : {});
}
for (const post of [false, true]) {
  const [p, d] = post ? setup('2p', 'shaq', 'curry') : setup('2p');
  const lost = post ? d : p;
  press(p, d, post);
  assert(G.bumpT < 0 && lost.bodyGuardUntil > G.time && lost.stun > 0, 'slow push / post loss starts its own guard');
  const expires = lost.bodyGuardUntil, originalSeal = d.seal;
  waitTo(expires - 0.17);
  const effort = d.stam;
  press(p, d, post);
  assert.equal(lost.stun, 0);
  assert.equal(lost.bodyGuardUntil, expires);
  if (post) { assert.equal(d.vx, 0); assert.equal(d.seal, originalSeal); }
  else assert(p.vx > 0, 'no additional forced recoil');
  assert(d.stam < effort, 'leaning on a defender still costs stamina');
}

// 真正的上篮收球仍有封堵站位，但已受撞的球员不会在这一拍再被挤偏。
function lay(guarded) {
  const [p, d] = setup('2p', 'curry', 'shaq', { l1_ctThruP: 0, l1_ctThruPM: 0 });
  if (guarded) {
    press(p, d, false);
    assert(p.bodyGuardUntil > G.time);
    waitTo(p.bodyGuardUntil - 0.15);
  }
  place(p, 0, 10); place(d, 0, 10.58);
  Object.assign(p, { vy: 5, speed: 5, face: Math.PI / 2, stam: 100 });
  Object.assign(d, { face: -Math.PI / 2, stam: 100 });
  assert(game._dbg.startFinish(p, A.zeroInp(), 'lay'));
  Object.assign(p.action, { skill: null, inSteps: true, run0: 0.8, sx: p.x, sy: p.y, fumbleChecked: true });
  tick();
  assert(p.action.cHit && p.bodyGuardUntil > G.time);
  return [p.action.bump || 0, game.contestInfo(p, d, 'in').c];
}
const [bump, c] = lay(false), [safeBump, safeC] = lay(true);
assert(bump > 0 && safeBump === 0 && c > 0.5 && safeC > 0.5);
console.log('PASS: independent players, ratings and tuning, no draw guard, post and pressure costs, layup defense.');
