// node qa/t3-finish-style.cjs [--profile C1.json]，同场景换球员、同球员换防守。使用真实持球决策和逐帧比赛结算。
const { stage, tick, gm, G, T, A, T3 } = require('./t3-paint.cjs');
const assert = require('node:assert/strict');
const place = (p,x,y,vx=0,vy=0) => Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),face:Math.atan2(vy,vx),z:0,vz:0,stun:0,action:null});
function setup(i, key, scene, prefs) {
  const p=stage(i,'replay',key), d=G.players[5], y=A.HOOP.y-3.42;
  place(p,0,y,0,4.8);
  place(G.players[0],-6,7); place(G.players[3],-5.5,7.8);
  place(G.players[2],6,7);  place(G.players[4],5.5,7.8);
  place(d,0,y+1.7,0,0);
  if (scene==='drop') place(d,0,y+2.35,0,.8);
  if (scene==='slide') place(d,.12,y+1.75,2.65,.9);
  if (scene==='pin') place(d,.65,y+1.4,0,0);
  if (scene==='open') place(d,-4,12);
  if (scene==='stand') { place(p,0,A.HOOP.y-.9); place(d,-4,12); assert(A.canFinish3(p,A.finPlan(p),'stand')); }
  if (scene==='base') { place(p,-3,12,4.7,0); place(d,-4,11.6); }
  if (scene==='dead') Object.assign(p,{gather:true,dribDead:true,vx:0,vy:0,speed:0});
  if (scene==='blocked') { place(d,.12,y+1.75,2.65,.9); place(G.players[4],-.75,y+1.53); }
  if (scene==='flight') { place(p,0,A.HOOP.y-4.55,0,6.7);place(d,2,11); }
  if (prefs) p.arch={...p.arch,tend:{...p.arch.tend,finish:prefs}};
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  return {p,d};
}
const actionName = a => a?.type === 'layup' ? a.v : a?.type;
function trial(i,key,scene,prefs) {
  const {p,d}=setup(i,key,scene,prefs);
  let first;
  T.decisionTest=e=>{ if(e.player===p.id) first ??= e; };
  tick();
  const v=actionName(p.action) || (T.pass?.from===p?'pass':first?.choice);
  if (first?.finish) assert.equal(v,first.finish==='stand'?'dunk':first.finish, '选招与起手一致');
  return v;
}
function distribution(key,scene,n=48,prefs) {
  const tally={};
  for(let i=0;i<n;i++) {const v=trial(i,key,scene,prefs);tally[v]=(tally[v]||0)+1;}
  return tally;
}

const keys = ['jerome','ginobili','giannis','kyrie','sga','hartenstein','shaq'], n = 48;
const samples = scene => Object.fromEntries(keys.map(key => [key,distribution(key,scene,n)]));
const drop = samples('drop'), slide = samples('slide'), open = samples('open');
console.log('相同站位下的第一次选择，每人每场景',n,'次');
console.table(Object.fromEntries(keys.map(k => [k,{
  退守抛投:drop[k].floater || 0, 退守跳投:drop[k].shot || 0,
  横移欧洲步:slide[k].euro || 0, 横移抛投:slide[k].floater || 0,
  空路上篮:open[k].normal || 0, 空路扣篮:open[k].dunk || 0
}])));
assert(drop.jerome.floater > n/2 && drop.jerome.floater > drop.kyrie.floater);
assert(drop.sga.shot > drop.jerome.shot && drop.hartenstein.floater > n/2);
assert(slide.ginobili.euro > n/2 && slide.giannis.euro > n/2 && !slide.jerome.euro);
assert.equal(open.jerome.normal,n,'偏好抛投也不能放弃空篮');
assert(open.giannis.dunk > n/2 && open.shaq.dunk > n/2);
assert(!distribution('ginobili','blocked').euro,'第二步有协防，不盲走招牌脚步');
assert(distribution('kyrie','base').reverse > n/2,'底线有追防可走反篮');
const pin = distribution('kyrie','pin');
assert(pin.spin && pin.hop && pin.floater,'侧压能转身、跳步或抛投');
const dead = distribution('sga','dead');
assert(dead.shot && dead.floater && !dead.hop && !dead.move,'停球时短跳投与原地抛投竞争');

