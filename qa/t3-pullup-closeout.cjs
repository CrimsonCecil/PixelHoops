// 横移收招后，换防守方向、持球人与弱侧空位。只断言真实第一动作，不依赖 AI 理由文案。
// node qa/t3-pullup-closeout.cjs [--root <项目目录>]
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const arg = process.argv.indexOf('--root'), root = arg >= 0 ? process.argv[arg + 1] : path.join(__dirname, '..');
const math = Object.create(Math);
let seed = 4869001;
math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const ctx = vm.createContext({ Math: math, performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history','game','b5','team5','team3'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n });

const { game, T3, render } = ctx.PH, { G, t5: A } = game, T = T3.T;
function first(key, scene) {
  T3.stop(); seed = 4869001; game.seed(seed);
  const slots = [key, 'dosunmu', 'kessler', 'white', 'herb', 'bam'].map(arch => ({ arch, role: 'cpu' }));
  T3.start({ slots, target: 11, diff: 1, clock: 24, local: -1, replay: false }); A.checkStep(2);
  Object.assign(G, { phase: 'live', time: 20, off: 0, score: [4, 5] });
  const p = G.players[0], y = render.HOOP.y - 3.75;
  assert.equal(p.arch.key, key);
  // 前三组只改变正前方 2.53 米处的护框人速度，横移者和另外四人不动。
  const spots = [[0,y,3.6,.2], [6.63,9.25], [-5.60,10.8], [-2.2,y-.9], [6.24,9.8], [0,y+2.53]];
  if (scene === 'front') spots[5] = [0,y+2.53,0,-4.2];
  // 同一近身站位只改变来向，单防站定不能等同于迎面飞扑。
  if (scene === 'close' || scene === 'charge') spots[5] = [0,y+1.65,0,scene==='charge'?-4.2:0];
  if (scene === 'sink') spots[5] = [0,y+2.53,0,4.2];
  if (scene === 'side') { spots[3] = [1.76,y+.82,-4.2,-1.9]; spots[5] = [0,y+2.05]; }
  if (scene === 'rim') spots[5] = [-5.12,11.34];
  if (scene === 'wing') { spots[4] = [-3.72,10.83]; spots[5] = [0,y+2.05]; }
  G.players.forEach((q, i) => {
    const [x,y,vx=0,vy=0] = spots[i];
    Object.assign(q, { x,y,vx,vy,speed:Math.hypot(vx,vy),stun:0,cd:0,z:0,vz:0,action:null,hasBall:false });
  });
  Object.assign(G.ball, { state:'loose', holder:-1, dead:false, wasShot:false, x:p.x, y:p.y, z:.9 }); A.pickup(p);
  G.needClear = false; G.shotClock = 15;
  Object.assign(p, { face:Math.PI/2, gotT:18, mvEndT:19.88, lastMoveT:19.51, lastMove:'cross',
    gather:false, dribDead:false, gaUsed:true, catchDribbled:true, stam:88 });
  Object.assign(T, { acquired:p.gotT, nextPass:19.9, nextPick:24, lastPass:null });
  for (let i=0; i<18; i++) {
    T3.tick(1/60, {});
    if (T.pass?.from === p) return T.pass.to.arch.key;
    if (p.action) return ['layup','dunk'].includes(p.action.type) ? 'rim' : p.action.type;
    if (!p.hasBall || G.phase !== 'live') return 'lost';
  }
  return 'held';
}
const cases = { still:'shot', sink:'shot', front:'kessler', side:'kessler', rim:'rim', wing:'dosunmu', close:'shot', charge:'kessler' };
const stars = ['hwalkeke02', 'hroybr01', 'hcrawfja01', 'hwillilo02'];
for (const key of stars) for (const [scene,expected] of Object.entries(cases))
  assert.equal(first(key, scene), expected, key + ' ' + scene);
console.log('3V3 横移急停、防守回扑、空篮与分球通过', stars.length * Object.keys(cases).length);
