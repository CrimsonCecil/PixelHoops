// node qa/finish-modes.cjs [--profile C1.json] [--root 旧版目录]
// 所有断言经过真实比赛帧，检查实际收球和离手，不直接调用选招函数。
const assert = require('node:assert/strict');
const {gm,G,T3,T,A,tick} = require('./t3-paint.cjs');
const m = PH.manager, dt = 1/60;
const action = p => p.action?.type === 'layup' ? p.action.v : p.action?.type;
function place(p,x,y,vx=0,vy=0) {
  Object.assign(p,{x,y,vx,vy,face:Math.atan2(vy,vx),speed:Math.hypot(vx,vy),cd:0,
    stun:0,z:0,vz:0,hasBall:false,action:null});
}
function ball(p,d,scene) {
  Object.assign(G,{time:30,phase:'live',shotClock:scene==='clock'?1:18,off:A.TM(p),needClear:false,chk:null,lastShot:null});
  const roll = !['drop','slide','dead','flight','combo'].includes(scene);
  const dead = scene==='dead', flight = scene==='flight';
  place(p,0,A.HOOP.y-(flight?5.45:3.45),0,dead || scene==='still'?0:roll?2.55:flight?7.3:4.8);
  place(d,-3.25,11.48);
  if (scene==='drop'||scene==='wall'||dead) place(d,0,p.y+2.35,0,.8);
  if (scene==='slide') place(d,.12,p.y+1.75,2.65,.9);
  if (scene==='combo') place(d,1.15,p.y+1.13);
  if (flight) place(d,2,11);
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,dead:false,wasShot:false});
  A.pickup(p);
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2,z:.52,cT:0});
  const at = G.time-(roll ? .29 : .61);
  Object.assign(p,{gotT:at,gather:dead,dribDead:dead,gaUsed:!roll,catchDribbled:!roll,gaCatch:at,post:scene==='post'});
}
const modes = {manager:[],local:[0],room:[0,3],away:[3,5],team:[3],human:[1],remote:[0,1],switch:[0]};
function three(mode,key,scene) {
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench} = m.begin(), humans = modes[mode];
  const slots = ['curry',key,'caruso','herro','mpj','turner'].map((arch,i)=>({
    arch, role:i===humans[0]?'human':i===humans[1]?'remote':'cpu'
  }));
  gm.seed(7932);
  T3.start({...config,slots,local:humans[0]??0,teamControl:mode==='team'||mode==='switch',replay:false},mode==='manager'?bench:null);
  A.checkStep(2);
  const [w,p,c,h,b,d] = G.players;
  place(w,-6,7); place(c,6,7); place(h,-5.5,7.8); place(b,5.5,7.8);
  ball(p,d,scene);
  Object.assign(p,{passCatchT:p.gotT,cutUntil:0,m3:{m:'rim',on:true}});
  Object.assign(T,{lastPass:{from:c,to:p,at:p.gotT,catchGap:2.5,fromSpot:{x:4,y:9.9},pop:scene==='pop'},
    nextPass:G.time+.6,acquired:p.gotT,nextPick:G.time+4});
  if (scene==='turn') p.ai.ballRead={at:p.gotT,postMix:{kind:'turn',until:G.time+1,side:1,moved:true}};
  let first;
  T.decisionTest=e=>{ if (e.player===p.id) first??=e; };
  tick();
  T.decisionTest=null;
  return {p,first};
}
for (const mode of ['manager','local','room','away','team']) {
  for (const key of ['giannis','shaq']) {
    const {p,first}=three(mode,key,'roll');
    assert.equal(first?.finish,'dunk',mode+' '+key+' 空路顺下应立刻收球');
    assert.equal(action(p),'dunk');
  }
  assert.equal(action(three(mode,'jerome','drop').p),'floater',mode+' 退守留出抛投空间');
  assert.equal(action(three(mode,'ginobili','slide').p),'euro',mode+' 对手横移，绕向空侧');
  for (const scene of ['wall','still','pop','post','turn','clock']) {
    const {first}=three(mode,scene==='turn'?'jokic':scene==='post'?'shaq':'giannis',scene);
    assert(first && !first.candidates.some(c=>c[1].includes('接到切入球')),mode+' 误把 '+scene+' 当作顺下');
  }
}
for (const mode of ['human','remote','switch']) {
  const {p,first}=three(mode,'giannis','roll');
  assert.notEqual(p.ctrl,'cpu');
  assert.equal(first,undefined);
  assert(!p.action,mode+' 真人持球不能替他收球');
}
T3.stop();
console.log('PASS 经理人、单机、房主和房客两侧电脑、全队换控、真人保护及低位优先级');

