// node qa/t3-paint-read.cjs [--profile C1.json] [--distribution] [--report --root 旧版目录]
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
  Object.assign(G,{phase:'live',chk:null,intro:null,off:0,time:22.7,shotClock:scene==='clock'?1.35:scene==='short'?2.7:20,score:[2,0],
    needClear:false,banner:null,clearOk:null});
  const P=G.players, p=P[0], mark=P[3];
  P.forEach((q,i)=>{
    const [x,y,vx,vy,face,stam]=(dribbled ? stopped : frame)[i];
    Object.assign(q,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,action:null,stun:0,cd:0,hasBall:false,
      opp:P[(i+3)%6],post:false,prev:A.zeroInp(),dribDead:false,gather:false,off:false});
  });
  const at=(q,x,y)=>Object.assign(q,{x,y,vx:0,vy:0,speed:0});
  if(scene==='single' || scene==='used' || scene==='short'){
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
  // 杜伦从弱侧改到球的另一边，祖巴茨从正侧补到焦点。仍由引擎决定是否换人、起跳、传球。
  if(scene==='switchFinish'){
    at(P[2],-5,9.5);
    at(P[5],1.6,8.95);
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
  const r={brain,arch,scene,seed,canDunk,events:[],decisions:[],probes:[],blocks:[]};
  let f=0, planned, watching, lastBlock, finalGuard=mark;
  let delivery;
  function recordBall(i){
    const pass=T.pass;
    if(pass?.from===p){
      if(!delivery){delivery=pass;r.pass=i;r.to=pass.to.id;}
      assert.equal(pass,delivery,'同次传球不能更换传球对象');
      if(pass.t>0 && G.ball.state==='pass')r.sent??=i;
    }
    if(delivery && delivery!==pass && r.caught==null){
      const target=delivery.to, last=T.lastPass;
      if(T3.holder()===target && target.hasBall && last?.from===p && last.to===target &&
          target.passCatchT===last.at)r.caught=i;
    }
  }
  function note(s){if(r.decisions.at(-1)?.[1]!==s) r.decisions.push([f,s]);}
  T.decisionTest=q=>{if(q.player===0)note(q.reason)};
  for(;f<180&&G.phase==='live'&&p.hasBall;f++){
    const prev=p.action;
    tick();
    const a=p.action, c=brain && T.brain.last?.[0];
    if(brain)note(c?.why);
    // 看举球所针对的那名防守人，而非固定的首发领防。真投启动后才跳不算吃晃。
    if (c?.kind==='fake') {
      const q=P[c.mark];
      planned={start:f,id:c.mark,buffer:!!q.jbuf || q.action?.type==='block',z:q.z};
    }
    if(a && prev!==a)r.events.push([f,a.type,a.v,+(gm.distHoop(p)).toFixed(3)]);
    if(a?.type==='fake'&&a!==prev){
      r.pumps=(r.pumps||0)+1;r.pump??=f;assert.equal(G.stats[0].fga,0);assert(!prev.released&&!prev.jumped);
      watching={...planned,at:f};
      r.probes.push(watching);
    }
    if (p.dribDead && r.pump!=null) r.dead??=f;
    if (r.dead!=null && p.hasBall && !a) assert(p.dribDead,'不能获得第二次运球');
    if (r.pump!=null && a!==prev && ['shot','layup','dunk'].includes(a?.type)) {
      watching=null;
      if (c?.kind!=='fake') {
        finalGuard=P[r.probes.at(-1)?.id] || mark;
        r.again=f; r.guardZ=finalGuard.z;
      }
    }
    const df=watching && P[watching.id];
    if(df && df.z>.08 && df.action?.type==='block' && watching.bite==null){
      watching.bite=f;
      r.bite??=f;
      r.biteStep??=r.pumps;
    }
    if (mark.action?.type==='block' && mark.z>.08 && lastBlock!==mark.action) {
      lastBlock=mark.action;
      r.blocks.push(f);
    }
    // 追帽可能在这一帧清掉投手的动作。沿用本次出手真实写入的 released 标志。
    const released = a?.released ? a : prev?.blocked && prev.released ? prev : null;
    // 空中改传也会标 released。真投只认出手动作，传球另跟到接球人实际持球。
    const release = ['shot','layup','dunk'].includes(released?.type) ? released : null;
    if (release?.blocked) {
      assert(G.lastShot?.blocked && G.lastShot.who===p.id && G.stats[p.id].fga===1);
      assert.equal(G.stats.reduce((n,q)=>n+(q.blk||0),0),1);
    }
    if (release && !r.release)r.releaseZ=finalGuard.z;
    recordBall(f);
    if(release)r.release??=f;
  }
  r.end=f;
  for(let i=0;i<130&&G.phase==='live'&&['shot','pass'].includes(G.ball.state);i++){ tick(); recordBall(f+i); }
  r.out=[G.stats[0].fga,G.score[0],G.phase,G.ball.holder];
  T.decisionTest=null;
  return r;
}
if (require.main !== module) { module.exports = play; return; }
if (process.argv.includes('--distribution')) {
  // 比较相同站位的实际收势次数。比赛初始化会把种子转成奇数，避免相邻两场重复。
  const counts = [0,0,0,0], bites = [0,0,0,0];
  for (let seed=1; seed<2000; seed+=2) {
    const r = play(true,'hart','single',seed), n = r.pumps || 0;
    assert(n<=3 && r.probes.length===n && r.probes.every(p=>p.id===3));
    counts[n]++;
    if (r.biteStep) bites[r.biteStep]++;
  }
  console.log('哈特单防 1000 回合，按零至三次实际假投统计', {counts,bites});
  // 本站位的旧值为 132 次。此范围只校验这一批固定回合，不参与比赛决策。
  if (!process.argv.includes('--report')) {
    assert(counts[2]>=220 && counts[2]<=310, '同人二晃的实测频率应接近旧版的两倍');
    assert(counts[3]>0 && counts[3]<80, '三晃仍是少数情况');
  }
  return;
}
const cases = {};
for (const [id,scene,seed,arch,brain] of [
  ['original','match',22,'hart',false], ['held','single',53], ['matchHeld','match',22], ['helpHeld','switch',22],
  ['rise','single',353], ['rise75','single',75], ['matchRise','match',75], ['stay','single',5], ['twiceHeld','single',1], ['switch','switchFinish',75], ['switchOutlet','switch',75],
  ['used','used',1], ['direct','dribbled',1], ['clear','open',1],
  ['behind','behind',1], ['late','clock',1], ['help','trap',1], ['big','match',22,'gobert'],
  ['guard','match',22,'morant'], ['strong','match',22,'dort'], ['slash','match',22,'fox'],
  ['second','single',165], ['third','single',667], ['resist','single',157], ['resist89','single',89], ['short','short',667],
  ['deadShot','used',131], ['deadPass','used',53]
]) {
  const r=cases[id]=play(brain ?? true,arch,scene,seed);
  console.log(id, JSON.stringify(r));
}
if(process.argv.includes('--report')) return;
const {rise,stay,used,direct,clear,behind,late,help,big}=cases;
const kinds=r=>r.events.map(e=>e[1]);
// 原录像站位仍保留。只有实际出球并由目标接稳才算分球成功。
let catches=0;
function caught(r,to){
  assert.equal(r.to,to,r.scene+' 的目标应与接球队员一致');
  assert(r.pass>=0 && r.sent>=r.pass && r.caught>r.sent,JSON.stringify(r));
  assert.equal(r.release,undefined,'传球不能计为真投');
  assert.deepEqual(r.out,[0,2,'live',to]);
  ++catches;
}
const {matchHeld,matchRise,rise75,switchOutlet,resist89}=cases;
assert.deepEqual(kinds(matchHeld),['shot','fake']);
assert.equal(matchHeld.pumps,1);
assert(!matchHeld.bite && matchHeld.pass>matchHeld.pump);
caught(matchHeld,1);
caught(cases.helpHeld,2);
// 75 同一持球人、同一领防、同一种子。第二人赶到则空中改传，离开则完成原定上篮。
assert.deepEqual(kinds(matchRise),['shot','fake','layup','airPass']);
assert.equal(matchRise.biteStep,1);
assert.equal(matchRise.blocks[0],matchRise.bite);
assert(matchRise.pump<matchRise.bite && matchRise.bite<matchRise.again && matchRise.again<matchRise.events.at(-1)[0]);
assert(matchRise.events.at(-1)[0]<matchRise.sent);
caught(matchRise,1);
assert.deepEqual(kinds(rise75),['shot','fake','layup']);
assert.equal(rise75.biteStep,1);
assert.equal(rise75.blocks[0],rise75.bite);
assert(rise75.pump<rise75.bite && rise75.bite<rise75.again && rise75.again<rise75.release);
assert(rise75.guardZ>.4 && rise75.releaseZ<.08 && rise75.out[0]===1);
assert.deepEqual(kinds(switchOutlet),['shot','fake','shot','fake']);
assert.deepEqual(switchOutlet.probes.map(p=>p.id),[3,5]);
assert(switchOutlet.probes.every(q=>!q.buffer && q.z===0));
assert.equal(switchOutlet.biteStep,1);
assert(switchOutlet.bite<switchOutlet.probes[1].at && switchOutlet.probes[1].at<switchOutlet.pass);
caught(switchOutlet,2);
caught(help,2);
caught(cases.deadPass,1);
assert.equal(catches,6);
assert.equal(Object.values(cases).filter(r=>r.pass!=null).length,catches);
// 原三次不吃晃样本保留，另用同站位 157 复核实际得分。
assert.equal(resist89.pumps,3);
assert(resist89.probes.every(q=>q.id===3 && q.bite==null));
assert.equal(resist89.events.at(-1)[2],'power');
assert(resist89.blocks.every(f=>f>resist89.again));
assert(resist89.release>resist89.again && resist89.out[0]===1);
// 保留单防一晃后实投、真命中以及补防换人后实投的逐帧断言。
assert.deepEqual(kinds(cases.held),['shot','fake','layup']);
assert(!cases.held.bite && cases.held.again>cases.held.pump && cases.held.release>cases.held.again);
assert.equal(cases.held.out[0],1);
assert.equal(cases.helpHeld.pumps,1);
assert(!cases.helpHeld.bite && cases.helpHeld.pass>cases.helpHeld.pump);
assert.deepEqual(cases.helpHeld.out,[0,2,'live',2],'原防守人站住，协防堵住出手后找到队友');
assert.deepEqual(kinds(rise),['shot','fake','layup']);
assert.equal(rise.biteStep,1);
assert.deepEqual(rise.blocks.slice(0,1),[rise.bite]);
assert(rise.bite>rise.pump && rise.again>rise.bite && rise.release>rise.again);
assert(rise.guardZ>.4 && rise.releaseZ<.08,'持球人提前起步，球离手时封盖已落下');
assert.deepEqual(rise.out.slice(0,2),[1,4],'假投不记出手，实际终结只记一次');
assert.deepEqual(kinds(stay),['shot','fake','layup']);
assert(!stay.bite && stay.events[2][2]==='power' && stay.again<rise.again && stay.out[0]===1);
// 同站位的种子 1 原本一晃强起。两次都没骗起同一个人后，仍能顶住对抗出手。
const twice = cases.twiceHeld;
assert.deepEqual(kinds(twice),['shot','fake','shot','fake','layup']);
assert.equal(twice.pumps,2);
assert(twice.probes.every(q=>q.id===3 && !q.buffer && q.z===0 && q.bite==null));
assert(twice.again>twice.probes[1].at && twice.release>twice.again && twice.blocks.every(f=>f>twice.again));
assert.equal(twice.events.at(-1)[2],'power');
assert.equal(twice.out[0],1);
assert.deepEqual(kinds(cases.switch),['shot','fake','shot','fake','layup'],'新补防到位可再次试探');
assert.deepEqual(cases.switch.probes.map(p=>p.id),[3,5]);
assert(cases.switch.probes.every(q=>!q.buffer && q.z===0));
assert.equal(cases.switch.biteStep,1);
assert.equal(cases.switch.out[0],1);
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
// 固定哈特和同一名防守人。不能把上一轮积压的跳跃、另一名补防或真投时的封盖认作假投骗跳。
for (const [round, r] of [[2,cases.second],[3,cases.third]]) {
  assert.equal(r.pumps,round);
  assert.deepEqual(kinds(r),[...Array(round).fill(['shot','fake']).flat(),'layup']);
  assert(r.probes.every(q=>q.id===3 && !q.buffer && q.z===0));
  assert.equal(r.biteStep,round);
  assert.equal(r.blocks[0],r.bite);
  assert(r.probes.at(-1).at<r.bite && r.bite<r.again && r.again<r.release);
  assert(r.guardZ>.4 && r.releaseZ<.08 && r.out[0]===1);
}
const {resist, short, deadShot, deadPass}=cases;
assert.equal(resist.pumps,3);
assert(resist.probes.every(q=>q.id===3 && q.bite==null));
assert.equal(resist.events.at(-1)[2],'power');
assert(resist.blocks.every(f=>f>resist.again));
assert.deepEqual(resist.out.slice(0,2),[1,4]);
assert.deepEqual(kinds(short),['shot','fake','layup'],'时间只够一晃，不能照搬相同种子的三晃');
assert(short.release<2.7*60);
for(const r of [deadShot,deadPass]){
  assert.equal(r.pumps,3);
  assert.equal(r.pump,r.dead);
  assert(r.probes.every(q=>q.id===5));
  assert(r.events.every(([,type,v])=>type==='fake'||type==='shot'&&v==='set'));
}
assert.equal(deadShot.biteStep,3);
assert(deadShot.again>deadShot.bite && deadShot.release>deadShot.again && deadShot.out[0]===1);
assert(deadPass.bite==null && deadPass.pass>deadPass.probes.at(-1).at);
assert.deepEqual(deadPass.out,[0,2,'live',1],'对手一直没跳，收球后出球给队友接稳');
console.log('PASS',Object.keys(cases).length,'组，实际离手并接稳',catches,'次');
console.log('PASS 同人二次和三次骗起、三晃未跳强起或转移、停球后投传与时间变化');
console.log('PASS 近筐普通假投、错峰、对抗强起、换人补防、停球、空篮、读秒和夹击分球');
