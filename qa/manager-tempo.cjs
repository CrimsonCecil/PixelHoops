// 还原经理人自动战术第 16 场 157.35 秒的接球站位。后续输入、掩护接触和出手均由比赛推进。
function tempoTrial(PH, scene='catch', key='reggiemiller', seed=101) {
  const {game:gm,T3,manager:m}=PH, {G,t5:A}=gm, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  const slots=['trae',key,'jjj','curry','lebron','shaq'].map(arch=>({arch,role:'cpu'}));
  gm.seed(seed);
  T3.start({...config,slots,replay:false},bench);
  A.checkStep(2);
  const time=157.35;
  Object.assign(G,{phase:'live',time,off:0,shotClock:17.22,chk:null,needClear:false,
    score:[4,7],lastShot:null,tape:null,intro:null});
  const [q,h,s,w,d,b]=G.players;
  const spots=[[-6.993,11.89,0,0,.076,88.426],[-3.202,6.028,0,0,1.399,88.905],
    [3.244,6.196,.572,-1.07,-1.081,88.46],[-5.919,12.004,0,0,-3.036,89.612],
    [-2.592,7.584,-.99,-5.045,-8.048,88.543],[2.049,8.551,.948,-2.289,-1.101,87.01]];
  if (scene==='open') spots[4]=[-.1,11,0,0,-1.57,89];
  if (scene==='over') spots[4]=[-1.65,6.24,-1,0,3,89];
  if (scene==='corner') spots[3]=[-2,10,0,0,3,89];
  if (scene==='tired') spots[1][5]=14;
  G.players.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=spots[i];
    Object.assign(p,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),cd:0,hasBall:false,
      prev:{},stun:0,action:null,z:0,vz:0,cutUntil:0,nextCut:0});
  });
  Object.assign(G.ball,{state:'loose',holder:-1,x:h.x,y:h.y,z:1,wasShot:false,dead:false});
  A.pickup(h);
  [q,h,s].forEach((p,i)=>p.m3={m:['move','org','screen'][i],at:time,on:i===1,P:{}});
  const pick=['screen','over','corner'].includes(scene);
  const at=pick ? time-.6 : time;
  Object.assign(h,{gotT:at,gather:true,gaUsed:false,passCatchT:at,catchDribbled:false,dribDead:false,passQuality:.844});
  Object.assign(T,{nextPass:at+.43,acquired:at,nextPick:time-.7,marks:new Map([[d,h],[w,q],[b,s]]),defTeam:1,
    lastPass:{from:q,to:h,at,fromSpot:{x:q.x,y:q.y},catchGap:Math.hypot(h.x-d.x,h.y-d.y)}});
  if (pick) T.pick={h,s,d,offball:false,phase:'approach',at:time,side:1,pop:true};
  if (scene==='corner') {
    T.nextPass=time+.45;
    q.o3={spot:{x:-5.9,y:7.2},at:time+.75,seen:time};
  }
  const out={both:0,still:0,wing:0,watched:0};
  T.decisionTest=e=>{if (e.player===h.id) out.first??=e.reason;};
  let idle=0;
  for (let j=0;j<300;j++) {
    T3.tick(1/60,{});
    const P=T.pick;
    if (P?.h===h) {
      if (P.phase==='approach' && h.speed>1 && P.s.speed>1) out.both++;
      if (P.s.screen3) out.set??=j;
      if (P.hit) out.hit??=j;
    }
    if (h.hasBall && !h.action && h.speed<.45) out.still=Math.max(out.still,++idle);
    else idle=0;
    if (j<12 && h.hasBall) {
      out.watched++;
      out.wing=Math.max(out.wing,Math.hypot(q.x-spots[0][0],q.y-spots[0][1]));
    }
    if (j===23) out.travel=+Math.hypot(h.x-spots[1][0],h.y-spots[1][1]).toFixed(2);
    if (h.action?.type==='move') out.move??=h.action.kind;
    if (h.action?.type==='shot' && h.action.jumped) out.jump??=j;
    if (T.pass?.from===h) out.to??=T.pass.to.id;
    if (G.lastShot) {
      const {who,name,pts,made}=G.lastShot;
      Object.assign(out,{who,name,pts,made}); break;
    }
  }
  return out;
}
if (typeof module==='object') module.exports={tempoTrial};
if (typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict');
  require('./t3-paint.cjs');
  const run=(scene,key)=>tempoTrial(PH,scene,key);
  const catchBall=run('catch'), pick=run('screen'), nash=run('screen','nash');
  const over=run('over'), guard=run('over','iverson'), open=run('open'), big=run('open','mrobinson');
  const tired=run('tired'), corner=run('corner');
  console.log({catchBall,pick,nash,over,guard,open,big,tired,corner});
  assert(catchBall.still<30 && catchBall.travel>.3,'接球后没有再连等观察和叫挡');
  assert(pick.travel>.2 && pick.hit>=pick.set+7,'持球人带球靠近，实际接触只能发生在掩护站定后');
  assert(nash.both>=10 && nash.travel>.2 && nash.set>0,'两人同时向挡点移动');
  assert(over.travel>1 && over.set==null && over.who===1 && over.pts===2,'对方先抢挡点，直接攻击中路');
  assert(guard.move && guard.who===1 && guard.pts===2,'同位置换突破手，实际变向并终结');
  assert(open.jump<12 && open.who===1 && open.pts===3,'射手空位接球起跳投三分');
  assert(big.travel>1 && big.jump==null,'同位置内线向篮下推进');
  assert(tired.travel<.1,'低体力没有强制连续带球');
  assert(corner.watched===12 && corner.wing<.1,'有接球线路时守住底角，不能追着过期的翼侧目标跑');
  console.log('PASS 经理人接球节奏、引导掩护、即时抢攻、弱侧接应与体力差异');
}