function duel(key,scene,seed,king=true) {
  gm.newGame({mode:'cpu',king,arch0:'turner',arch1:key,diff:1,target:21,fouls:false});
  const [d,p]=G.players;
  ball(p,d,scene);
  Object.assign(p.ai,{t:2,plan:'drive',call:'drive',driveAt:G.time-1,su:{end:0,t0:G.time-2,st:'simple',min:0}});
  if (scene==='combo') Object.assign(p.ai,{comboAt:G.time-.1,cdx:1,cdy:0});
  if (scene==='held'||scene==='near') {
    p.y=A.HOOP.y-(scene==='held'?5.62:1.90); p.vy=p.speed=0;
    p.gather=p.dribDead=scene==='held'; p.gaUsed=true;
    G.ball.y=p.y; p.ai.gaT=2; p.prev.a1=true;
  }
  gm.seed(seed*7919+173);
  gm.tick(dt,A.zeroInp);
  return {p,d};
}
function tally(key,scene) {
  const counts={};
  for(let i=0;i<24;i++) {
    const {p}=duel(key,scene,i);
    const kind=action(p)||'keep';
    counts[kind]=(counts[kind]||0)+1;
    if (p.action?.type==='layup') assert(p.action.planned,'沿用实际选定的脚步');
  }
  return counts;
}
const drop=tally('jerome','drop'), slide=tally('ginobili','slide'), dead=tally('jerome','dead');
assert(drop.floater>12 && !drop.normal, '杰罗姆倾向于在退守面前提前抛投');
assert(slide.euro>12 && !slide.normal,'吉诺比利遇横移优先欧洲步');
assert(dead.shot && dead.floater && dead.shot+dead.floater===24,'死球只能原地出手');
assert.equal(tally('kyrie','combo').move,24,'续运球不能被摇杆自动改成终结');
assert(!duel('jerome','drop',1,false).p.action?.planned,'退出闯关后普通单挑仍用原有规则');
const held=duel('curry','held',2).p;
assert(!held.prev.a1 && !held.action,'先松开上一拍的投篮键');
gm.tick(dt,A.zeroInp);
assert.equal(action(held),'shot','合球后重新按键出手');
const near=duel('jerome','near',1).p;
assert(!near.prev.a1 && !near.action);
gm.tick(dt,A.zeroInp);
assert.equal(action(near),'power','上一次按键不该阻塞近筐起跳');
near.ai.paintRoll=.75;
gm.setupCheck(1);
gm.tick(dt,A.zeroInp);
assert.equal(near.ai.paintRoll,null,'下一次发球重新选择招式');
let pulls=0;
for(let i=0;i<16;i++) {
  const {p,d}=duel('kyrie','flight',i);
  let block=false, start, last;
  for(let j=0;j<100 && p.hasBall && !G.lastShot;j++) {
    const a=p.action;
    if (!block && a?.type==='layup' && !a.inSteps) {
      block=true; place(d,.92,p.y+1.13); d.face=-Math.PI/2;
      gm._dbg.startBlock(d,A.zeroInp()); d.vx=d.vy=0;
    }
    if (a?.clutchT!=null) {
      const d=gm.distHoop(p);
      if (last!=null) assert(d<last,'拉杆过程中必须逐帧接近篮筐');
      start??=d; last=d;
    }
    gm.tick(dt,A.zeroInp);
  }
  if (G.lastShot?.name==='拉杆上篮' && !G.lastShot.blocked) {
    assert(block && start-G.lastShot.dist>(start>3?1.1:.35),'按真实起跳空间检查前冲幅度');
    pulls++;
  }
}
assert(pulls>0,'实战读到起跳后能拉杆');
// 第 2、3 关的难度是小数。让背身假投触发防守反应，真人空输入时仍双脚着地。
for (const diff of [.6,1.2]) {
  gm.newGame({mode:'cpu',king:true,arch0:'turner',arch1:'hakeem',diff,cpuD:gm.DIFF[1],target:21,fouls:false});
  const [d,p]=G.players;
  Object.assign(G,{time:30,phase:'live',shotClock:18,off:1,needClear:false,chk:null});
  Object.assign(G.ball,{state:'held',holder:1,x:0,y:9.56,z:1,dead:false});
  place(d,0,10.71); place(p,0,9.56);
  Object.assign(p,{hasBall:true,post:true,postAt:28,postEnd:30,gotT:28,face:-Math.PI/2});
  const bite=gm.K.poFakeBite;
  try {
    gm.K.poFakeBite=1; gm.seed(55606); p.ai.fakeNext=true;
    gm._dbg.startShot(p,A.zeroInp(),'a1','turn');
    for (let i=0;i<20 && p.action?.type==='shot';i++) gm.tick(dt,A.zeroInp);
    assert(p.action?.postFake && Number.isFinite(d.ai.jumpAt) && d.ai.jumpAt>G.time);
    for (let i=0;i<12;i++) { gm.tick(dt,A.zeroInp); assert.equal(d.z,0); }
  } finally { gm.K.poFakeBite=bite; }
}
console.log('PASS 斗牛之王', {drop,slide,dead,pulls});
