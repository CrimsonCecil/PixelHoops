// 12-03 20:33「布克等」录像：重建 31.27 秒贴防、18.10 秒底角过人后的六人站位和速度。
// 录像没有保存 CPU 的模式/随机数。固定为三分猎手，分别测试补防到位与留在弱侧的决策。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const arg = k => process.argv.includes('--' + k) && process.argv[process.argv.indexOf('--' + k) + 1];
const root = arg('root') || path.join(__dirname, '..'), count = +(arg('samples') || 24);
let seed; const math = Object.create(Math);
math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const ctx = vm.createContext({ Math: math, performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
for (const n of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n });
if (arg('profile')) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(arg('profile'), 'utf8')));
const { game: gm, T3 } = ctx.PH, A = gm.t5, G = gm.G, T = T3.T;
const pressure = [[-4.586,7.867,-0.742,1.392],[1.874,7.001,4.485,0.729],[5.677,10.667,1.21,4.698],
  [-5.185,6.759,0,0],[2.862,5.812,4.538,0.743],[6.653,10.64,1.155,4.522]];
const corner = [[-6.626,11.306,0,0],[-3.156,9.189,5.491,2.848],[-0.139,12.234,-6.448,0.622],
  [-4.584,12.106,-0.307,-1.313],[-5.781,7.16,0,0],[2.383,11.263,0,0]];
function trial(scene, i) {
  seed = i * 7919; T3.stop(); gm.seed(seed);
  const human = scene === 'manual', press = ['pressure','beat','tired'].includes(scene);
  const slots = ['booker','jjj','bwallace','curry','lebron','shaq'].map((arch, j) => ({ arch, role: j === 3 && !human ? 'cpu' : 'human' }));
  T3.start({ slots, clock: 24, replay: false }); A.checkStep(2); G.phase = 'live'; G.time = 20;
  const P = G.players, p = P[3];
  P.forEach((q, j) => {
    const [x,y,vx,vy] = (press ? pressure : corner)[j];
    Object.assign(q, { x,y,vx,vy,speed:Math.hypot(vx,vy),stun:0,cd:0,z:0,vz:0,action:null,hasBall:false });
  });
  if (!press && scene !== 'help') Object.assign(P[2], { x: 5.5, y: 8, vx: 0, vy: 0, speed: 0 });
  Object.assign(G.ball, { state: 'loose', holder: -1, dead: false, wasShot: false, x:p.x, y:p.y }); A.pickup(p);
  G.needClear = scene === 'clear'; G.shotClock = 15;
  Object.assign(p, { face: press ? -0.304 : -1.057, gotT:G.time-2, mvEndT:press ? -9 : G.time-0.12,
    lastMoveT:press ? -9 : G.time-0.12, lastMove:press ? '' : 'cross', gather:false, dribDead:false, gaUsed:true, catchDribbled:true,
    stam:scene === 'tired' ? 12 : press ? 98.079 : 84.56, m3:{ m:'three', on:true } });
  Object.assign(T, { acquired:p.gotT, nextPass:G.time+0.35, nextPick:G.time+4 });
  const start = gm.distHoop(p), oldShot = G.lastShot;
  for (let n = 0; n < (press && scene !== 'beat' ? 25 : 110); n++) {
    T3.tick(1/60, {});
    if (T.pass?.from === p) return 'pass';
    if (G.lastShot && G.lastShot !== oldShot && G.lastShot.who === p.id) return G.lastShot.zone === 'lay' ? 'finish' : 'jumper';
    if (scene === 'beat') {
      const h = A.finPlan(p).h, mark = P[0];
      if (gm.distHoop(p) < start - 0.7 && (mark.x-p.x)*h.x + (mark.y-p.y)*h.y < 0) return 'past';
    } else if (press && p.action?.type === 'move' && p.action.kind !== 'stepback') return 'handle';
    if (G.needClear === false && scene === 'clear') return 'cleared';
    if (!p.hasBall || G.phase !== 'live') return 'lost';
    if (gm.distHoop(p) > start + 1.2) return 'retreat';
  }
  return 'held';
}
const results = {};
for (const scene of ['pressure','beat','open','help','clear','manual','tired']) {
  const counts = results[scene] = {};
  for (let i=1;i<=count;i++) { const k = trial(scene,i); counts[k]=(counts[k] || 0)+1; }
}
console.table(results);
if (!process.argv.includes('--report')) {
  assert.ok(results.pressure.handle >= count * 0.8, '库里被单人贴防时能用自己的运球包抢肩');
  assert.ok(results.beat.past >= count * 0.4, '不只触发动效，持球人也能超过防守人并向筐推进');
  assert.ok(results.open.finish >= count * 0.8 && !results.open.retreat, '过掉第一人且没有补防，冲筐形成真实出手');
  assert.ok(results.help.pass >= count * 0.5, '大本补到面前仍可出球');
  assert.ok(!results.clear.finish && !results.clear.jumper && results.manual.held === count, '清球和真人输入优先');
  assert.ok((results.tired.handle || 0) < results.pressure.handle, '低体力不强制连续做动作');
}
