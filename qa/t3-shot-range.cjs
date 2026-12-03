// 3V3 比尔等 12-03 13:34：复原库里后撤落地、比尔还在失去平衡的这一帧（录像 2:31.133）。
// 观察实际出手、向内推进、传球与后撤起手；--ref 可对比旧提交，--profile 传配置的 data。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');
const arg = k => process.argv.includes('--' + k) && process.argv[process.argv.indexOf('--' + k) + 1];
const ref = arg('ref'), n = +(arg('samples') || 24);
let s;
const math = Object.create(Math); math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const ctx = vm.createContext({ Math: math, performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3']) {
  const file = 'js/' + name + '.js', code = ref ? require('node:child_process').execFileSync('git', ['show', ref + ':' + file], { cwd: root, encoding: 'utf8', maxBuffer: 8 << 20 }) : fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInContext(code, ctx, { filename: file });
}
if (arg('profile')) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(arg('profile'), 'utf8')));
function trial(PH, scene, seed) {
  const gm = PH.game, G = gm.G, A = gm.t5, T3 = PH.T3, T = T3.T, dt = 1 / 60;
  const slots = ['beal', 'hopkins', 'mutombo', scene === 'ordinary' ? 'shead' : 'curry', 'niang', 'ighodaro'];
  const human = scene === 'manual' || scene === 'idle', before = scene === 'goodStep' || scene === 'badStep';
  const scan = ['closing', 'leaving', 'lateRead'].includes(scene);
  T3.stop(); gm.seed(seed * 7919 + 13);
  T3.start({ slots: slots.map((arch, i) => ({ arch, role: i === 3 && !human ? 'cpu' : 'human' })), clock: scene === 'noClock' ? 0 : 24, travel: true, replay: false, local: human ? 3 : 0 });
  A.checkStep(2); G.phase = 'live'; G.time = 8;
  const P = G.players, p = P[3], d = P[0];
  const xy = [[-1.086,1.834,0,0,0.218,-2.281], [4.939,11.318,-0.748,0.142,0,0.1], [3.191,7.298,0,0,0,-2.616],
    [-2.496,0.198,0,0.633,0,1.374], [6.887,11.958,0,0,0,0.353], [3.587,6.003,1.858,0.962,0,5.441]];
  P.forEach((q, i) => {
    const [x,y,vx,vy,stun,face] = xy[i];
    Object.assign(q, { x,y,vx,vy,stun,face, speed: Math.hypot(vx, vy), z: 0, vz: 0, cd: 0, action: null, hasBall: false });
  });
  const dist0 = gm.distHoop(p), hx = (A.HOOP.x - p.x) / dist0, hy = (A.HOOP.y - p.y) / dist0;
  // 只平移库里和比尔，不改变相对间距、速度、硬直；其余四人的站位保持不变。
  const shift = before ? dist0 - (scene === 'goodStep' ? 7.5 : 9.8) : ['near', 'ordinary'].includes(scene) ? 4 :
    ['hot', 'cold'].includes(scene) ? dist0 - 10.5 : 0;
  for (const q of [p, d]) { q.x += hx * shift; q.y += hy * shift; }
  if (before) { d.x = p.x + hx; d.y = p.y + hy; d.stun = 0; }
  if (scene === 'help') {
    // 两个协防人封住左右带进的路，弱侧翼空出来，且传球线干净。
    Object.assign(P[1], { x: p.x - 0.15, y: p.y + 1.5, vx: 0, vy: 0 });
    Object.assign(P[2], { x: p.x + 1.35, y: p.y + 1.25, vx: 0, vy: 0 });
    Object.assign(P[4], { x: -6.2, y: 7.7 });
  }
  if (scan) {
    // 右路是比尔，另一名防守人从左侧跑来；只反转协防速度或改变读防球商。
    const v = scene === 'leaving' ? -7 : 7;
    Object.assign(P[1], { x: p.x + 2 * hx - 4.15 * hy, y: p.y + 2 * hy + 4.15 * hx, vx: v * hy, vy: -v * hx });
    Object.assign(P[2], { x: -5, y: 8, vx: 0, vy: 0 });
    p.tendency.iq = scene === 'lateRead' ? 0.15 : 0.95;
  }
  Object.assign(G.ball, { state: 'loose', holder: -1, x: p.x, y: p.y, z: 1, dead: false, wasShot: false });
  A.pickup(p); G.needClear = false; G.score = [12, 9]; G.shotClock = scene === 'late' ? 1 : scene === 'noClock' ? 0 : 20;
  Object.assign(T, { acquired: G.time - 3.9, nextPass: before ? G.time + 0.6 : 0, nextPick: G.time + 4 });
  Object.assign(p, { gather: false, gaUsed: true, dribDead: false, catchDribbled: true, stam: 94.805, gotT: T.acquired,
    lastMove: before ? '' : 'stepback', lastMoveT: before ? -9 : G.time, mvEndT: before ? -9 : G.time });
  if (before) Object.assign(p.ai, { comboAt: G.time, cdx: -hx, cdy: -hy });
  if (scene === 'hot') G.streak[p.id] = gm.K.hcHotN;
  if (scene === 'called') T.shootCall = { h: p, until: G.time + 0.8 };
  const start = gm.distHoop(p), x0 = p.x, y0 = p.y;
  for (let i = 0; i < (before ? 24 : 100); i++) {
    T3.tick(dt, human ? { 3: { ...A.zeroInp(), a1: scene === 'manual' && (!p.action || p.action.t < p.action.ideal) } } : {});
    if (T.pass?.from === p) return T.pass.to === P[4] ? 'wing' : 'pass';
    if (scan && i === 0) return 'keep';   // 快照这一拍是否已经读到，不把后面真堵上才传算成提前看到
    if (before && p.action?.kind === 'stepback') return 'step';
    if (before && Math.hypot(p.x - x0, p.y - y0) > 0.35) return 'replan';
    if (G.lastShot?.who === p.id && G.lastShot.pts === 3) return 'three';
    if (start - gm.distHoop(p) > 0.8) return 'advance';
    if (G.phase !== 'live' || !p.hasBall) return 'lost';
  }
  return 'hold';
}
const result = {};
for (const scene of ['far','near','late','noClock','help','closing','leaving','lateRead','goodStep','badStep','ordinary','hot','cold','manual','idle','called']) {
  const count = result[scene] = {};
  for (let i = 1; i <= n; i++) { s = i; const k = trial(ctx.PH, scene, i); count[k] = (count[k] || 0) + 1; }
}
console.table(result);
if (!process.argv.includes('--report')) {
  const reset = r => (r.advance || 0) + (r.pass || 0) + (r.wing || 0);
  assert(reset(result.far) >= n * 0.9 && reset(result.noClock) >= n * 0.9, '常规或无时限，12.5 米外应推进或分球');
  assert(result.near.three >= n * 0.85 && result.late.three >= n * 0.9, '同样晃开防守，移近四米、或原地只剩一秒都能实际出手');
  assert(result.help.wing >= n * 0.75, '补防封路，传到真正空出的侧翼');
  assert(result.closing.wing >= n * 0.8 && result.leaving.keep >= n * 0.8 && result.lateRead.keep >= n * 0.8, '球商高能提前看出正在封路的协防，反向离开的防守人不算堵');
  assert(result.goodStep.step >= n * 0.8 && !result.badStep.step && (result.badStep.replan || 0) + reset(result.badStep) >= n * 0.8, '预判同样后撤的落点：在射程内能做，会退得太远时仍会移动或出球');
  assert(reset(result.ordinary) >= n * 0.8 && reset(result.cold) >= n * 0.8 && result.hot.three >= n * 0.8, '按球员射程和手感区分相同的出手机会');
  assert.equal(result.manual.three, n); assert.equal(result.idle.hold, n); assert.equal(result.called.three, n);
}
