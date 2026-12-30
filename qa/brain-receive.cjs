// node qa/brain-receive.cjs [--profile file]
// 取 #630 自然局 160、163、167 和 #635 场 163 的站位做固定对照。重置记忆和对抗状态，不保证沿用原局结果。
// 依次为 x / y / vx / vy / 面向 / 体力 / 硬直 / 高度 / 垂速。
// 在当前大脑下重新观察，真实对抗、接球、走步、出手和统计均由比赛推进。
'use strict';
if(typeof window==='undefined')require('./brain-teamwork.cjs');
function runReceive(PH) {
  const {game:g,T3:t,manager:m}=PH,{G,t5:A}=g,{T}=t;
  const plays={
    3529:{keys:['iverson','klay','shaq','lebron','curry','jokic'],id:0,from:2,clock:21.65,players:[
      [-0.0156,11.431,0.0117,0.7447,1.5551,86.5865,0,0.4294,4.1833],
      [6.4319,10.5105,2.1445,6.0088,1.2305,86.7357,0,0,0],
      [-0.8749,8.0824,1.6237,3.5688,-5.2417,86.2711,0,0,0],
      [5.0374,9.6973,1.4609,3.7308,-3.7435,94.7888,0,0,0],
      [-1.6007,8.419,0.3708,0.7246,1.4299,95.0815,0,0,0],
      [-0.5961,10.4931,-0.6507,7.0489,1.1787,80.7589,0,0.2285,6.1298],
    ]},
    6771:{keys:['iverson','klay','shaq','lebron','curry','jokic'],id:5,from:4,clock:20.5,players:[
      [-2.7005,14.0217,-2.1283,2.7542,-0.7214,74.6204,0,0,0],
      [-4.7559,10.2529,2.4952,-4.1242,11.5397,88.2567,0,0,0],
      [1.2113,14.0537,0.0042,2.6675,4.9099,78.4429,0,0,0],
      [-5.5397,7.9924,1.0958,-3.0843,-1.2294,91.3333,0,0,0],
      [0.3207,11.7682,0,0,0.891,85.4162,0,0,0],
      [3.413,5.8913,-0.1399,-0.996,4.6159,91.5549,0,0,0],
    ]},
    12030:{keys:['trae','kobe','giannis','lillard','jjj','bam'],id:2,from:0,clock:20.4,players:[
      [0.4054,11.7563,-0.0943,0.164,3.2246,75.6014,0,0,0],
      [-6.8719,11.7441,0,0,-0.1693,83.2493,0,0,0],
      [3.8554,5.6617,0,0,-0.5703,83.8162,0,0,0],
      [-2.3487,12.9366,-3.1569,2.8041,-0.8304,65.9484,0,0.9698,-4.19],
      [-5.3804,11.7412,-0.4578,-0.4273,3.1396,83.6059,0,0,0],
      [-0.8973,12.5992,-2.1151,4.2596,-0.9294,77.022,0,1.1834,-3.6723],
    ]},
    6513:{keys:['haliburton','kawhi','bam','curry','durant','lebron'],id:3,from:4,clock:8.73,players:[
      [-6.4813,12.2525,0.6137,1.5172,8.9844,91.9155,0,0,0],
      [-2.3405,11.7232,-4.7839,1.1799,-9.6666,76.9517,0,0,0],
      [-2.3276,10.4723,-0.9984,0.6617,-11.3561,67.1185,0,0,0],
      [-7.205,12.5935,0,0,7.3591,89.9934,0,0,0],
      [0.51,13.0278,0,0,9.2818,43.9316,0,0,0],
      [6.8925,11.7988,0,0,9.3409,92.0056,0,0,0],
    ]},
    // #635 场 163，吹杨接到上篮改传后第 24 帧。跟防者正背离预估接球点。
    13813:{keys:['trae','kobe','giannis','lillard','jjj','bam'],id:0,from:2,clock:20.2,players:[
      [-5.364,7.1487,-2.6856,4.8898,14.7519,76.8323,0,0,0],
      [7.1035,11.4525,-1.9425,-4.3755,4.2615,81.0623,0,0,0],
      [1.048,9.7777,-4.3087,2.9635,2.3284,46.9288,0,0,0],
      [-3.2421,7.3759,-3.0347,0.4287,3.2483,85.6095,0,0,0],
      [6.039,11.5856,2.8265,0.2416,6.581,83.9402,0,0,0],
      [0.9352,10.5838,1.7821,-1.8055,-7.0751,87.2087,0,0,0],
    ]},
  };
  function run(frame,mode='',seed,draw) {
    const fixture=plays[frame],{id,from,clock}=fixture, keys=fixture.keys.slice();
    if(mode==='shooter')keys[2]='booker';
    if(mode==='center')keys[5]='gobert';
    if(mode==='wing')keys[2]='klay';
    if(mode==='guard')keys[2]='curry';
    seed ??= ({3529:2821167993,6771:2203017357,12030:2268501344,6513:655248306,13813:2036255240})[frame];
    t.stop();m.cancel();g.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto'});
    const {config,bench}=m.begin();
    t.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
    bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
    A.checkStep(2);
    const P=G.players,h=P[id],team=h.tm,marks=new Map();
    Object.assign(G,{time:30,phase:'live',off:team,score:[9,9],shotClock:clock,chk:null,intro:null,
      banner:null,needClear:false,clearOk:null,lastShot:null});
    const mark=({3529:[1,0,2],6771:[4,3,5],12030:[0,1,2],6513:[3,5,4],13813:[0,1,2]})[frame];
    const matchup=({3529:[5,3,4,1,2,0],6771:[4,3,5,1,2,2],12030:[5,4,5,2,1,0],6513:[3,5,4,0,1,1],13813:[3,4,5,0,1,2]})[frame];
    fixture.players.forEach(([x,y,vx,vy,face,stam,stun,z,vz],j)=>{
      const p=P[j],opp=P[matchup[j]];
      if(mode==='lost' && j===5){x=3.8;y=9.4;vx=vy=0}
      if(mode==='alone' && j===3){x=-1.7;y=10.7;vx=vy=0}
      if(mode==='seal' && j===4){x=-.46;y=9.74;vx=vy=0}
      if(mode==='room' && j===4){x=-7.1;y=.88;vx=vy=0}
      if(mode==='room' && j===3){x=-6.2;y=2.15;vx=vy=0}
      if(mode==='room' && j===5){x=-4.3;y=1.2;vx=vy=0}
      if(mode==='help' && j===5){x=.85;y=10.3;vx=vy=z=vz=0}
      if(mode==='crowd' && (j===0||j===2)){x=j===0?-.5:1;y=12.15;vx=vy=0}
      Object.assign(p,{x,y,vx,vy,z,vz,face,stam,stun,speed:Math.hypot(vx,vy),opp,action:null,cd:0,hasBall:false,
        prev:A.zeroInp(),post:false,dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
      if(p.tm!==team)marks.set(p,P[mark[j%3]]);
    });
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
    h.z=0;A.pickup(h);
    const feed=frame!==3529, at=frame===13813?29.6:feed?30:28.8;
    Object.assign(T,{marks,acquired:at,defTeam:1-team,nextPass:29,nextPick:32,cover:null,swap:null,
      lastPass:{from:P[from],to:h,at,kind:'chest',finishFeed:feed},pass:null,request:null,passQueue:null,
      handoff:null,pick:null,manualRoll:null});
    Object.assign(h,{gotT:at,passCatchT:at,catchT:at,catchHold:feed,catchDribbled:!feed,gaUsed:!feed,
      passQuality:.8,gather:false,dribDead:false,cd:0});
    if(frame===13813)Object.assign(h,{catchHold:false,catchDribbled:true});
    G.needClear=false;T.brain.reset();g.seed(seed);
    if(frame===6771||frame===12030)h.face=Math.atan2(A.HOOP.y-h.y,A.HOOP.x-h.x);
    if(!feed){
      // 自然局在 57.7833 秒已有一次身体对抗，进入改传时为 58.2333 秒。
      // fresh 单独测试没有前一次碰撞时，真实出球动作被再次撞断的结果。
      G.bumpT=mode==='fresh' ? -1 : G.time-.45;
      // 过肩前一拍，给大脑看到同一个持球人从外向内推进。预热只生成观察，不移动队员或记分。
      const startY=h.y;
      h.y-=1.86;h.z=.15;h.face=-.52;h.action={type:'move',kind:'cross',mv:'cross',ix:0,iy:1,t:0,T:.36};
      for(let i=0;i<3;i++)T.brain.step(h);h.y=startY;
      if(T.pass||t.holder()!==h)throw Error('预热改变球权'+T.pass?.to?.id+' '+t.holder()?.id);
      Object.assign(h,{hand:-1,z:.4294,vz:4.183,face:1.5551});Object.assign(h.pose,{yaw:-.09855,neckYaw:-1.36,tilt:.03913,lean:.21591,aLp:1.00685,aLq:-.05134,
        aLe:1.29846,aRp:.80516,aRq:.10435,aRe:1.12492,reachR:1,reachL:1});
      h.action={type:'layup',v:'normal',sty:'roll',side:1,lsv:'far',farLsv:true,strideSpeed:6.814,tk:1.05787,fumbleChecked:true,V:{name:'远端手上篮',c:1.113,g:1.05,p:1.01,blk:1.15115},t:.06667,meter:{v:.1505,t0:-.12,ideal:.5,gw:.18,gwE:.721},ideal:.33,hand:1,pts:2,inSteps:false,planned:true,btn:'a2',vt:.2};
      Object.assign(P[5],{action:{type:'block',t:.01667,vt:.01667,targetId:0,zmax:1.319,rel:-.908,pursuit:true}});
      Object.assign(G.ball,{x:.15467,y:11.88928,z:1.67044});
    }
    if(frame===12030){
      P[3].action={type:'block',t:.6333,vt:.6333,zmax:1.3841,targetId:0,rel:-.5995,pursuit:true,risen:true};
      if(mode!=='help')P[5].action={type:'block',t:.6167,vt:.6167,zmax:1.4803,targetId:0,rel:-.9099,pursuit:true};
    }
    const pos={x:h.x,y:h.y},r={frame,mode,seed,key:h.arch.key,events:[],ast:0};
    let last;
    for(let f=0;f<165&&G.phase==='live'&&G.off===team;f++) {
      const old=T.pass;
      t.tick(1/60,{});
      const a=h.action,c=T.brain.last?.[id],route=a?.type||c?.route||c?.kind;
      if(a?.type==='airPass' && !r.arm)r.arm={f,to:a.targetId,source:a.source};
      if(route!==last)r.events.push([f,route,+g.distHoop(h).toFixed(2)]);
      last=route;
      if(f===45)r.travel=+Math.hypot(h.x-pos.x,h.y-pos.y).toFixed(2);
      if(T.pass?.from===h && r.sent==null){r.sent=f;r.to=T.pass.to.id}
      if(old?.from===h && old!==T.pass && r.catch==null && old.to.hasBall)r.catch=f;
      if(G.lastShot&&!r.shot)r.shot=[f,G.lastShot.who,G.lastShot.name,+G.lastShot.contest.toFixed(2)];
      if(draw)draw(f,G,r);
      if(r.shot && f-r.shot[0]>66)break;
    }
    r.tov=G.stats[id].tov;r.ast=G.stats[id].ast;r.pts=G.score[team]-9;
    return r;
  }
  return run;
}
function checkReceive(PH){
  const run=runReceive(PH),rows=[];
  for(const [f,modes] of [[3529,['','seal','shooter','fresh']],[6771,['','crowd','center']],[12030,['','room','help','guard']],[6513,['']]])
    for(const m of modes)rows.push(run(f,m));
  const gap=PH.game.K.t3JpOpen;
  try {
    PH.game.K.t3JpOpen=3;
    rows.push(run(3529,'strict'));
    PH.game.K.t3JpOpen=gap;
    for(const mode of ['','lost','alone','wing'])rows.push(run(13813,mode));
  } finally {
    PH.game.K.t3JpOpen=gap;
    PH.T3.stop();PH.manager.cancel();
  }
  const [roll,seal,shooter,fresh,open,pair,center,runUp,lane,help,guard,boundary,strict]=rows;
  const check=(ok,r)=>{if(!ok)throw Error(JSON.stringify(r))};
  // 重新开局后拦截也会重算。先核验领传指向，另看球有没有真飞到，不能把启动当成助攻。
  check(roll.arm?.to===2 && roll.arm.source==='layup' && roll.arm.f===0,roll);
  check(roll.sent>roll.arm.f && roll.to===2 && roll.catch>roll.sent && roll.tov===0,roll);
  check(fresh.arm?.to===2 && fresh.sent==null && fresh.tov===1 && fresh.ast===0,fresh);
  for(const alt of [seal,shooter])check(alt.arm?.to===1 && alt.to===1 && alt.catch>alt.sent,alt);
  check(strict.arm?.to!==2 && strict.to!==2,strict);
  for(const shot of [open,pair])check(shot.events[0][1]==='shot' && shot.shot?.[1]===5 &&
    shot.shot[3]===0 && shot.sent==null,shot);
  check(center.sent===0 && center.catch>0,center);
  check(runUp.events[0][1]==='clear' && runUp.events.some(([,kind,d])=>kind==='dunk' && d>4),runUp);
  check(lane.events.some(([,kind])=>kind==='dunk') && lane.shot?.[1]===2 && lane.shot[3]===0 &&
    lane.sent==null && lane.pts===2,lane);
  check(help.sent===0 && help.catch>0,help);
  check(guard.shot?.[1]===2 && guard.events[0][1]==='shot',guard);
  check(boundary.events[0][1]==='edgeEscape' && boundary.travel>.95,boundary);
  const [tracked,free,solo,wing]=rows.slice(-4);
  // 近身跟防能刹车，继续攻到出现新机会。队友真正跑开时仍能首拍空接，自己无人防则直接投。
  check(tracked.events[0][1]==='angle' && tracked.travel>2 && (tracked.sent??tracked.shot?.[0])>15,tracked);
  check(free.sent===0 && free.to===2 && free.catch>0 && free.shot?.[1]===2 && free.shot[2]==='空接' && free.ast===1,free);
  check(solo.events[0][1]==='shot' && solo.shot?.[1]===0 && solo.shot[3]===0 && solo.sent==null,solo);
  check(wing.events[0][1]==='angle' && wing.arm?.source==='layup' && wing.arm.to===2 && wing.travel>3,wing);
  return rows;
}
if(typeof module!=='undefined'&&require.main===module)console.log(JSON.stringify(checkReceive(PH)));
