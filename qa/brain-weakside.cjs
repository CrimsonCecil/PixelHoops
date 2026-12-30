// 12 月 29 日 19:17，按经理人录像站位重建。node qa/brain-weakside.cjs [--profile file]
'use strict';
if (typeof window==='undefined') require('./brain-teamwork.cjs');
function insideTrial(PH) {
  const {game,T3,manager:m}=PH, {G,t5:A}=game,{T}=T3;
  // 录像不含决策和视线。保留六人的坐标、平面速度、朝向、体力、失衡时长与离地高度。
  const frames={
  2218:[[5.437,11.537,-3.04,8.337,2.473,53.118,0,0],[4.996,7.399,1.235,0.619,0.514,90.839,0,0],[-1.379,9.376,5.891,-2.049,-12.743,83.488,0,0],[4.745,10.774,0.865,-0.787,13.022,94.482,0.598,0],[4.346,7.974,4.229,2.24,0.487,94.535,0,0],[-1.29,11.16,2.25,0.711,0.379,94.439,0,0]],
  2223:[[4.631,12.327,-8.03,-0.082,2.982,55.358,0,0],[4.845,7.248,-2.963,-2.363,-1.944,89.677,0,0],[-0.702,9.027,2.54,-1.948,-13.093,82.38,0,0],[4.762,10.759,0,0,13.372,94.471,0.431,0],[4.761,8.359,0.965,1.841,1.088,94.52,0,0],[-0.697,11.304,4.831,1.917,0.497,94.017,0,0]],
  2226:[[4.148,12.571,-3.843,2.847,2.771,56.365,0,0],[4.396,6.906,-5.033,-3.77,-2.429,89.32,0,0],[-0.58,8.836,0.195,-1.867,-13.606,81.715,0,0],[4.762,10.759,0,0,13.372,94.464,0.331,0],[4.75,8.462,-0.862,0.393,1.847,94.374,0,0],[-0.141,11.607,5.634,3.319,0.532,93.365,0,0]],
  2234:[[2.894,12.082,-5.531,-4.917,3.774,54.557,0,0],[3.038,6.312,-3.86,-0.542,-2.911,88.48,0,0],[-1.625,8.432,-6.683,-1.208,-15.443,79.941,0,0],[4.762,10.759,0,0,13.372,94.446,0.064,0],[3.725,7.991,-5.33,-2.503,3.581,94.422,0,0],[1.01,12.275,2.659,0.909,-0.102,94.708,0,0]],
  };
  return function run(i,{seed=721,side=1,key='bwallace',mode='',clock=19,attack='auto'}={}) {
    T3.stop();m.cancel();game.seed(seed);
    m.plan({core:-1,attack,defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    const slots=['hcoopemi01','mccollum',key,'y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01'].map(arch=>({arch,role:'cpu'}));
    T3.start({...config,opening:[0,0],clock:24,target:21,brain:true,replay:false,slots},bench);
    A.checkStep(2);
    const P=G.players,h=P[0],q=P[2],marks=new Map(),now=30;
    Object.assign(G,{phase:'live',time:now,off:0,needClear:false,shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,lastShot:null});
    frames[i].forEach(([x,y,vx,vy,face,stam,stun,z],j)=>{
      const p=P[j],opp=P[(j+3)%6];
      Object.assign(p,{x:side*x,y,vx:side*vx,vy,face:side===1?face:Math.PI-face,stam,stun,z,speed:Math.hypot(vx,vy),
        vz:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
        cutUntil:0,screen3:false,off:false,stance:p.tm===1});
      if(p.tm)marks.set(p,opp);
    });
    const place=(p,x,y,vx=0,vy=0)=>Object.assign(p,{x:x*side,y,vx:vx*side,vy,speed:Math.hypot(vx,vy)});
    if(mode==='filled'){place(P[1],-1.5,11.6);q.face=Math.atan2(3,side*1.3)}
    if(mode==='stay')place(P[5],-1.5,11.3);
    if(mode==='same')place(q,2.6,9.5);
    if(mode==='outside' || mode==='denied'){place(q,-5.45,7.74);q.face=side===1?.4:Math.PI-.4}
    if(mode==='denied')place(P[5],-4.25,11.6);
    P.forEach(p=>{p.ai.hx=p.opp.x;p.ai.hy=p.opp.y});
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    Object.assign(T,{marks,acquired:now-1,defTeam:1,nextPass:now-1,nextPick:now-.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
    Object.assign(h,{gotT:now-1,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
    const d=(p,q=A.HOOP)=>Math.hypot(p.x-q.x,p.y-q.y);
    const r={i,key,mode,side,seq:[],start:d(q),max:d(q),min:d(q),sep:d(q,h)};
    game.seed(seed);
    for(let k=0;k<140&&G.phase==='live'&&G.off===0;k++){
      const old=T.pass;
      T3.tick(1/60,{});
      const a=T.brain.last?.[2],c=T.brain.last?.[0];
      if(!T.pass&&h.hasBall&&r.sent==null){
        if(a?.route&&a.route!==r.seq.at(-1)?.[1])r.seq.push([k,a.route]);
        r.max=Math.max(r.max,d(q));r.min=Math.min(r.min,d(q));r.sep=Math.min(r.sep,d(q,h));
        if(k===18)r.depth=d(q);
        if(game.isThree(q.x,q.y))r.arc=true;
      }
      if(T.pass?.from===h && r.sent==null){
        r.sent=k;r.to=T.pass.to.id;r.type=T.pass.kind;r.air=T.pass.air;r.lead=d(T.pass.to,T.pass.delivery);r.atSend=d(q);
      }
      if(old?.from===h && T.pass!==old && r.caught==null) {
        r.caught=T3.holder()===old.to&&T.lastPass?.from===h&&T.lastPass.to===old.to;
        r.at=k;r.catchDepth=d(old.to);
      }
      if(G.lastShot){const s=G.lastShot;r.shot=[k,s.who,s.name,s.effectiveContest??s.contest,s.made];break}
    }
    return r;
  };
}
// 左右镜像重放，检查真实出球、接稳、终结以及不要切入的反例。未写入任何球员的决定。
function verifyInside(PH) {
  const run=insideTrial(PH), rows=[];
  const check=(r,ok,msg)=>{if(!ok)throw Error(msg+' '+JSON.stringify(r));rows.push(r)};
  const low=r=>r.seq.some(([,a])=>a==='low');
  // 交换球落位同时检查本人和对位人。改用射手、持球中锋或关闭 AI 大脑，保留原侧翼。
  const {game,T3,manager:m}=PH,{G}=game;
  for(const key of ['bwallace','gobert','capela','robwilliams','randle','jokic']){
    for(const [i,brain] of [[1,true],[2,true],[2,false]]){
      T3.stop();m.cancel();game.seed(721);
      m.plan({core:0,attack:'auto',defense:'auto'});
      const {config,bench}=m.begin();
      const team=['hcoopemi01','mccollum','mccollum'];
      team[i]=key;
      const slots=team.concat(['harden','gordon','bwallace']).map(arch=>({arch,role:'cpu'}));
      T3.start({...config,opening:[0,0],brain,replay:false,slots},bench);
      const q=G.players[i],opp=[...T3.T.marks].find(([,p])=>p===q)?.[0];
      const close=brain && !['randle','jokic'].includes(key);
      const depth=Math.hypot(q.x,q.y-game.t5.HOOP.y);
      check({key,i,depth,brain},G.phase==='check' && (close ? depth<4.5 && depth>3.2 : game.isThree(q.x,q.y)) &&
        Math.sign(q.x)===(i===1?-1:1) && opp && Math.abs(opp.x-.9*q.x)<.01 &&
        Math.abs(opp.y-q.y-game.K.t3hChk)<.01,'交换球两侧按射程落位，对位一起移动');
    }
  }
  const c1=PH.game.K.shotJump===.15 && PH.game.K.foulJump===.08;
  for(const side of [-1,1]) {
    for(const key of ['bwallace','gobert','capela','robwilliams']){
      const r=run(2226,{side,key});
      // 顺下既能自己接球，也可以牵制内防，让空出来的后卫接稳转移。
      const release=r.to===1 && r.caught && r.catchDepth>6 && r.min<2.45 && r.sep>2.3;
      check(r,r.seq[0]?.[1]==='low' && !r.arc && r.max<4.2 && r.sep>1.7 &&
        (r.min<2 && r.to!==2 || r.to===2 && r.caught && r.catchDepth<3 || !c1 && release),'弱侧内线保留短传出口或滑向篮下');
    }
    for(const key of ['randle','jokic']){
      const r=run(2226,{side,key});
      check(r,!low(r) && (r.seq[0]?.[1]==='wing' || r.to===2 && r.catchDepth>3.2),'有射程或可发起的队友独立选点');
    }
    for(const opts of [{mode:'filled'},{mode:'same'},{clock:1.5},{attack:'iso'}]){
      const r=run(2223,{side,...opts});
      check(r,!r.seq.some(([f,a])=>f<6&&a==='low'),'有人占位、同侧、读秒或点名单打时不占弱侧低位');
    }
    if(!c1)continue;
    const outside=run(2223,{side,mode:'outside'});
    check(outside,outside.start>7 && outside.seq[0]?.[1]==='low' && outside.depth<6.4 && outside.sep>2 && outside.min<3,
      '从侧翼三分线外先到短角再跟进，留出突破通道');
    const denied=run(2223,{side,mode:'denied'});
    check(denied,!denied.seq.some(([f,a])=>f<6&&a==='low'),'短角被守住时不能直接冲进防守人');
    const early=run(2218,{side});
    check(early,early.type!=='alley' && early.caught && early.to===2 && early.catchDepth<3,'护筐者没让开时保留地面接球');
    const clean=run(2223,{side});
    check(clean,low(clean) && !clean.arc && clean.to===2 && clean.sent<24 && clean.lead>.8 &&
      clean.caught && clean.catchDepth<2.85 && clean.shot?.[1]===2 && clean.shot[2]==='空接' &&
      clean.shot[3]<.7,'协防真正离开后领传，接稳后空接终结');
    const guarded=run(2223,{side,mode:'stay'});
    check(guarded,low(guarded) && !(guarded.type==='alley' && guarded.sent<24),'防守人仍能收步时不抢吊空接');
    const late=run(2234,{side});
    check(late,low(late) && !late.arc && late.to===2 && late.air && late.caught && late.catchDepth<2.2,
      '已经向外跑也能回到弱侧接空中分球');
  }
  PH.T3.stop();PH.manager.cancel();
  return rows;
}
if(typeof module!=='undefined'){
  module.exports=insideTrial;
  if(require.main===module)console.log('内线接应通过',verifyInside(PH).length);
}
