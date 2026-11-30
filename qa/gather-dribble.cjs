// 合球后推摇杆起步运球（1V1 / 5V5，3V3 见 t3-pass-catch.cjs）：球从手上过渡到第一下运球，不在一帧内从胸前掉到地板
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(names, extra = {}) {
  const listeners = {};
  const ctx = vm.createContext({ navigator: { getGamepads: () => [] }, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {},
    addEventListener: (name, cb) => { listeners[name] = cb; }, ...extra });
  ctx.window = ctx;
  if (!names.includes('input')) ctx.PH = { input: { read: () => ({}), read5: () => ({}), endTick() {} } };
  for (const name of names) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), ctx);
  return { PH: ctx.PH, listeners };
}
function maxStep(b, n, step) {
  let pv = [b.x, b.y, b.z], mx = 0;
  for (let i = 0; i < n; i++) { step(); mx = Math.max(mx, Math.hypot(b.x - pv[0], b.y - pv[1], b.z - pv[2])); pv = [b.x, b.y, b.z]; }
  return mx;
}

{
  const { PH, listeners } = load(['tune', 'render', 'input', 'roster', 'r5', 'game', 'b5', 'team5', 'team3']);
  const gm = PH.game;
  gm.seed(7);
  gm.newGame({ mode: '2p', arch0: 'luka', arch1: 'joe', travel: true });
  gm.t5.checkStep(9);
  const G = gm.G, b = G.ball, p = G.players[0], d = G.players[1];
  Object.assign(G, { phase: 'live', needClear: false, fb: 'simple', off: 0 });
  Object.assign(p, { x: 0, y: 6.8, z: 0, vz: 0, vx: 0, vy: 0, speed: 0, action: null, stun: 0, cd: 0, stam: 100 });
  Object.assign(d, { x: 3, y: 8, off: false, hasBall: false, stun: 30 });
  const step = () => gm.tick(1 / 120);
  for (let i = 0; i < 60; i++) step();
  assert.equal(p.gather, true);
  listeners.keydown({ code: 'KeyW', preventDefault() {} });
  const mx = maxStep(b, 90, step);
  assert.equal(p.gather, false);
  assert(mx < 0.3, `1V1 first dribble after a gather does not drop the ball in one frame (${mx.toFixed(2)} m)`);
}

{
  const { PH } = load(['tune', 'render', 'roster', 'r5', 'game', 'b5', 'team5']);
  const gm = PH.game;
  PH.T5.start({ home: 'LAL', away: 'BOS' });
  const G = gm.G, b = G.ball, p = G.players[0];
  G.phase = 'live'; G.time = 10;
  for (const q of G.players) q.hasBall = false;
  Object.assign(p, { hasBall: true, x: 0, y: 4, action: null, gather: true, dribDead: false, gaT: 0, vx: 0, vy: 0 });
  Object.assign(b, { state: 'held', holder: p.id, dead: false });
  const Z = gm.t5.zeroInp, inp = (o) => G.players.map((q, i) => (i === 0 ? { ...Z(), ...o } : Z()));
  for (let i = 0; i < 40; i++) gm.t5.step(inp({}), 1 / 120);
  const mx = maxStep(b, 90, () => gm.t5.step(inp({ mx: 1 }), 1 / 120));
  assert.equal(p.gather, false);
  assert(mx < 0.3, `5V5 first dribble after a gather does not drop the ball in one frame (${mx.toFixed(2)} m)`);
}
console.log('PASS: 1V1 / 5V5 first dribble after a gather blends from the hands instead of teleporting to the floor.');
