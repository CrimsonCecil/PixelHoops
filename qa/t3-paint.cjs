// 经理人「杰罗姆等 12-26 14:15」4.87 秒收球前。录像不存完整 AI 状态或随机数，重建六人站位后跑真实回合。
// node qa/t3-paint.cjs [--profile C1.json] [--root 旧版目录 --report]
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const arg = flag => process.argv.includes(flag) && process.argv[process.argv.indexOf(flag) + 1];
const root = arg('--root') || path.join(__dirname, '..'), profile = arg('--profile');
let seed = 83;
global.window = global;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation'])
  require(path.join(root,'js',name+'.js'));
if (profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile,'utf8')));
const {game:gm,T3,manager:m} = PH, {G,t5:A} = gm, {T} = T3;
const tick = () => T3.tick(1/60,{});
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
const roster = ['jerome','edgecombe','hartenstein','herro','mpj','turner'];
// x, y, vx, vy, 朝向, 体力
const last = [
  [5.955,10.987,3.451,3.344,.77,93.645], [1.339,9.273,.561,4.709,1.401,99.642],
  [.106,9.702,-4.662,4.486,-3.728,90.769], [-.311,9.006,-.346,.705,.509,99.653],
  [3.938,10.262,3.333,3.546,-5.467,99.649], [.668,10.405,.33,2.77,-1.089,95.829]
];
function stage(i, scene, scorer = roster[1]) {
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench} = m.begin();
  gm.seed(seed = i*7919+13);
  const slots = roster.map((arch,id)=>({arch:id===1 ? scorer : arch===scorer ? roster[1] : arch,
    role:scene==='manual' && id===1?'human':'cpu'}));
  T3.start({...config,slots,replay:false},bench);
  A.checkStep(2);
  Object.assign(G,{time:30.267,phase:'live',shotClock:20,off:0,needClear:false,lastShot:null});
  const P = G.players, p = P[1];
  P.forEach((q,id)=>{
    const [x,y,vx,vy,face,stam] = last[id];
    Object.assign(q,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,action:null,stun:0,cd:0,hasBall:false});
  });
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,dead:false,wasShot:false});
  A.pickup(p);
  Object.assign(G.ball,{x:1.741,y:9.91,z:.349,cT:0});
  Object.assign(p,{gotT:G.time-.61,passCatchT:G.time-.61,gaCatch:G.time-.61,gather:false,gaUsed:true,
    catchDribbled:true,dribDead:false,m3:{m:'rim',on:true}});
  Object.assign(T,{nextPass:G.time+.6,nextPick:G.time+4,acquired:p.gotT,
    lastPass:{to:p,from:P[2],at:p.gotT,fromSpot:{x:-1.5,y:9.9},kind:'chest',catchGap:1.7}});
  G.needClear = scene==='clear';
  if (scene==='clock') G.shotClock = 1.3;
  if (scene==='wall') Object.assign(P[5],{vx:0,vy:0,speed:0});
  if (scene==='slide') {
    // 移开占住反侧的队友，防守已横移。原录像站位下这一步没有落脚点。
    Object.assign(P[2],{x:5,y:7,vx:0,vy:0,speed:0});
    Object.assign(P[3],{x:5.5,y:7,vx:0,vy:0,speed:0});
    Object.assign(P[5],{x:.8,y:11,vx:2.6,vy:1,speed:Math.hypot(2.6,1)});
  }
  if (scene==='open') Object.assign(P[5],{x:5.4,y:9.6,vx:0,vy:0,speed:0});
  if (scene==='weak' || scene==='touch') p.r = {...p.r,flo:scene==='weak'?.12:.9};
  if (scene==='dead' || scene==='outlet') Object.assign(p,{vx:0,vy:0,speed:0,gather:true,dribDead:true});
  if (scene==='outlet' || scene==='help') {
    Object.assign(P[0],{x:6.9,y:9.25,vx:0,vy:0,speed:0});
    Object.assign(P[4],{x:-5,y:6,vx:0,vy:0,speed:0});
  }
  return p;
}
if (require.main !== module) { module.exports = { stage, tick, gm, G, T, A, T3 }; return; }
function play(i,scene) {
  const p = stage(i,scene);
  let action, first, shot, start, release;
  T.decisionTest = e => { if (e.player===1) first ??= e.choice; };
  for (let n=0;n<150;n++) {
    tick();
    if (p.action && !action) {
      action = p.action;
      start = action.type==='layup' ? action.v : action.type;
    }
    if (T.pass?.from===p) return {start:start || 'pass', to:T.pass.to.id, first};
    if (!shot && G.lastShot?.who===p.id) { shot=G.lastShot; release=n; }
    if (shot && (G.stats[p.id].fg || G.ball.state!=='shot' || n>release+65)) break;
    if (!shot && (!p.hasBall || G.phase!=='live')) break;
  }
  return {start,first,shot:shot?.name,dist:shot?.dist,fg:G.stats[p.id].fg};
}
const cases = Array.from({length:64},(_,i)=>play(i,'replay'));
const count = key => cases.filter(c=>c.start===key).length;
const far = cases.filter(c=>c.shot==='拉杆上篮' && c.dist>=2.4);
const labels = {floater:'抛投',euro:'欧洲步',move:'继续运球',shot:'跳投',pass:'传球',hop:'跳步',spin:'转身',normal:'顺步上篮'};
const tallyStart = {};
for(const {start} of cases) {
  const label=labels[start] || start || '未起手';
  tallyStart[label]=(tallyStart[label]||0)+1;
}
console.log('录像站位 64 次首个动作',tallyStart);
console.log('离筐至少 2.4 米的拉杆', {出手:far.length,进球:far.filter(c=>c.fg).length});
if (process.argv.includes('--report')) process.exit(0);
assert.equal(far.length,0);
assert(cases.every(c=>c.first!=='handle' || c.start==='move'),'选了运球就不能变成上篮');
assert(count('floater') && count('move') && !count('euro'),'原站位反侧被占，不能往人群里跨第二步');
const tally = (scene,key) => Array.from({length:16},(_,i)=>play(i,scene)).filter(c=>c.start===key).length;
assert(tally('slide','euro')>0,'防守横移、反侧畅通时保留欧洲步');
assert(tally('wall','hop')>0,'空肩有空间才侧跳');
assert(tally('weak','floater') < tally('touch','floater'),'抛投选择受个人能力影响');
for (const scene of ['outlet','help']) assert.equal(play(3,scene).to,0,'传球通道干净，优先给杰罗姆');
assert.equal(play(1,'open').start,'dunk');
assert.equal(play(1,'clock').start,'shot');
assert.equal(play(1,'manual').start,undefined);
const clearing = stage(1,'clear');
tick(); assert(!clearing.action && !G.lastShot,'先清球');
for (const scene of ['replay','dead']) {
  const p = stage(1,scene);
  p.ai.ballRead = {at:p.gotT, paintRoll:0};
  tick();
  const a = p.action, step = a.wp[0];
  assert.equal(a.v,'floater');
  assert.equal(a.sty,scene==='dead'?'setFloat':'runner');
  const speeds = [];
  for (let n=0;n<32 && a.inSteps;n++) { tick(); speeds.push(Math.hypot(p.vx,p.vy)); }
  if (scene==='dead') {
    assert.equal(step.lead,'B');
    assert.equal(Math.hypot(step.x-step.fx,step.y-step.fy),0);
    assert.equal(a.floatSpeed,0);
  } else {
    assert(speeds[0]>2.6 && speeds.every((v,i)=>!i || v<=speeds[i-1]+1e-6),'收球连续减速');
    assert(a.floatSpeed<2.4 && a.floatSpeed>0,'根据剩余空间控制前冲');
  }
  for (let n=0;n<45 && !G.lastShot;n++) tick();
  assert.equal(G.lastShot?.name,'抛投');
  assert.equal(a.clutchT,undefined);
}
// 用同一完美时机、同一防守人只改变远距离折损，近筐、空位与人控不应被连带削弱。
function chance(distance,loss,scene) {
  const p=stage(3,scene), d=G.players[5];
  gm.K.t3oLayLoss = loss;
  Object.assign(p,{x:0,y:A.HOOP.y-distance,face:Math.PI/2,vx:0,vy:4,opp:d});
  Object.assign(d,{x:0,y:p.y+(scene==='free'?6:1.1),vx:0,vy:0,stance:true});
  assert(gm._dbg.startFinish(p,A.zeroInp(),'lay','a1'));
  Object.assign(p.action,{inSteps:false,t:.33,relT:.33});
  p.z=.6;
  gm._dbg.releaseShot(p,0,'lay');
  return G.lastShot.prob;
}
for (const scene of ['replay','free','manual']) {
  const low=chance(3.15,.45,scene), full=chance(3.15,0,scene);
  if (scene==='replay') assert(low<full && low>0);
  else assert.equal(low,full);
}
assert.equal(chance(1.8,.45,'replay'),chance(1.8,0,'replay'));
console.log('PASS 运球意图、绕防、抛投脚步、停球出球、读秒、真人和贴防命中。');
