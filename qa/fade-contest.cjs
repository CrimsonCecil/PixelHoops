// 后仰跳投受干扰：出手方式的干扰减免乘在未封顶的干扰上，贴身封盖不再被后仰 + 后仰大师压到轻度干扰
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function load(over) {
  let seed = 7;
  const math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const ctx = vm.createContext({ console, Math: math, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  ctx.window = ctx;
  ctx.PH = { input: { endTick() {}, read: () => ({}), read5: () => ({}) } };
  for (const n of ['tune', 'render', 'roster', 'r5', 'game', 'b5', 'team5']) vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
  if (over != null) ctx.PH.TUNE.load({ l1_ctOver: over });
  const gm = ctx.PH.game;
  gm.newGame({ mode: 'cpu', arch0: 'derozan', arch1: 'rodman', target: 9999 });
  return gm;
}
// 德罗赞 5 米中距离出手，罗德曼正面 gap 米处举手（录像 1V1 德罗赞vs罗德曼 11-29 20:55 里的典型站位）
function shot(gm, kind, gap, e) {
  const G = gm.G, [p, d] = G.players, H = { x: 0, y: 12.425 };
  const s = { x: 1.5, y: H.y - 4.8 }, hx = H.x - s.x, hy = H.y - s.y, hl = Math.hypot(hx, hy);
  Object.assign(G, { phase: 'live', needClear: false });
  Object.assign(p, { x: s.x, y: s.y, z: 0, vx: 0, vy: 0, speed: 0, stam: 100, hasBall: true, action: null, stun: 0, face: Math.atan2(hy, hx), hc: 0, tkOn: 0, ib: null });
  Object.assign(d, { x: s.x + hx / hl * gap, y: s.y + hy / hl * gap, z: 0, vx: 0, vy: 0, stam: 100, stun: 0, action: null, stance: true });
  G.ball.state = 'held'; G.ball.holder = 0;
  const inp = Object.assign(gm.t5.zeroInp(), kind === 'fade' ? { mx: -hx / hl, my: -hy / hl } : {});
  gm._dbg.startShot(p, inp, 'a1');
  assert.equal(p.action.v, kind);
  const ci = gm._dbg.contestInfo(p, d, 'shot');
  gm._dbg.releaseShot(p, e, 'shot');
  const I = (G.ball.shot && G.ball.shot.info) || G.lastShot;
  const r = { raw: ci.c, over: ci.u, contest: +I.contest, prob: +I.prob, green: !!I.green };
  G.ball.shot = null; p.action = null; p.ib = null;
  return r;
}
const old = load(1), cur = load();
const tightOld = shot(old, 'fade', 0.84, 0), tight = shot(cur, 'fade', 0.84, 0);
const looseOld = shot(old, 'fade', 1.6, 0), loose = shot(cur, 'fade', 1.6, 0);
const setOld = shot(old, 'set', 0.84, 0), set = shot(cur, 'set', 0.84, 0);
const fmt = r => `contest ${r.contest.toFixed(2)} (raw ${r.raw.toFixed(2)} / ${r.over.toFixed(2)}) prob ${r.prob.toFixed(2)}${r.green ? ' green' : ''}`;
console.log('tight fade  ctOver=1 :', fmt(tightOld));
console.log('tight fade  default  :', fmt(tight));
console.log('loose fade  ctOver=1 :', fmt(looseOld));
console.log('loose fade  default  :', fmt(loose));
console.log('tight set   ctOver=1 :', fmt(setOld));
console.log('tight set   default  :', fmt(set));
assert(tight.green && tightOld.green, 'perfect releases');
assert(tightOld.over > 1.2, 'tight contest overflows 100%');
assert(tightOld.contest < 0.5, 'old: fade + badge pull a smothering contest under the heavy line');
assert(tight.contest >= 0.48, 'tight contest on a fade reaches the heavy line again');
assert(tight.prob <= tightOld.prob - 0.1, 'tight perfect fade loses at least 10 points');
assert(tight.prob > set.prob, 'fade still beats a set shot into the same contest');
assert(Math.abs(loose.contest - looseOld.contest) < 1e-9 && Math.abs(loose.prob - looseOld.prob) < 1e-9, 'contest under 100% unchanged');
assert(Math.abs(set.contest - setOld.contest) < 1e-9 && Math.abs(set.prob - setOld.prob) < 1e-9, 'set shot unchanged');
console.log('fade-contest ok');
