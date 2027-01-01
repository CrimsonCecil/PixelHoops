// node qa/brain-threat.cjs [--profile file]
// 从录像站位重建，时钟、接球质量和随机数固定。补入变向前的观察帧，正式计数从 CPU 自主接管开始。
'use strict';
if(typeof window==='undefined')require('./brain-teamwork.cjs');
function replay(PH) {
  const {game:g,T3:t,manager:m}=PH, {G,t5:A}=g, {T}=t;
  // 经理人「瓦塞尔等 12-29 13:13」3145 接球举球和「13:08」4011 至 4032 变向过人。位置、速度、朝向、体力、失衡时间，帧号从零开始。
  const frames = {
    3145:[[-2.002,8.58,0.3,-0.328,-2.069,91.968,0],[0.637,12.304,3.16,0.401,0.126,91.829,0],[1.306,13.289,-1.401,-1.089,-2.454,83.043,0],[-3.31,6.178,0,0,-10.246,91.605,0],[1.558,12.323,0,0,5.7,90.263,0.003],[-5.016,8.203,-3.185,-3.391,3.958,92.293,0]],
    4011: [[0,6.979,0.002,-0.843,-1.567,88.602,0],[-6.122,10.929,-0.096,-0.834,-1.571,88.704,0],[6.119,10.933,-0.055,-0.688,-1.571,88.675,0],[0.02,4.669,0.801,0.757,1.572,88.503,0],[-6.801,9.027,-0.042,1.081,1.581,89.112,0],[6.781,8.983,-0.745,-0.695,2.125,88.435,0]],
    4020: [[0.526,5.967,-1.43,-1.301,-0.918,88.801,0.664],[-5.971,10.353,-0.997,-0.753,-2.054,88.678,0],[5.76,9.903,-2.175,-4.129,-2.056,88.645,0],[1.388,5.053,6.671,4.061,1.052,80.148,0],[-7.154,10.19,-2.124,2.66,2.168,82.761,0.103],[5.883,8.144,-3.334,-3.112,3.879,88.653,0]],
    4028: [[0.47,5.915,0,0,-0.311,88.781,0.398],[-6.511,10.763,-2.148,1.917,-3.87,88.654,0],[5.066,9.029,-2.996,-1.809,-2.993,87.972,0],[2.576,6.168,3.5,3.185,1.648,83.732,0],[-7.364,10.599,0.195,0.943,1.733,84.655,0],[5.51,7.82,0.136,0.911,3.75,88.255,0]],
    4029: [[0.47,5.915,0,0,-0.094,88.779,0.364],[-6.577,10.809,-0.7,1.479,-3.675,88.651,0],[4.979,8.953,-2.513,-2.438,-2.706,88.42,0],[2.691,6.282,3.418,3.717,1.294,83.846,0],[-7.354,10.619,0.009,0.413,1.733,84.413,0],[5.524,7.875,0.499,1.863,2.731,88.003,0]],
    4030: [[0.47,5.915,0,0,-0.021,88.777,0.331],[-6.591,10.852,-0.357,1.397,-4.01,88.648,0],[4.894,8.861,-2.783,-2.739,-2.547,88.486,0],[2.794,6.429,2.884,4.522,1.157,83.961,0],[-7.356,10.62,0.042,-0.063,1.733,84.163,0],[5.549,7.96,0.863,2.815,2.121,87.751,0]],
    4031: [[0.47,5.915,0,0,-0.021,88.774,0.298],[-6.592,10.918,0.09,2.17,-4.345,88.646,0],[4.796,8.787,-2.968,-2.035,-2.834,88.234,0],[2.867,6.593,1.939,5.041,1.158,84.409,0],[-7.34,10.595,0.639,-0.965,1.025,83.935,0],[5.587,8.078,1.23,3.766,1.759,87.499,0]],
    4032: [[0.47,5.915,0,0,-0.021,88.772,0.264],[-6.573,11.01,0.773,2.926,-4.68,88.643,0],[4.692,8.738,-3.181,-1.28,-3.122,87.982,0],[2.929,6.762,1.836,5.079,1.183,84.857,0],[-7.304,10.54,1.236,-1.867,0.114,83.707,0],[5.637,8.227,1.597,4.717,1.543,87.247,0]],
  };
  function run(i,{key=i===3145?'jmurray':'cade',quality=.9,seed=721,mode='',clock=23,side=1,draw}={}) {
    const id=3;
    const keys=i===3145?['vassell','lendeborg','mrobinson',key,'hopkins','jokic']:['vassell','lendeborg','mrobinson',key,'drobinson','tolusmith'];
    t.stop();m.cancel();g.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    t.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
    bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
    A.checkStep(2);
    Object.assign(G,{time:30,phase:'live',off:1,score:[13,6],shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
    const P=G.players,h=P[id],marks=new Map();
    function position(n){
      frames[n].forEach(([x,y,vx,vy,face,stam,stun],j)=>{
        if(n===i && j===0 && mode==='rush'){x=-1.6;y=8;vx=-1;vy=-4}
        if(n===i && j===0 && mode==='drop'){x=1;y=10;vx=0;vy=0}
        if(n===i && j===2 && mode==='guard'){x=-5.85;y=8.2;vx=0;vy=0}
        if(n===i && j===2 && mode==='line'){x=-4.35;y=6.81;vx=0;vy=0}
        if(n===i && j===2 && mode==='stay'){x=6.9;y=10;vx=0;vy=0}
        if(n===i && j===2 && mode==='help'){x=2;y=8.6;vx=-1;vy=-.5}
        if(n===i && j===1 && mode==='help'){x=-4;y=10;vx=3;vy=0}

        x*=side;vx*=side;if(side<0)face=Math.PI-face;
        const a=P[j],opp=P[(j+3)%6];
        Object.assign(a,{x,y,z:0,vx,vy,stam,stun,stunK:stun?'daze':null,face,opp,speed:Math.hypot(vx,vy),cd:0,vz:0,action:null,post:false,
          prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
        if(j<3)marks.set(a,opp);
      });
    }
    position(i);
    for(const p of P)p.hasBall=false;
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);
    Object.assign(T,{marks,acquired:29.3,defTeam:0,nextPass:29.7,nextPick:30.8,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
    Object.assign(h,{gotT:29.3,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,post:false,cd:0,mvEndT:29.99,lastMove:'cross',lastMoveT:29.65});
    G.needClear=false;
    if(i===3145){
      Object.assign(T,{acquired:30,lastPass:{from:P[4],to:h,at:30,kind:'chest',fromSpot:{x:1.389*side,y:12.309}}});
      Object.assign(h,{gotT:30,passCatchT:30,catchT:30,catchHold:true,catchDribbled:false,gaUsed:false,passQuality:quality,
        mvEndT:-1,lastMove:null,lastMoveT:-1});
      G.score=[9,6];
      T.brain.reset();
    }else{
      for(const n of [4011,4020,4028,4029,4029,4030,4030,4031,4031]){
        if(n>=i)break;
        position(n);
        if(n>4011 && n<=4028)h.action={type:'move',kind:'cross',mv:'cross',ix:side*.81,iy:.586,t:0,T:.3};
        T.brain.step(h);
      }
      position(i);
    }
    Object.assign(G.ball,{x:h.x,y:h.y,z:1});
    g.seed(seed);
    if(T.pass || t.holder()!==h || !h.hasBall)throw Error('预热已丢失持球权 '+i+' '+key+' '+mode);
    const before=G.score[1],ast=G.stats[id].ast,r={i,mode,key,seed,side,clock,events:[]};
    let last,turn;
    for(let f=0;f<Math.ceil(clock*60)+60&&G.phase==='live' && G.off===1;f++){
      const pass=T.pass;
      t.tick(1/60,{});
      const c=T.brain.last?.[id],act=h.action?.type||c?.route||c?.kind;
      if(r.sent==null && h.action?.type==='layup' && !r.gather)
        r.gather={f,kind:h.action.v,depth:+g.distHoop(h).toFixed(2)};
      if(r.sent==null && h.action?.type==='airPass' && h.action!==turn){
        turn=h.action;
        (r.changes??=[]).push({f,source:turn.source,steps:!!turn.inGather,air:!!turn.fromAir,depth:+g.distHoop(h).toFixed(2)});
      }
      if(r.sent==null && turn && turn!==h.action && !turn.released){
        r.changes.at(-1).cancelled=f;
        turn=null;
      }
      if(act!==last)r.events.push([f,act,c?.why,+Math.hypot(h.x,h.y-12.425).toFixed(2)]);
      if(f===0)r.first=c?.route||c?.kind;
      if(f===0)r.initial=c?.options?.filter(o=>o.route==='clear'||o.kind==='pass'&&!o.blocked).map(o=>[o.route||o.kind,o.to,+o.value.toFixed(2),o.blocked]);
      if(f===0){
        const shot=c?.options?.find(o=>o.kind==='shot');
        const routes=c?.options?.filter(o=>o.kind==='pass' && !o.blocked && o.to===5) || [];
        const best=routes.sort((a,b)=>b.net-a.net)[0];
        if(best)r.comparison={self:shot?.selfThreat,room:shot?.selfRoom,net:best.net,margin:best.threshold,extra:best.extra};
      }
      last=act;
      if(i===3145 && mode==='rush' && P[5].action?.type==='shot' && P[5].hasBall) {
        const room=Math.hypot(P[5].x-h.x,P[5].y-h.y);
        r.minSpacing=Math.min(r.minSpacing??Infinity,+room.toFixed(3));
        if(c?.route==='balance')r.balance=(r.balance||0)+1;
      }
      if(draw)draw(f,G,r);
      if(T.pass!==pass && T.pass?.from===h&&r.sent==null){
        r.sent=f;r.to=T.pass.to.id;r.sendWhy=c?.why;r.airPass=!!T.pass.air;
        r.turnLead=c?.turnLead||0;r.flash=T.pass.flash;r.target=T.pass.delivery;
        if(r.airPass && turn && h.action===turn && turn.released)r.dish=r.changes.at(-1);
      }
      if (T.pass?.from===h && T.pass.t>=0 && r.leave==null){
        r.leave=f;r.depth=+g.distHoop(h).toFixed(2);
      }
      if(T.pass && pass!==T.pass){r.passes??=[];r.passes.push([f,T.pass.from.id,T.pass.to.id]);}
      if(pass?.from===h&&T.pass!==pass&&r.caught==null){
        r.caught=t.holder()===pass.to&&T.lastPass?.to===pass.to;
        if(r.caught)r.catch=[f,+pass.to.x.toFixed(2),+pass.to.y.toFixed(2)];
        if(!r.caught)break;
      }
      if(G.lastShot){
        // 离手后仍可能被封盖，等到得分或球权变化后按同一次出手结算。
        const s=G.lastShot;
        r.release=f;
        // 战斧、抛投、上下步的显示名不能判断究竟是谁以哪类动作出手。
        const finisher=P[s.who];
        r.releaseAction=finisher?.action?.type;
        r.selfLayup=s.who===id && finisher===h && h.action?.type==='layup' &&
          h.action.released===true && r.gather?.f<f && r.sent==null && !r.passes?.length;
        for(let j=1;j<=120 && G.phase==='live' && G.off===1 && G.score[1]===before && !s.blocked && !t.holder();j++){
          t.tick(1/60,{});
          if(draw)draw(f+j,G,r);
          r.end=f+j;
        }
        r.shot=[s.name,+s.contest.toFixed(2),s.made,s.pts,s.who];
        r.blocked=!!s.blocked;
        r.scored=G.score[1]-before;
        break;
      }
    }
    r.ast=G.stats[id].ast-ast;
    return r;
  }
  return run;
}

function checkThreat(PH){
  const run=replay(PH), rows=[];
  function trial(i,side,mode='',key) {
    const r=run(i,{mode,side,key});
    rows.push(r);
    return r;
  }
  function check(r,ok){if(!ok)throw Error(JSON.stringify(r))}
  for(const side of [1,-1]){
    const m=trial(3145,side);
    check(m,m.first==='pass' && m.sent===0 && m.to===5 && m.caught && m.catch[0]<30);
    check(m,m.comparison?.extra && m.comparison.net>m.comparison.self+m.comparison.margin);
    const drop=trial(3145,side,'drop'), curry=trial(3145,side,'','curry');
    for(const r of [drop,curry])check(r,r.sent==null && r.shot?.[4]===3 && r.shot[3]===3 && r.shot[1]<.3);
    check(curry,curry.comparison && !curry.comparison.extra && curry.comparison.self>m.comparison.self);
    const rush=trial(3145,side,'rush');
    check(rush,rush.first==='pass' && rush.sent===0 && rush.leave<=10 && rush.catch?.[0]<30);
    check(rush,rush.turnLead>0 && rush.turnLead<=.06 && !rush.flash);
    check(rush,rush.minSpacing>3 && rush.balance>0);
    check(rush,rush.caught && rush.to===5 && rush.shot?.[4]===5 && rush.shot[3]===3 && rush.shot[1]===0);
    for(const mode of ['guard','line']){
      const r=trial(3145,side,mode);
      check(r,r.first!=='pass' && (r.sent==null || r.sent>15));
    }
    const c=trial(4032,side), free=trial(4029,side,'stay'), help=trial(4032,side,'help');
    check(c,c.first==='clear' && c.sent>10 && c.caught && c.events.some(e=>e[3]<5.6));
    check(c,c.gather?.f<c.dish?.f && c.dish.source==='layup' && c.dish.depth<3.4 && c.airPass &&
      c.leave>c.dish.f && c.depth<3.1 && c.to===5 && c.catch[0]>c.leave);
    if(c.gather.kind==='euro')check(c,c.dish.f-c.gather.f>=10 && c.depth<2.5);
    // 关闭突破倾向时只看评分，不能借单补记忆压下已经明显占优的传球。
    const K=PH.game.K,prior={t3oKickGap:K.t3oKickGap,t3JpP1:K.t3JpP1,t3JpP2:K.t3JpP2};
    try {
      K.t3oKickGap=0;
      const direct=run(4032,{side});
      direct.gap=0;rows.push(direct);
      check(direct,!direct.gather && direct.sent===18 && direct.to===5 && direct.depth>4 && direct.caught);
      Object.assign(K,prior,{t3JpP1:0,t3JpP2:0});
      const ground=run(4032,{side});
      ground.noDish=true;rows.push(ground);
      check(ground,!ground.gather && ground.sent===18 && ground.to===5 && ground.depth>4 && ground.caught);
    } finally { Object.assign(K,prior); }
    const late=run(4032,{clock:3,side});
    rows.push(late);
    check(late,late.caught && !late.gather && late.sent<c.sent && late.depth>4);
    const strong=trial(4032,side,'','lebron');
    const retry=strong.changes?.find(x=>x.cancelled<strong.sent);
    check(strong,strong.gather && (strong.caught && (strong.airPass ? strong.dish?.source==='layup' :
      retry && !strong.dish && strong.leave>=strong.sent) ||
      strong.sent==null && strong.shot?.[4]===3 && strong.selfLayup && strong.shot[3]===2));
    check(free,free.first==='clear' && free.sent==null && free.shot?.[4]===3 && free.selfLayup && free.shot[3]===2);
    check(help,help.to===4 && help.first==='angle' && help.sent===2 && help.passes[0].join(',')==='2,3,4' && help.caught && help.catch[0]===38);
  }
  PH.T3.stop();PH.manager.cancel();
  return rows;
}
if(typeof module!=='undefined' && require.main===module)console.log(JSON.stringify(checkThreat(PH)));
