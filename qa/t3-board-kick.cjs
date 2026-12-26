// 经理人「彼得森等 12-26 19:59 (2)」，帧 3015 和 3446。
// 录像只记录站位、速度、朝向和体力。重建篮板归属与落地保护，之后按 60Hz 跑到实际出手。
function boardTrial(PH, scene, seed=101, rebounder='mrobinson') {
  const { game:gm, T3, manager:m } = PH, {G,t5:A} = gm, {T} = T3;
  const clear = ['corner','covered','lane'].includes(scene);
  const keys = ['peterson','lendeborg',rebounder,'schroder','rui','claxton'];
  if (scene === 'guard') keys[2] = 'trae';
  if (scene === 'big') keys[3] = 'gobert';
  const spots = clear ? [
    [-5.729,7.247,0,0,-14.773,90.167], [6.847,11.972,1.829,.332,12.746,91.039],
    [2.738,10.731,3.616,-4.037,5.443,74.088], [-4.924,8.396,0,0,-9.191,89.993],
    [.617,11.001,4.654,1.315,.275,90.281], [.541,12.126,2.253,-1.741,-6.849,88.655]
  ] : [
    [6.243,10.33,2.066,4.558,1.145,88.292], [-5.471,7.728,0,0,-.577,92.325],
    [-.215,13.868,.181,1.757,1.561,90.156], [-.061,12.611,.093,.867,1.693,91.38],
    [-4.723,8.864,0,0,9.853,91.662], [4.704,9.606,2.348,4.245,1.066,91.872]
  ];
  if (scene==='help') spots[5]=[-1.23,13.2,0,0,0,90];
  if (scene==='covered') spots[5]=[6.3,11.38,0,0,0,90];
  if (scene==='lane') spots[5]=[4.85,11.38,0,0,0,90];
  if (scene==='front') {
    spots[2]=[0,10,0,0,1.57,90]; spots[3]=[.15,10.65,0,0,-1.57,90];
  }
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  gm.seed(seed);
  T3.start({...config,slots:keys.map(arch=>({arch,role:'cpu'})),replay:false},bench);
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:40,off:clear?1:0,shotClock:16,chk:null,needClear:false,
    score:[4,7],lastShot:null,tape:null,intro:null});
  const [,,p]=G.players;
  G.players.forEach((q,i)=>{
    const [x,y,vx,vy,face,stam]=spots[i], flip=scene==='mirror';
    Object.assign(q,{x:flip?-x:x,y,vx:flip?-vx:vx,vy,face:flip?Math.PI-face:face,stam,
      speed:Math.hypot(vx,vy),cd:0,hasBall:false,prev:{},stun:0,action:null,z:0,vz:0});
  });
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,wasShot:true,dead:false});
  A.pickup(p);
  Object.assign(p,{gotT:39.26,cd:clear?0:.28,rebLandEnd:clear?39:40.28,landT:clear?39:40,landS:'two'});
  if (!clear) p.orebT=p.gotT;
  Object.assign(T,{nextPass:0,acquired:p.gotT,nextPick:45});
  const out={clear:G.needClear}, wing=G.players[1];
  T.decisionTest=e=>{if (e.player===p.id) out.first??=e.reason;};
  for (let i=0;i<150;i++) {
    T3.tick(1/60,{});
    if (p.action?.type==='layup' || p.action?.type==='dunk') out.finishAt??=i;
    if (T.pass?.from===p && out.to==null) {
      out.to=T.pass.to.id;
      out.sentAt=i;
    }
    if (out.to===1 && wing.hasBall && !out.catch) {
      out.catch=i; out.outside=gm.isThree(wing.x,wing.y);
      out.angle=Math.round(Math.acos(Math.cos(Math.atan2(p.y-wing.y,p.x-wing.x)-wing.face))*180/Math.PI);
    }
    if (G.lastShot) {
      const {who,name,pts,made}=G.lastShot;
      Object.assign(out,{who,name,pts,made,frame:i});break;
    }
    if (i===10 && (scene==='covered'||scene==='lane')) break;
  }
  delete T.decisionTest;
  return out;
}
// 同一个上篮起步，收球后才改变协防。保持弱侧被盯，检查球有没有实际离手、到位并投出。
function driveTrial(PH, mode, seed, key='nash') {
  const {game:gm,T3,manager:m}=PH, {G,t5:A}=gm, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  const slots=[key,'curry','turner','schroder','rui','claxton'].map(arch=>({arch,role:'cpu'}));
  gm.seed(seed);
  T3.start({...config,slots,replay:false},bench);
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:30,off:0,shotClock:16,chk:null,needClear:false,
    score:[4,7],lastShot:null,tape:null,intro:null});
  const P=G.players,[h,q,c,d,helper,b]=P;
  const place=(p,x,y,vx=0,vy=0)=>Object.assign(p,{x,y,vx,vy,face:Math.atan2(A.HOOP.y-y,-x),
    speed:Math.hypot(vx,vy),cd:0,hasBall:false,prev:{},stun:0,action:null,z:0,vz:0});
  [[0,8.3,0,5],[6.92,12],[-6.8,9],[-1.5,7.3],[5,11],[-6,9]].forEach((x,i)=>place(P[i],...x));
  Object.assign(G.ball,{state:'loose',holder:-1,x:h.x,y:h.y,z:1,wasShot:false,dead:false});
  A.pickup(h);
  Object.assign(h,{gotT:29,gather:false,gaUsed:true,catchDribbled:true,dribDead:false,m3:{m:'rim',on:true}});
  Object.assign(T,{nextPass:0,acquired:29,nextPick:45,marks:new Map([[d,h],[helper,q],[b,c]]),defTeam:1});
  gm.seed(seed);
  const out={};
  for (let j=0;j<160;j++) {
    if (h.action?.inSteps && h.action.st>=.06 && !out.start) {
      out.start=h.action.type;
      if (mode!=='open') place(helper,h.x+.28,h.y+2.15,-.65);
      if (mode==='blocked') place(b,3.8,10.52);
    }
    if (mode==='open' && h.hasBall) place(helper,5.8,11.6);
    T3.tick(1/60,{});
    if (T.dish?.from===h) out.gather=T.dish.action.inGather;
    if (T.pass?.from===h) out.to=T.pass.to.id;
    if (q.hasBall) out.caught=true;
    if (G.lastShot) {
      const {who,name,pts,made}=G.lastShot;
      Object.assign(out,{who,name,pts,made});
      break;
    }
  }
  return out;
}
// 强侧防守人分别离开、横穿、站在同一条传球线上。跟到实际接球和出手。
function cutTrial(PH,mode,seed) {
  const {game:gm,T3,manager:m}=PH, {G,t5:A}=gm, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  const slots=['lebron','giannis','curry','schroder','rui','claxton'].map(arch=>({arch,role:'cpu'}));
  gm.seed(seed);
  T3.start({...config,slots,replay:false},bench);
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:30,off:0,shotClock:16,chk:null,needClear:false,
    score:[4,7],lastShot:null,tape:null,intro:null});
  const [h,q,c,d,helper,b]=G.players;
  const guard=mode==='block'?[1.2,7]:[mode==='late'?2.6:2.2,6.95,mode==='away'?5:-5];
  [[0,5.2],[3.4,8.6,-2.9,3.4],[-6.9,12],guard,[4.6,7.4],[-6.2,11.6]].forEach(([x,y,vx=0,vy=0],i)=>
    Object.assign(G.players[i],{x,y,vx,vy,face:Math.atan2(A.HOOP.y-y,-x),speed:Math.hypot(vx,vy),
      cd:0,hasBall:false,prev:{},stun:0,action:null,z:0,vz:0}));
  Object.assign(G.ball,{state:'loose',holder:-1,x:h.x,y:h.y,z:1,wasShot:false,dead:false});
  A.pickup(h);
  Object.assign(h,{gotT:29,gather:false,gaUsed:true,catchDribbled:true,dribDead:false,m3:{m:'rim',on:true}});
  Object.assign(T,{nextPass:0,acquired:29,nextPick:45,marks:new Map([[d,h],[helper,q],[b,c]]),defTeam:1});
  gm.seed(seed);
  Object.assign(q,{m3:{m:'cut',on:false,P:{},at:G.time},nextCut:200,cutUntil:31.5});
  const out={};
  for(let f=0;f<125;f++){
    T3.tick(1/60,{});
    if(T.pass?.from===h && out.to==null) Object.assign(out,{to:T.pass.to.id,frame:f,kind:T.pass.kind});
    if(q.hasBall && !out.catch) out.catch=[q.x,q.y];
    if(G.lastShot){out.shot=G.lastShot.who;out.made=G.lastShot.made;break}
  }
  return out;
}
if (typeof module === 'object') module.exports = {boardTrial,driveTrial,cutTrial};
if (typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict');
  require('./t3-paint.cjs');
  for (const scene of ['board','mirror','front','big','guard','help','corner','covered','lane']) {
    const runs=Array.from({length:12},(_,i)=>boardTrial(PH,scene,101+7919*i));
    const n=f=>runs.filter(f).length;
    console.log(scene,n(r=>r.who===2),n(r=>r.to!=null),n(r=>r.who===1&&r.pts===3),n(r=>r.made),JSON.stringify(runs[0]));
    if (process.argv.includes('--report')) continue;
    if (scene==='board'||scene==='mirror') assert(runs.every(r=>!r.clear && r.who===2 && !('to' in r) && r.finishAt<45 && r.frame<120));
    if (scene==='front') assert(n(r=>r.who===2 && r.to==null)>=10);
    if (scene==='corner') {
      assert(runs.every(r=>r.clear));
      assert(n(r=>r.to===1 && r.outside && r.angle<55 && r.who===1 && r.pts===3)>=7);
    }
    if (scene==='help') assert(runs.every(r=>r.to===0));
    if (scene==='big'||scene==='guard') assert(runs.every(r=>r.first!=='前板落地，护球等起跳'));
    if (scene==='covered'||scene==='lane') assert(runs.every(r=>r.clear && r.to!==1));
  }
  for (const mode of ['away','cross','late','block']) {
    const runs=Array.from({length:12},(_,i)=>cutTrial(PH,mode,1+i*7919));
    const early=runs.filter(r=>r.frame===0 && r.kind==='chest' && r.to===1);
    const finish=runs.filter(r=>r.catch && r.catch[1]>9 && r.shot===1);
    console.log('cut',mode,early.length,finish.length,runs[0]);
    if (mode==='away' || mode==='late') assert(early.length>=10 && finish.length>=10 && finish.some(r=>r.made));
    else assert(!early.length,'防守人占住或即将横穿球路时不直接平传');
  }
  // 不关掉空切候选，单独让这次观察失败，检查动态提前给球不能绕过同一判断。
  const K=PH.game.K, oldCut=K.t3oCutV;
  try {
    K.t3oCutV=.00001;
    const missed=cutTrial(PH,'away',1);
    const read=PH.game.G.players[0].ai.ballRead.feeds[1];
    assert(read.until===31.5 && !read.seen && missed.to!==1);
  } finally { K.t3oCutV=oldCut; }
  const reads=['nash','shaq','mrobinson'].map(key=>{
    const boards=Array.from({length:60},(_,i)=>boardTrial(PH,'corner',101+7919*i,key));
    const drives=Array.from({length:60},(_,i)=>driveTrial(PH,'help',1+7919*i,key));
    const count=(list,test)=>list.filter(test).length;
    const result={key,clear:count(boards,r=>r.sentAt<15 && r.to===1),
      corner:count(boards,r=>r.outside && r.who===1 && r.pts===3),
      kick:count(drives,r=>r.to===1),three:count(drives,r=>r.who===1 && r.pts===3 && r.caught),
      self:count(drives,r=>r.who===0)};
    console.log('reads',result);
    return result;
  });
  const [high,mid,low]=reads;
  assert(high.clear>low.clear && low.clear>=30 && high.corner>low.corner && low.corner>=25);
  assert(high.kick<60 && high.kick>mid.kick && mid.kick>low.kick && low.self>30);
  assert(high.three>mid.three && mid.three>low.three);
  for (const [key,mode] of [['nash','help'],['nash','open'],['nash','blocked'],['mrobinson','help']]) {
    const runs=Array.from({length:12},(_,i)=>driveTrial(PH,mode,7919*i+1,key));
    const kick=runs.filter(r=>r.gather && r.to===1 && r.caught && r.who===1 && r.pts===3);
    console.log(key,mode,'kick',kick.length,'made',kick.filter(r=>r.made).length,'own',runs.filter(r=>r.who===0).length);
    if (process.argv.includes('--report')) continue;
    if (mode==='open') assert(runs.every(r=>r.who===0 && !r.gather));
    else if (mode==='blocked') {
      // 特纳的防守人横切到库里传球线上，另一侧的特纳就空了。
      assert(runs.every(r=>r.to!==1));
      assert(runs.filter(r=>r.to===2 && r.who===2).length>=10);
    }
    else if (key==='nash') assert(kick.length>=10 && kick.some(r=>r.made));
    else assert(kick.length<3 && runs.filter(r=>r.who===0).length>=8);
  }
}
