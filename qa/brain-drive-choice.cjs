// 经理人三对三传投选择。node qa/brain-drive-choice.cjs [--profile file]
'use strict';
if (typeof window === 'undefined') require('./brain-teamwork.cjs');
function driveChoice(PH) {
  const {game:g,T3:t,manager:m}=PH, {G,t5:A}=g, {T}=t;
  // 录像帧号。依次为平面位置、速度、朝向、体力、失衡剩余秒数。
  const frames = {
    3068: [[-5.019,9.02,4.06,-2.517,-12.526,80.909,0],[-3.356,6.118,0,0,-6.246,90.469,0],[3.351,6.127,-1.311,-1.003,-8.771,79.065,0],[-4.989,10.232,0,0,-8.385,74.632,0.253],[-3.155,7.065,0.824,-0.122,6.328,91.703,0],[3.573,7.967,-3.766,1.128,-9.716,91.308,0]],
    3077: [[-3.316,9.66,5.877,4.901,-11.938,78.992,0],[-3.952,7.078,-3.601,5.808,-4.174,88.572,0],[3.771,6.451,3.665,2.815,-11.707,80.677,0],[-4.964,10.223,0.747,-0.241,-8.225,74.632,0],[-3.202,7.67,-1.788,3.731,8.301,91.679,0],[2.091,9.039,-5.35,4.421,-10.115,90.202,0]],
    3082: [[-2.362,10.489,4.865,5.415,-11.83,77.927,0],[-4.552,8.047,-3.601,5.808,-4.158,87.387,0],[4.382,6.92,3.665,2.815,-11.894,82.917,0],[-4.665,10.041,2.372,-2.589,-7.112,74.632,0],[-3.471,8.297,-0.469,3.016,7.338,91.027,0],[1.181,9.791,-5.563,4.599,-10.116,89.517,0]],
    1757: [[-5.579,8.107,-1.383,3.923,1.536,93.487,0],[3.139,8.281,0,0,2.24,77.692,0],[6.489,11.012,2.072,4.131,1.307,94.825,0],[-5.058,9.018,1.442,-4.456,-7.541,95.053,0],[3.662,9.611,0.2,0.124,0.194,95.231,1.073],[5.404,10.835,1.491,1.903,-9.333,95.051,0]],
    2690: [[-2.91,6.531,-3.549,4.878,1.92,88.441,0],[-7.312,11.424,2.226,3.553,1.174,91.657,0],[5.431,7.977,-0.041,2.11,2.343,90.672,0],[-0.15,5.842,0.414,-0.376,-2.227,92.481,1.089],[-5.882,10.199,-2.078,3.026,-3.802,92.83,0],[4.9,8.832,-2.58,-2.24,-2.629,92.553,0]],
    6606: [[4.342,6.988,-1.906,-1.639,-9.11,83.175,0],[-5.548,8.227,0,0,-18.798,82.297,0],[-3.029,6.15,-2.722,-1.206,3.639,67.754,0],[4.156,7.766,-0.6,-0.389,16.999,83.547,0],[-5.246,8.968,0.756,-0.401,4.746,83.446,0],[-1.888,8.045,-3.349,-2.228,10.454,83.51,0]],
    6637: [[5.785,9.416,3.039,6.573,-5.146,78.939,0],[-6.857,11.701,-0.412,1.164,-16.938,82.197,0],[0.884,8.683,3.252,4.752,1.121,46.47,0],[4.216,8.091,2.185,4.519,19.97,83.453,0],[-5.909,10.721,-1.823,4.611,1.947,83.354,0],[0.164,10.02,0.607,3.271,11.489,83.418,0]],
  };
  function run(i,{key,seed=721,mode='',kick,trace=false,clock=16}={}) {
    const id=i>=6606?2:i===1757?1:0;
    const keys=['hrosede01','harden','hartenstein','y2008BOS_rallen','y2008BOS_pierce','y2008BOS_garnett'];
    if(key)keys[id]=key;
    t.stop();m.cancel();g.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    t.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
    A.checkStep(2);
    Object.assign(G,{time:30,phase:'live',off:0,shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
    const P=G.players,h=P[id],marks=new Map();
    if(kick!=null)h.arch={...h.arch,tend:{...h.arch.tend,play:{...h.arch.tend?.play,kick}}};
    function position(n){
      frames[n].forEach(([x,y,vx,vy,face,stam,stun],j)=>{
        const a=P[j],opp=P[(j+3)%6];
        Object.assign(a,{x,y,z:0,vx,vy,stam,stun,stunK:stun?'fall':null,face,opp,speed:Math.hypot(vx,vy),cd:0,vz:0,action:null,post:false,
          prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
        if(j>=3)marks.set(a,opp);
      });
    }
    position(i);
    for(const p of P)p.hasBall=false;
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);
    Object.assign(T,{marks,acquired:27.45,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
    Object.assign(h,{gotT:27.45,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,post:false,cd:0,mvEndT:29.99,lastMove:'cross',lastMoveT:29.65});
    G.needClear=false;
    if(id===2)G.clearOk=30-(i-6604)/30;
    const still=(p,x,y)=>Object.assign(p,{x,y,vx:0,vy:0,speed:0,stun:0});
    // 让持球人先看见原对位，再回到录像收招位置。动作选择、传球路线和结算交给原引擎。
    if(i!==6606){
      if(i<3000&&id===0)h.face=.75;
      if(id===2){position(6606);h.face=.89;}
      else if(i>3000)position(3068);
      if(i<3000||id===2)h.action={type:'move',kind:'cross',mv:'cross',ix:-1,iy:0,t:0,T:.3};
      T.brain.step(h);
      position(i);
    }
    if(mode==='free')still(P[5],6,6);
    if(mode==='deny')still(P[4],P[2].x-.4,P[2].y+.2);
    if(Array.isArray(mode))still(P[3],h.x+mode[0],h.y+mode[1]);
    if(mode==='closed'){still(P[3],P[1].x+.35,P[1].y);still(P[4],P[2].x-.35,P[2].y);}
    if(mode==='inside'){still(P[2],.5,12.65);still(P[5],-1.5,11.1);}
    if(mode==='alone')for(let j=3;j<6;j++)still(P[j],j,4);
    g.seed(seed);
    const r={i,key:keys[id],mode,kick:g.playProfile(h.arch).kick,events:[]};
    let prev;
    const start={x:h.x,y:h.y};
    for(let f=0;f<200&&G.phase==='live'&&G.off===0;f++){
      const pass=T.pass;
      t.tick(1/60,{});
      if(T.dish?.from===h)r.dish=T.dish.to.id;
      const c=T.brain.last?.[id],decision=c?.route||c?.kind;
      if(c?.kickChoice){r.choice??=c.kickChoice;if(r.choice.roll!==c.kickChoice.roll)throw Error('同一次突破重抽');}
      if(r.sent==null&&decision!==prev){
        r.events.push([f,decision,c?.why]);
        if(trace&&f<10)console.log(f,c?.options?.map(o=>[o.kind,o.to,+o.value.toFixed(2),o.blocked||o.why,...[o.receiveSpace,o.passLine,o.passLimit,o.likelyGap].filter(Number.isFinite).map(v=>+v.toFixed(2))]));
      }
      prev=decision;
      if(T.pass?.from===h&&r.sent==null){r.sent=f;r.to=T.pass.to.id;r.ex=!!T.pass.route?.exchange;}
      if(pass?.from===h&&T.pass!==pass){r.caught=t.holder()===pass.to&&T.lastPass?.to===pass.to;break;}
      if(G.lastShot){const s=G.lastShot;r.shot=[s.name,s.contest,s.made];break;}
    }
    r.travel=Math.hypot(h.x-start.x,h.y-start.y);
    return r;
  }
  return run;
}
if(typeof module!=='undefined')module.exports=driveChoice;

function checkDriveChoice(PH, count=100) {
  const run=driveChoice(PH);
  const check=(ok,r)=>{if(!ok)throw Error(JSON.stringify(r));};
  const open=run(2690),alone=run(2690,{mode:'alone'}),close=run(2690,{mode:[2.7,.5]});
  for (const r of [open,alone]) check(r.shot?.[0]==='急停跳投' && !r.shot[1] && r.travel<.65,r);
  check(close.events[0][1]==='drift' && close.shot?.[0]==='漂移跳投' && close.travel>.85,close);
  const harden=run(1757);
  check(harden.shot && !harden.shot[1] && harden.sent==null,harden);
  const centers=['hartenstein','gafford','jokic'].map(key=>run(6606,{key}));
  for (const r of centers.slice(0,2)) check(r.events[0][1]==='offer' && r.caught && !r.shot,r);
  check(centers[0].ex && centers[0].sent<35 && centers[2].events[0][1]==='clear',centers);
  const wall=run(6637), lane=run(6637,{mode:'free'});
  check(wall.caught && wall.to===0 || wall.shot?.[0]==='抛投',wall);
  check(lane.shot && lane.travel>2 && lane.sent==null,lane);
  const closed=run(3077,{kick:1,mode:'closed'}),free=run(3077,{kick:1,mode:'free'});
  for (const r of [closed,free]) check(!r.choice && r.sent==null && r.shot,r);
  const inside=run(3077,{kick:1,mode:'inside'}),deny=run(3077,{kick:1,mode:'deny'});
  check(inside.to===2 && inside.caught && deny.to===1 && deny.caught,[inside,deny]);
  const high=run(3077,{key:'harden'}), low=run(3077);
  check(high.kick>low.kick && high.choice?.roll===low.choice?.roll && high.caught && low.shot,[high,low]);
  const counts=[];
  for (const kick of [0,undefined,1]) {
    const n=kick==null?count:8;
    const rows=Array.from({length:n},(_,j)=>run(3077,{seed:721+17*j,kick}));
    for(const r of rows) {
      check(r.choice && r.choice.chance===(kick??.5),r);
      check(r.choice.roll<r.kick ? r.sent!=null && r.to===r.choice.to : r.sent==null && r.shot,r);
    }
    const sent=rows.filter(r=>r.sent!=null).length;
    if(kick==null && n>=100)check(Math.abs(sent/n-.5)<.15,{n,sent});
    counts.push({kick:kick??.5,n,sent,caught:rows.filter(r=>r.caught).length,
      shot:rows.filter(r=>r.shot).length,made:rows.filter(r=>r.shot?.[2]).length});
  }
  PH.T3.stop(); PH.manager.cancel();
  return {counts,centers:centers.map(r=>[r.key,r.sent,r.ex,r.caught]),shots:[open.shot,close.shot,wall.shot],wallTo:wall.to};
}
if(typeof module!=='undefined' && require.main===module)console.log(checkDriveChoice(PH));
