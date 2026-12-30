// 经理人「吹杨等 12-30 13:52 (2)」30 Hz 录像，零基，重新初始化观察与运球状态。
'use strict';
const keys=["trae","ginobili","kat","y2022OKC_dort","y1995SEA_hkempsh01","chet"];
const scenes={
  "3099":{"h":3,"t":103.317,"s":[10,12],"p":[
    [-1.784,6.314,0.728,-0.051,-2.16,93.191,0],
    [-2.091,7.937,-2.365,3.018,-2.445,92.95,0],
    [5.72,9.347,-2.684,-4.078,-2.153,92.831,0],
    [-4.225,6.277,-2.911,5.043,1.834,92.324,0],
    [-1.863,5.518,0.863,0.048,-0.164,92.682,0],
    [5.526,7.894,-1.122,-1.009,3.992,90.106,0]]},
  "3317":{"h":3,"t":110.583,"s":[10,12],"p":[
    [-0.695,7.999,-3.053,1.162,10.414,92.51,0],
    [-2.148,8.664,-1.881,0.843,-2.19,92.258,0],
    [3.162,12.226,4.874,-0.295,-6.344,92.037,0],
    [-3.704,6.479,0,0,2.371,92.097,0],
    [-1.419,6.519,-3.026,3.671,8.764,92.514,0],
    [5.794,12.052,4.782,-0.79,-0.082,92.031,0]]},
};
function replayClose(PH,begin,i,{mode='',key='',clock=14,seed=721,draw=null}={}){
  const {game,T3}=PH,{G,t5:A}=game,{T}=T3,sc=scenes[i],id=sc.h,team=+(id>=3);
  const ks=keys.slice();if(key)ks[id]=key;
  begin(ks,seed,'auto');
  A.checkStep(2);
  Object.assign(G,{time:sc.t,phase:'live',off:team,score:sc.s.slice(),shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[id],marks=new Map();
  P.forEach((p,j)=>{
    const [x,y,vx,vy,face,stam,stun]=sc.p[j],opp=P[(j+3)%6];
    Object.assign(p,{x,y,vx,vy,face,stam,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(p.tm!==team)marks.set(p,opp);
  });
  const defs=P.filter(p=>p.tm!==team),gap=()=>Math.min(...defs.map(p=>Math.hypot(h.x-p.x,h.y-p.y)));
  if(mode==='open')for(const p of defs)if(Math.hypot(h.x-p.x,h.y-p.y)<4)Object.assign(p,{x:(p.id%3-1)*1.3,y:11,vx:0,vy:0,speed:0});
  if(mode==='press')Object.assign(P[1],{x:h.x+.78,y:h.y+1.55,vx:-1.2,vy:-3.4,speed:Math.hypot(1.2,3.4)});
  if(mode==='down')for(const p of defs)if(Math.hypot(h.x-p.x,h.y-p.y)<3.5)Object.assign(p,{stun:1.4,stunK:'fall'});
  Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:sc.t-2,defTeam:1-team,nextPass:sc.t-.5,nextPick:sc.t+.7,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  Object.assign(h,{gotT:sc.t-1.5,passCatchT:-99,catchT:-99,catchHold:false,catchDribbled:true,gaUsed:false,dribDead:false,gather:false,cd:0});
  // 3317 是霍姆格伦传来后的首拍。来球质量、前序视线和运球记忆没有保存在录像里。
  if(i===3317){
    Object.assign(T,{lastPass:{from:P[5],to:h,at:sc.t,kind:'chest'}});
    Object.assign(h,{gotT:sc.t,passCatchT:sc.t,catchT:sc.t,catchHold:true,catchDribbled:false,passQuality:.8});
  }
  if(mode!=='original')h.face=Math.atan2(A.HOOP.y-h.y,-h.x);
  T.brain.reset();game.seed(seed);
  const r={i,id,mode,key:ks[id],clock,gap:gap(),events:[]};
  for(let f=0;f<200&&G.phase==='live'&&G.off===team;f++){
    const prev=h.action,pass=T.pass;
    T3.tick(1/60,{});
    if(draw)draw(f,G);
    const c=T.brain.last?.[id],sh=c?.options?.find(q=>q.kind==='shot');
    if(!f){r.first=c.route||c.kind;r.read=sh;r.choice=c.why;r.win=c.value}
    if(h.action&&h.action!==prev)r.events.push([f,h.action.type,h.action.mv||h.action.v||h.action.kind,gap()]);
    if(T.pass?.from===h&&r.sent==null){r.sent=f;r.to=T.pass.to.id}
    if(pass?.from===h && pass!==T.pass)r.caught=pass.to.hasBall && T.lastPass?.from===h && T.lastPass.to===pass.to;
    if(G.lastShot&&!r.shot)r.shot=[f,G.lastShot.who,G.lastShot.name,G.lastShot.effectiveContest??G.lastShot.contest,gap()];
  }
  r.score=G.score;
  return r;
}

// 与最近人距离一起记录实际离手干扰。固定防守下只改变射手，或保持射手只移动防守人。
function checkStop(PH,begin,profile){
  const result=[];
  for (const frame of [3099,3317]) {
    const test=opts=>{const r=replayClose(PH,begin,frame,opts);result.push(r);return r};
    const guarded=test({}), open=test({mode:'open'}), down=test({mode:'down'});
    const fast=test({key:'curry'}), clock=test({clock:.78});
    const verify=(r,ok)=>{if(!ok)throw Error(JSON.stringify(r))};
    if(frame===3099){
      verify(guarded,guarded.read.closeout>.75 && guarded.first!=='shot' &&
        guarded.events.some(e=>e[1]==='dunk') && guarded.shot?.[1]===guarded.id);
    }else{
      // 正面补防已经赶向出手点。要看实际调整，不能只等几帧又合球顶投。
      verify(guarded,guarded.first==='arcSlide' && guarded.read.closeout>.8 &&
        guarded.events.some(e=>e[1]==='move') && (!guarded.shot || guarded.shot[0]>60));
      // C1 横移向中路，改传需接稳。默认档保留自己突破后的低干扰终结。
      if(profile)verify(guarded,guarded.to===5 && guarded.sent>0 && guarded.caught);
      else verify(guarded,guarded.shot?.[1]===guarded.id && guarded.shot[3]<.25 &&
        guarded.events.some(e=>e[1]==='layup'));
      // 用录像里接球时的实际朝向复算，余光间隔不应让刚看到的回扑消失一拍。
      const turn=test({mode:'original'});
      verify(turn,turn.first==='arcLook' && turn.events.some(e=>e[1]==='move') &&
        (profile ? turn.shot?.[0]>60 && turn.shot[1]===turn.id && turn.shot[3]<.25 : turn.to===5 && turn.caught));
      const tight=test({mode:'press'});
      verify(tight,tight.first!=='shot' && (!tight.shot || tight.shot[0]>32 || tight.shot[1]!==tight.id));
    }
    for (const r of [open,down,fast,clock])
      verify(r,r.first==='shot' && r.shot?.[1]===r.id && r.events[0][1]==='shot');
    verify(fast,fast.shot[0]<open.shot[0] && fast.shot[3]<.3);
    verify(open,open.shot[3]===0 && down.shot[3]===0);
  }
  return result;
}
if(typeof module!=='undefined' && require.main===module && !process.argv.includes('--switch')){
  const {begin}=require('./brain-handles.cjs');
  console.log(JSON.stringify(checkStop(PH,begin,process.argv.includes('--profile'))));
}

// 独立 C1 进程，从跳球到目标进攻段。保留完整观察历史，验证转头时不会漏掉正在横滑回扑的换防人。
if(typeof module!=='undefined' && require.main===module && process.argv.includes('--switch')){
  const {start}=require('./brain-teamwork.cjs');
  require('../js/managerjump.js');
  const {game:{G},T3}=PH;
  for(const [index,after,limit] of [[151,920,1300],[144,9180,9500]]){
    start(keys,'auto',6013+47*index,21);
    let shot;
    for(let f=0;f<limit && !shot;f++){
      const old=G.lastShot;
      T3.tick(1/60,{});
      if(f>after && G.lastShot!==old && G.lastShot?.who===3)
        shot={f,name:G.lastShot.name,zone:G.lastShot.zone,contest:G.lastShot.effectiveContest??G.lastShot.contest};
    }
    if(!shot || shot.zone!=='lay' || !(shot.contest<.3))throw Error(JSON.stringify({index,shot}));
    console.log(index,shot);
  }
}