// 已明确选择的跳投不再由按键方向或篮下距离改成上篮。
for (const distance of [1.3,1.9,2.17,4]) {
  const fade=distance===4;
  const {p,d}=setup(3,fade?'kobe':'jerome',fade?'drop':'dead',{floater:0});
  place(p,0,A.HOOP.y-distance);
  p.face=Math.PI/2; place(d,0,p.y+1.2);
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  tick();
  assert.equal(p.action?.type,'shot');
  if (fade) assert.equal(p.action.v,'fade','后仰不能变成抛投');
  else assert.equal(gm.distHoop(p).toFixed(3), distance.toFixed(3),'停球后不能往前垫一步');
}
// 靠底线时的避边修正不能在低位收尾时又加一记背转身。
{
  const {p,d}=setup(3,'giannis','drop');
  place(p,-2,12.83,0,1.4); place(d,0,11.2);
  Object.assign(p,{post:true,postAt:G.time,face:Math.PI,postMove:{kind:'postspin',t:G.time-.105,bite:true,side:1}});
  T.lastPass=null; T.acquired=p.gotT=G.time-1.5;
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  tick();
  assert.equal(p.action?.type,'shot');
  assert(!p.buf);
}
for (const retreat of [0,3]) {
  const {p,d}=setup(3,'jerome','drop');
  for (const q of G.players) if(q!==p) q.ctrl='p1';
  p.speed=p.vy=6.7;
  place(d,0,p.y+1.03,0,retreat);
  p.ai.ballRead={at:p.gotT,paintRoll:0};
  tick();
  assert.equal(p.action?.v==='floater',retreat>0,'同样的间距，高速抛投要有收步空间');
}
assert(!distribution('hartenstein','stand',16,{dunk:0}).dunk,'站扣也读取本人的扣篮偏好');
assert(distribution('hartenstein','stand',16,{dunk:3}).dunk>8);

// 相同能力、不同倾向。直接换偏好，不能解锁缺失动作或把命中数值也一起改了。
const less = distribution('jerome','drop',n,{floater:.1});
const more = distribution('jerome','drop',n,{floater:3.6});
assert(more.floater > less.floater + n/2);
assert(!distribution('jerome','slide',12,{euro:50}).euro);
function forcedShot(tendency) {
  const {p}=setup(3,'jerome','drop',{floater:tendency});
  p.ai.ballRead={at:p.gotT,paintRoll:0};
  for(let i=0;i<70 && !G.lastShot;i++) tick();
  assert.equal(G.lastShot?.name,'抛投');
  return G.lastShot.prob;
}
assert.equal(forcedShot(.1),forcedShot(3.6));
for (const [k, row] of Object.entries(PH.RX.finish)) {
  const a=gm.ARCH[k]; assert(a && a.tend.finish === row,k);
  for(const [name,w] of Object.entries(row)) assert(Number.isFinite(w) && w>=0, k+' '+name);
}
const profiles=new Set();
for (const key of gm.ROSTER) {
  const p=A.makePlayer(0,key,'cpu',gm.TEAMS[0]), t=A.finishTend(p);
  assert(Object.values(t).every(w=>Number.isFinite(w)&&w>=0));
  profiles.add(JSON.stringify(t));
}
console.log('名单人数',gm.ROSTER.length,'不同偏好组合',profiles.size,'仅切换偏好时的抛投次数',less.floater,more.floater);

