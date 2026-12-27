// node qa/brain-guard-gap.cjs [--profile file] [--root path] [--report]
'use strict';
const assert=require('node:assert/strict'), path=require('node:path');
const arg=k=>process.argv[process.argv.indexOf(k)+1];
require(path.join(process.argv.includes('--root') ? path.resolve(arg('--root')) : path.join(__dirname,'..'),'qa','brain-teamwork.cjs'));
const {game:gm,T3}=PH, {G,t5:A}=gm,{T}=T3, dt=1/60;
const report=process.argv.includes('--report'), rd=n=>+n.toFixed(3);
function start(off,def,brain=true){
  T3.stop(); gm.seed(27351);
  const slots=[off,'strus','duren',def,'hart','ad'].map((arch,i)=>({arch,role:i===3?'cpu':'human'}));
  T3.start({slots,local:0,clock:24,brain,replay:false,target:999});
  assert.equal(!!T.brain,brain);
  return G.players;
}
// 只摆回合起始站位和动作。球员、比分、比赛历史与引擎随机流来自同一场对局。
function setup(P,{trial='read',depth=7.3,stam=92,seed=1}={}) {
  const [h,,,d]=P,y=A.HOOP.y-depth;
  G.time+=1;
  Object.assign(G,{phase:'live',off:0,shotClock:20,needClear:false,clearOk:null,chk:null,intro:null,ft:null,tape:null,freeze:0,banner:null});
  const spots=[[0,y],[-6.4,8.1],[6.35,9.3],[trial==='drive'?3:0,y+(trial==='shoot'?1.04:1.9)],[-5.5,11.9],[6.0,10.8]];
  P.forEach((p,i)=>{
    const [x,y]=spots[i];
    Object.assign(p,{x,y,z:0,vx:0,vy:0,vz:0,stam:i===3?stam:95,speed:0,cd:0,stun:0,action:null,off:false,opp:P[(i+3)%6],hasBall:i===0,
      prev:A.zeroInp(),face:p.tm?-Math.PI/2:Math.PI/2,gotT:G.time,gather:false,post:false,dribDead:false,passCatchT:null,catchDribbled:true,screen3:false,screenSlow3:0,knock:null});
    Object.assign(p.ai,{dm:null,hx:p.opp.x,hy:p.opp.y,rx:null,trackAt:null,stealPlan:null,hold:false});
  });
  Object.assign(G.ball,{state:'held',holder:0,x:0,y,z:1,dead:false,shot:null,wasShot:false,lastTouch:0,noPick:0});
  Object.assign(T,{marks:new Map(P.slice(3).map(q=>[q,q.opp])),defTeam:1,acquired:G.time,nextPick:G.time+100,nextPass:G.time+1.4,
    switchRule:'stay',show:null,swap:null,cover:null,pick:null,pass:null,passQueue:null,request:null,lastPass:null,guardFrames:[]});
  gm.seed(seed);
}
function tick(o={}){T3.tick(dt,{0:{...A.zeroInp(),...o}})}
function gap(P,opt){
  setup(P,opt); const [h,,,d]=P;
  for(let f=0;f<60;f++)tick();
  assert(h.hasBall && d.opp===h);
  return {gap:rd(Math.hypot(h.x-d.x,h.y-d.y)),aim:rd(d.ai.dm.liveGap),stance:d.ai.dm.stance,trend:rd(h.attackTrend||0)};
}
function sample(P,trial,seed=7755){
  setup(P,{trial,seed});
  const [h,w]=P, prev=G.lastShot;
  for(let f=0;f<150 && G.phase==='live';f++){
    const d=gm.distHoop(h);
    if(trial==='shoot')tick({a1:f<17});
    else if(d>4.03) tick({my:1,sprint:true});
    else tick({pass:true,to:w,passKind:'chest'});
    if(trial==='shoot' && G.lastShot!==prev && G.lastShot.who===0 && G.ball.state!=='shot')break;
    if(trial==='drive' && w.hasBall)break;
  }
  if(trial==='shoot'){
    assert(G.lastShot!==prev && G.lastShot?.who===0 && G.lastShot.zone==='three','确实离手三分');
    return G.lastShot.made?'made':'miss';
  }
  assert(w.hasBall && prev===G.lastShot,'突破到位后分球，由队友接稳');
  return 'kick';
}
function history(def='caruso',brain=true) {
  const P=start('booker',def,brain);
  const before=gap(P),events=[];
  for(let i=0;i<4;i++) events.push(sample(P,'shoot'));
  const shoot=gap(P);
  for(let i=0;i<4;i++) events.push(sample(P,'drive'));
  const drive=gap(P);
  return {def,before,shoot,drive,events};
}
const arms=['curry','booker','morant','shaq'].map(off=>({off,...gap(start(off,'caruso'))}));
console.log('同站位换投手',JSON.stringify(arms));
const hist=[history('caruso'),history('harden')];
console.log('同一投手换领防',JSON.stringify(hist));
// 比赛中实际球员间距受碰撞半径约束，不能只检查 AI 目标。用同一组种子固定原有盯人姿态。
// 外投全部未进，之后每次突破都由队友接稳，期间不给进攻人记得分。
const old=history('caruso',false), tired=gap(start('curry','caruso'),{stam:14});
const mid=gap(start('booker','caruso'),{depth:5.55});
console.log('原版、疲劳、中投',JSON.stringify({old,tired,mid}));
for(const f of [...hist,old]) assert.deepEqual(f.events,['miss','miss','miss','miss','kick','kick','kick','kick']);
if(!report){
  const [quick,guard]=hist;
  const [great,good,drive,post]=arms;
  assert(great.gap+.15<good.gap && good.gap+.1<drive.gap && drive.gap+.2<post.gap,'外线威胁必须反映到实际间距');
  assert(mid.gap+.1<good.gap,'同一持球人进入擅长的中投区，距离要随站位收窄');
  assert(tired.aim>great.aim && tired.gap>great.gap,'疲劳防守人不能保持相同的上提幅度');
  for (const r of hist) {
    assert(r.shoot.gap<r.before.gap-.15 && r.drive.gap>r.shoot.gap+.2,'连续三分打铁也要上提，连续突破分球后重新退防');
    assert(r.shoot.trend<0 && r.drive.trend>0,'近期选择逆转后不继承错误预判');
  }
  assert(quick.before.gap-quick.shoot.gap>guard.before.gap-guard.shoot.gap+.03,'同对手的判断与执行仍有球员差异');
  assert(old.before.gap===old.shoot.gap && old.before.gap===old.drive.gap,'原版未得分时不能引入新记忆');
}

// 不能只在持球人停住不动时才调整。验证实际横运两米后的主防位置。
function moving(choice) {
  const P=start('booker','caruso');
  if(choice) for(let i=0;i<4;i++) sample(P,choice);
  setup(P);
  const [h,,,d]=P;
  for(let f=0;f<46;f++) tick({mx:.7});
  assert(h.hasBall && d.opp===h && h.x>2);
  return rd(Math.hypot(h.x-d.x,h.y-d.y));
}
const lateral=[moving('shoot'),moving(null),moving('drive')];
if (!report) assert(lateral[0]+.18<lateral[1] && lateral[1]+.18<lateral[2], '跟随横移仍延续最近的投突判断');
console.log('横运时的追投、正常、放突间距',lateral);
