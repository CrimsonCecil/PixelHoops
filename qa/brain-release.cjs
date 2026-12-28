// node qa/brain-release.cjs [--profile file]
// 固定突破速度、左右接应与盯防，比较同一人的两条线路，另换持球人或护筐人。
// 仅摆初始局面，之后从经理人实战读取选择、位移、接稳或离手结果。
'use strict';
if (typeof window==='undefined') require('./brain-teamwork.cjs');

function releaseTrial(PH) {
  const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
  return function run(arch,guard,drop,clock=14) {
    T3.stop();
    m.cancel();
    game.seed(721);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    const slots=[arch,'portis','strus',guard,'jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
    T3.start({...config,clock:24,target:21,replay:false,brain:true,slots},bench);
    A.checkStep(2);
    Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,
      banner:null,needClear:false,clearOk:null,lastShot:null});
    const P=G.players,h=P[0],line=A.HOOP.y-3.42,marks=new Map();
    const at=[[0,line],[-5.6,9.1],[5.6,9.1],drop?[0,line+1.88,.8]:[.12,line+1.75,.9],[-5.12,9.6],[5.12,9.6]];
    P.forEach((p,i)=>{
      const [x,y,vy=0]=at[i],opp=P[(i+3)%6];
      Object.assign(p,{x,y,vx:0,vy,speed:Math.abs(vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
        opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
      if(i>=3)marks.set(p,opp);
    });
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);
    G.needClear=false;
    Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
    Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,vy:4.8,speed:4.8});
    if(!drop)Object.assign(P[3],{vx:2.65,speed:Math.hypot(2.65,.9)});
    for(const p of P){
      const target=p===h?A.HOOP:p.tm===0?h:p.opp;
      p.face=Math.atan2(target.y-p.y,target.x-p.x);
    }
    game.seed(721);
    const r={arch,guard,drop,clock,travel:0};
    for(let f=0;f<260&&G.phase==='live';f++){
      const old=T.pass;
      T3.tick(1/60,{});
      const c=T.brain.last?.[0];
      if(!f){r.first=c?.route||c?.kind;r.step=c?.finishPick?.v}
      r.travel=Math.max(r.travel,+Math.hypot(h.x,h.y-line).toFixed(2));
      if(T.pass?.from===h)r.to=T.pass.to.id;
      if(old?.from===h && T.pass!==old) {
        r.caught=T3.holder()===old.to && T.lastPass?.to===old.to;
        r.end=f;
        break;
      }
      if(G.lastShot){
        const s=G.lastShot;
        r.shot=s.name;r.contest=+(s.effectiveContest??s.contest).toFixed(3);r.end=f;
        break;
      }
    }
    return r;
  };
}
function verifyRelease(PH){
  const test=releaseTrial(PH),rows=[];
  const c1=PH.game.K.shotJump===.15 && PH.game.K.foulJump===.08;
  const check=(r,ok,why)=>{if(!ok)throw Error(why+' '+JSON.stringify(r))};
  for (const drop of [false,true]) {
    const weak=test('hsloanje01','curry',drop),wall=test('hsloanje01','castle',drop);
    const tall=test('hsloanje01','wemby',drop),strong=test('giannis','castle',drop);
    const late=test('hsloanje01','wemby',drop,1.4);
    for(const r of [weak,strong]){
      check(r,r.step===(drop?'hop':'euro') && r.travel>1.5 && r.contest<.4 &&
        r.shot.includes(drop?'跳步':'欧洲步'),'错位可以直接用原脚步，真正绕开并出手');
    }
    for (const r of [wall,tall]){
      check(r,!r.step && r.first!=='shot' && r.travel>1 && r.end>20 && (r.caught||r.shot),
        '强防守前要先改变进攻角度，保留真实出球或离手');
      if(c1)check(r,r.caught || r.contest<.7,'广州参数下换角度后应送到队友手上，或降低离手干扰');
    }
    if(c1)check(tall,tall.caught && !tall.shot,'正面长人封筐，传球人转移后接应人要接稳');
    check(late,late.shot && late.end<late.clock*60,'读秒要保留能及时离手的机会');
    rows.push(weak,wall,tall,strong,late);
  }
  PH.T3.stop();PH.manager.cancel();
  return rows;
}
if(typeof module!=='undefined'){
  module.exports=releaseTrial;
  if(require.main===module)for(const r of verifyRelease(PH))console.log(JSON.stringify(r));
}