// 经过运球、面前有中投机会。个人偏好也影响是否利用退守的空间再往里运一步。
for (const floater of [.1,3.6]) {
  const {p,d}=setup(3,'jerome','drop',{floater});
  T.lastPass=null; T.acquired=p.gotT=G.time-1.8;
  place(p,0,A.HOOP.y-4.88,0,5.25); place(d,0,p.y+2.85,0,.5);
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  for(let j=0;j<35 && !p.action && p.hasBall;j++) tick();
  assert.equal(actionName(p.action),floater>1?'floater':'shot');
}
// 只承诺当前一步，若防守撤走就重新选择。
for (const leaves of [false,true]) {
  let runners=0;
  for(let i=0;i<16;i++){
    const {p,d}=setup(i,'jerome','drop');
    T.lastPass=null; T.acquired=p.gotT=G.time-1.8;
    place(p,0,A.HOOP.y-4.88,0,5.25); place(d,0,p.y+2.35,0,.5);
    Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
    tick();
    assert(!p.action && p.vy>0);
    if(leaves) place(d,-5,11);
    for(let j=0;j<35 && !p.action && p.hasBall;j++) tick();
    if(p.action?.v==='floater') runners++;
  }
  if (leaves) assert.equal(runners,0); else assert(runners>=8);
}

// 从空路真实起步，起跳后才改变封盖。不让其余五个球员主动跳起，隔离身体和投篮手的影响。
function fly(i,scene,{speed=6.7,dist=4.55,hz=60,gap,clock}={}) {
  const {p,d}=setup(i,'kyrie','flight');
  place(p,0,A.HOOP.y-dist,0,speed);
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  for(const q of G.players) if(q!==p) q.ctrl='p1';
  let take, pull, action, last, minStep=Infinity, peak=0, height;
  for(let n=0;n<2*hz;n++){
    const a=p.action;
    if(a && !a.inSteps && a.type==='layup' && take==null){
      take=gm.distHoop(p); action=a;
      if (gap) place(G.players[2],0,p.y+gap);
      if (clock) G.shotClock=clock;
      if(scene==='body') place(d,.01,p.y+.81);
      if(scene==='glance') place(d,.6,p.y+.47);
      if(['block','front','stopped','helper','noJump','teammate'].includes(scene)){
        const def=scene==='helper'?G.players[4]:d;
        if(scene==='helper') place(d,4.7,8);
        place(def,scene==='front'?0:.92,p.y+1.13);
        def.face=-Math.PI/2;
        if(scene!=='noJump') { gm._dbg.startBlock(def,A.zeroInp()); def.vx=def.vy=0; }
      }
      if(scene==='teammate') place(G.players[2],0,p.y+1.4);
      if(scene==='stopped') p.vx=p.vy=0;
    }
    height=p.z; peak=Math.max(peak,height);
    T3.tick(1/hz,{});
    if(action?.clutchT!=null) {
      const now=gm.distHoop(p);
      if(last!=null) minStep=Math.min(minStep,last-now);
      pull??=now; last=now;
    }
    if(G.lastShot || !p.hasBall || G.phase!=='live') break;
  }
  return {take,pull,end:G.lastShot?.dist ?? gm.distHoop(p),minStep,hit:action?.impact?.id,shot:G.lastShot?.name,
    blocked:G.lastShot?.blocked, duration:action?.clutchT!=null ? action.ideal-action.clutchT : null,
    releaseSpeed:p.vy, height, peak, clock:G.shotClock};
}
const flySet = scene=>Array.from({length:16},(_,i)=>fly(i,scene));
const far=flySet('block').filter(s=>s.pull>=2.4 && s.shot==='拉杆上篮');
// 拦截到球会立即结束动作。所有尝试都要向前，只有完成出手的回合才有完整的拉杆时长。
assert(far.every(s=>s.minStep>0 && s.take>s.pull && s.pull>=s.end),'远起侧面躲帽全程向前');
const completed=far.filter(s=>!s.blocked);
assert(completed.length>0 && completed.every(s=>s.pull-s.end>.35),'完整拉杆时保持明显前冲');
assert(flySet('helper').some(s=>s.pull && s.shot==='拉杆上篮'),'看见协防起跳');
for(const scene of ['front','stopped','noJump','body','teammate']) assert(!flySet(scene).some(s=>s.pull),scene);
const hard=flySet('body').find(s=>s.hit===5), brush=flySet('glance').find(s=>s.hit===5);
assert(hard && hard.take-hard.end<.4,'正面胸口碰撞仍然能拦停');
assert(brush && brush.take-brush.end>.6,'擦肩时保留沿身体侧面的动量');
// 初始跑速相同，仅切换延展时间。以真实离手距离为准，不能把出手后落地的惯性也算进去。
const rush={speed:7.3,dist:5.45};
for(const hz of [30,60,120]){
  const run=()=>fly(6,'block',{...rush,hz});
  const fast=run(), glide=gm.K.t3oGlide;
  let short;
  try { gm.K.t3oGlide=0; short=run(); }
  finally { gm.K.t3oGlide=glide; }
  assert.equal(fast.shot,'拉杆上篮'); assert.equal(short.shot,fast.shot);
  assert.equal(fast.take,short.take); assert.equal(fast.pull,short.pull);
  assert(fast.minStep>0 && fast.end<short.end-.12 && fast.end>.7 && fast.releaseSpeed>3,'延展全程前进，没靠加速或越筐凑距离');
  assert(fast.height>=fast.peak*.8,'在高点附近离手');
}
const openLane=fly(6,'block',rush), shortLane=fly(6,'block',{...rush,gap:3.45});
assert(shortLane.releaseSpeed>3 && shortLane.duration<=openLane.duration,'算上晚松手，离手前不撞队友');
if(openLane.pull>3) {
  assert(openLane.pull-openLane.end>1.5);
  assert.equal(shortLane.duration,gm.K.clutchMoveT,'队友挡住延展路线，改为短拉杆');
}
const buzzer=fly(6,'block',{...rush,clock:.32});
assert(buzzer.clock>0 && buzzer.shot==='拉杆上篮' && buzzer.duration<openLane.duration,'倒计时不足要提前出手');

