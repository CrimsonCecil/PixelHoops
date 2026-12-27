// node qa/t3-paint-read.cjs [--profile C1.json] [--report --root 旧版目录]
// 哈特等 12-27 19:28。录像 15.400 秒接传球（帧时钟 22.700），没有随机种子和决策内存。
// 六人位置、速度、面向、体力取自录像。两套经理人从此处各自接管，不复写防守动作或命中结果。
'use strict';
const assert = require('node:assert/strict');
const {gm,G,T,T3,A,tick} = require('./t3-paint.cjs'), m = PH.manager;
const root = process.argv.indexOf('--root');
require(require('node:path').resolve(root>0 ? process.argv[root+1] : __dirname+'/..','js/brain3.js'));
const frame = [
  [.568,11.004,3.294,.459,-6.244,98.818], [-2.019,7.856,-.999,-.072,1.611,96.085],
  [2.541,8.632,0,0,-10.359,98.733], [-.384,11.379,4.474,2.3,-6.049,97.959],
  [-3.083,8.893,1.703,.838,.691,98.775], [1.925,9.251,.335,.598,-1.452,93.17]
];
// 15.633 秒，哈特已经运球，防守贴身。用第二起点检查动作不会把死球恢复成活球。
const stopped = [
  [.868,11.539,.015,.207,-4.418,98.83], [-2.734,7.796,-6.031,-.304,3.173,94.412],
  [2.541,8.632,0,0,-10.436,98.716], [.169,11.928,1.049,1.849,-6.791,94.451],
  [-2.395,8.932,2.674,-.562,-.207,98.752], [2.071,9.409,.833,.903,-.776,96.306]
];
function play(brain, arch='hart', scene='match', seed=721) {
  const dribbled=scene==='dribbled'||scene==='used';

  T3.stop(); m.cancel(); gm.seed(seed);
  assert(m.plan({core:-1,attack:'auto',defense:'auto'}));
  const {config,bench}=m.begin();
  const slots=[arch,'kuminga','duren','haliburton','jalenslawson','zubac'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,clock:24,target:21,replay:false,brain,slots},bench);
  assert.equal(!!T.brain,brain);
  A.checkStep(2);
  Object.assign(G,{phase:'live',chk:null,intro:null,off:0,time:22.7,shotClock:scene==='clock'?1.35:20,score:[2,0],
    needClear:false,banner:null,clearOk:null});
  const P=G.players, p=P[0], mark=P[3];
  P.forEach((q,i)=>{
    const [x,y,vx,vy,face,stam]=(dribbled ? stopped : frame)[i];
    Object.assign(q,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,action:null,stun:0,cd:0,hasBall:false,
      opp:P[(i+3)%6],post:false,prev:A.zeroInp(),dribDead:false,gather:false,off:false});
  });
  const at=(q,x,y)=>Object.assign(q,{x,y,vx:0,vy:0,speed:0});
  if(scene==='single' || scene==='used'){
    at(P[5],5,8); at(P[2],5.7,7);
  }
  if(scene==='open')at(mark,-4,8);
  if(scene==='behind')at(mark,.64,9.8);
  if(scene==='used') {
    at(P[5],.25,12.08); at(mark,5,8);
  }
  if(scene==='switch') {
    at(P[2],2.7,8.34);
    at(P[5],-1.85,10);
  }
  if(scene==='trap')at(P[5],1.42,11.8);
  Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(p); G.needClear=false;
  Object.assign(p,{gotT:G.time,passCatchT:G.time,gaCatch:G.time,gather:true,gaUsed:false,catchDribbled:false,dribDead:false});
  Object.assign(T,{acquired:G.time,nextPass:G.time+.3,nextPick:G.time+2,defTeam:1,marks:new Map(P.slice(3).map(q=>[q,q.opp])),
    lastPass:{from:P[1],to:p,at:G.time,kind:'chest',fromSpot:{x:-2.5,y:8},catchGap:1.02}});
  if(dribbled){
    G.time=22.933;
    Object.assign(p,{gather:false,gaUsed:true,catchDribbled:true});
  }
  gm.seed(seed);
  const canDunk=A.canFinish3(p,A.finPlan(p),'stand') || A.canFinish3(p,A.finPlan(p),'dunk');
  const r={brain,arch,scene,seed,canDunk,events:[],decisions:[]};
  let f=0;
  function note(s){if(r.decisions.at(-1)?.[1]!==s) r.decisions.push([f,s]);}
  T.decisionTest=q=>{if(q.player===0)note(q.reason)};
  for(;f<180&&G.phase==='live'&&p.hasBall;f++){
    const prev=p.action;
    tick();
    const a=p.action;
    if(brain)note(T.brain.last?.[0]?.why);
    if(a && prev!==a)r.events.push([f,a.type,a.v,+(gm.distHoop(p)).toFixed(3)]);
    if(a?.type==='fake'&&a!==prev){r.pumps=(r.pumps||0)+1;r.pump??=f;assert.equal(G.stats[0].fga,0);assert(!prev.released&&!prev.jumped)}
    if (p.dribDead && r.pump!=null) r.dead??=f;
    if (r.dead!=null && p.hasBall && !a) assert(p.dribDead,'不能获得第二次运球');
    if (r.pump!=null && !r.again && a!==prev && ['shot','layup','dunk'].includes(a?.type)) {
      r.again=f; r.guardZ=mark.z;
    }
    if (r.pump!=null && !r.again && mark.z>.08 && mark.action?.type==='block') r.bite??=f;
    if (a?.released && !r.release)r.releaseZ=mark.z;
    if(T.pass?.from===p)r.pass??=f;
    if(a?.released)r.release??=f;
  }
  r.end=f;
  for(let i=0;i<130&&G.phase==='live'&&['shot','pass'].includes(G.ball.state);i++)tick();
  r.out=[G.stats[0].fga,G.score[0],G.phase,G.ball.holder];
  T.decisionTest=null;
  return r;
}
if (require.main !== module) { module.exports = play; return; }
const cases = {};
for (const [id,scene,seed,arch,brain] of [
  ['original','match',22,'hart',false], ['rise','match',22], ['stay','single',1],
  ['switch','switch',22], ['used','used',1], ['direct','dribbled',1], ['clear','open',1],
  ['behind','behind',1], ['late','clock',1], ['help','trap',1], ['big','match',22,'gobert'],
  ['guard','match',22,'morant'], ['strong','match',22,'dort'], ['slash','match',22,'fox']
]) {
  const r=cases[id]=play(brain ?? true,arch,scene,seed);
  console.log(id, JSON.stringify(r));
}
if(process.argv.includes('--report')) return;
const {rise,stay,used,direct,clear,behind,late,help,big}=cases;
const kinds=r=>r.events.map(e=>e[1]);
assert.deepEqual(kinds(rise),['shot','fake','layup']);
assert(rise.bite>rise.pump && rise.again>rise.bite && rise.release>rise.again);
assert(rise.guardZ>.4 && rise.releaseZ<.08,'持球人提前起步，球离手时封盖已落下');
assert.deepEqual(rise.out.slice(0,2),[1,4],'假投不记出手，实际终结只记一次');
assert.deepEqual(kinds(stay),['shot','fake','layup']);
assert(!stay.bite && stay.events[2][2]==='power' && stay.again<rise.again && stay.out[0]===1);
assert.deepEqual(kinds(cases.switch),['shot','fake','shot','fake','layup'],'新补防到位才可再次试探');
assert(cases.switch.bite<cases.switch.again && cases.switch.release>cases.switch.events.at(-1)[0]);
assert.deepEqual(kinds(used),['shot','fake','shot'],'真停球只允许原地出手或传球');
assert.equal(used.dead,used.pump);
assert(used.out[0]===1 && used.release>used.again);
assert.equal(direct.events[0][2],'power','已运过球且对抗占优，不浪费起步机会');
for (const r of [clear,behind,late,direct]) {
  assert.deepEqual(kinds(r),['layup']);
  assert.equal(r.events[0][0],0);
  assert(r.release<60);
}
// C1 调整了可扣篮范围。两人能扣时直接扣，不能扣时仍须保留各自的上篮方式。
for (const [r,v] of [[cases.guard,'normal'],[cases.strong,'power']]) {
  assert.deepEqual(kinds(r),[r.canDunk?'dunk':'layup']);
  assert.equal(r.events[0][0],0);
  assert.equal(r.events[0][2],r.canDunk?'two':v);
}
// 对福克斯，即使 C1 下可以扣篮，上篮仍更擅长。
assert.deepEqual(kinds(cases.slash),['layup']);
assert.equal(cases.slash.events[0][0],0);
assert.equal(cases.slash.events[0][2],'normal','同站位突破型后卫保留直接起步');
assert.deepEqual(kinds(big),['dunk'],'同站位可直接扣篮的大个不必假投');
assert.equal(big.out[0],1);
assert.equal(help.pass,0);
assert.equal(help.out[3],2,'包夹下的安全出口必须真实接稳');
console.log('PASS 近筐普通假投、错峰、对抗强起、换人补防、停球、空篮、读秒和夹击分球');