// 从两条底线真实运球收步。检查实际的身体、转肩与球心，不能只看出手名称。
function baseline(side,scene){
  const {p,d}=setup(6,'kyrie','base',{reverse:3,dunk:0});
  for(const q of G.players) if(q!==p) q.ctrl='p1';
  const far=scene==='long';
  place(p,side*(far?4.8:3),12,-side*(far?5.9:4.7),0);
  place(d,side*6,11.6);
  if(scene==='mate') place(G.players[2],-side*.5,12);
  if(scene==='slow') place(p,side*3,12,-side*.12,0);
  Object.assign(G.ball,{x:p.x-side*.3,y:p.y+.2});
  p.ai.ballRead={at:p.gotT,paintRoll:0};
  let launch, start, release, a;
  for(let i=0;i<110 && !G.lastShot && p.hasBall;i++) {
    if(a && !a.inSteps && launch==null){
      launch=p.x;
      if(scene==='late') place(d,p.x-side*.81,p.y);
    }
    const x=p.x;
    tick();
    if(p.action && !a){a=p.action; start=a.v;}
    if(G.lastShot) release=x;
  }
  if(scene==='mate'||scene==='slow') return assert.notEqual(start,'reverse','无过筐路线或速度不足');
  assert.equal(start,'reverse');
  assert(launch*side>0 && G.lastShot);
  assert(a.wp.length<=2,'多运一步必须在收球前完成');
  if(scene==='late') {
    assert(a.impact && G.lastShot.name!=='反篮','晚补防挡停后不享受反篮躲帽');
    return;
  }
  assert.equal(G.lastShot.name,'反篮');
  assert(a.reverseTurn===1 && release*side<0 && G.ball.x*side<0,'身体与球都过中线后才算反篮');
}
for(const side of [-1,1]) for(const scene of ['open','long','slow','mate','late']) baseline(side,scene);
console.log('PASS 个人偏好、反篮过筐、拉杆时机、传球空间与碰撞，远起拉杆示例',openLane);
