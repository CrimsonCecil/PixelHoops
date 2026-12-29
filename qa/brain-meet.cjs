// 12 月 28 日 18:36，按录像站位重建。node qa/brain-meet.cjs [--profile file]
'use strict';
if (typeof window === 'undefined') require('./brain-teamwork.cjs');
function meetTrial(PH) {
  const {game,T3,manager:m}=PH, {G,t5:A}=game, {T}=T3;
  // x、y、平面速度、朝向、体力、失衡时间和离地高度。录像不含视线与选择样本。
  const frames={
    5240:[[5.015,7.46,3.514,2.267,-11.987,85.747,0,0],[-2.104,9.343,4.048,5.929,-5.312,62.002,0,0],[-3.194,10.88,-4.419,2.63,2.295,76.26,0,0],[3.102,9.1,3.326,2.174,-5.704,85.308,0,0],[-4.207,8.366,2.519,4.341,7.328,69.273,0,0],[-1.072,11.068,2.048,1.212,-1.041,84.985,0,0]],
    6473:[[-2.619,7.127,-0.222,-0.202,-0.573,82.24,1.108,0],[0.006,10.743,4.092,-1.408,-0.661,75.36,0,0],[4.742,7.683,-0.952,-2.628,4.365,81.988,0,0],[1.554,9.686,2.359,6.975,13.743,22.578,0,0],[-2.145,11.39,0,0,0.053,83.088,0,0],[3.638,6.338,-3.373,-2.507,3.782,81.875,0,0]],
    6198:[[-2.836,9.19,2.073,-0.95,17.737,78.596,0,0],[3.811,9.295,-4.66,4.921,21.184,80.625,0,0],[3.084,6.608,0.368,-1.346,-13.909,82.709,0,0],[-1.738,6.971,0.512,-0.567,7.526,26.514,0,0],[2.688,10.276,-3.153,5.606,-29.386,75.973,0,0],[4.065,6.532,5.086,4.436,19.41,79.577,0,0]],
    5001:[[-2.396,6.093,6.727,0.007,-6.294,69.834,0,0],[-4.731,10.187,-5.586,4.264,-3.794,81.19,0,0],[0.257,9.117,-0.461,5.928,1.666,85.052,0,0],[-2.466,7.745,2.586,2.583,-0.527,71.214,0,0],[-2.632,10.536,6.648,1.442,6.497,83.643,0,0],[2.145,8.891,-4.412,1.942,-3.556,85.727,0,0]],
  };
  // 侧翼向弱侧跑动的扣将传球，与 brain-pass 的 alley 使用同一组距离。
  const lob=[[ -4.9,7.025],[.75,9.775,-.92,3.6],[-6.5,11.7],[-4.9,8.845],[3.55,8.4],[-5.9,10.8]];
  const speed=p=>Math.hypot(p.vx,p.vy), dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function run(i,{seed=721,mode='',keys={},clock=14,side=1,trace=false,pace}={}) {
    T3.stop();m.cancel();game.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    const roster=i==='lob'?['haliburton','carter','portis','kgeorge','jjj','nurkic']:['draymond','rsheppard','randle','mccollum','daniels','ejiofor'];
    const slots=roster.map((arch,id)=>({arch:keys[id]||arch,role:'cpu'}));
    T3.start({...config,clock:24,target:21,brain:true,replay:false,slots},bench);
    A.checkStep(2);
    const P=G.players, id=i==='lob'?0:i>=6100?3:i===5001?2:1, h=P[id], tm=h.tm, q=P[tm?4:i===5001||i==='lob'?1:2];
    const now=30,marks=new Map();
    Object.assign(G,{phase:'live',time:now,off:tm,needClear:false,shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,lastShot:null});
    function place(frame) {
      frames[frame].forEach(([x,y,vx,vy,face,stam,stun,z],j)=>{
        Object.assign(P[j],{x:side*x,y,vx:side*vx,vy,face:side===1?face:Math.PI-face,stam,stun,z,speed:Math.hypot(vx,vy)});
      });
    }
    if(i==='lob')lob.forEach(([x,y,vx=0,vy=0],j)=>Object.assign(P[j],{x:side*x,y,vx:side*vx,vy,speed:Math.hypot(vx,vy),stam:82,z:0,stun:0}));
    else place(i);
    if(pace!=null){
      Object.assign(q,{vx:side*pace,vy:0,speed:Math.abs(pace),face:Math.atan2(h.y-q.y,h.x-q.x)});
      if(mode==='denyWing')Object.assign(P[4],{x:-side*4.32,y:10.96,vx:0,vy:0,speed:0});
      if(mode==='stayHome')Object.assign(P[5],{x:-side*3.83,y:10.82,vx:0,vy:0,speed:0});
      if(mode==='corner'||mode==='marked'){
        const [x,y]=mode==='corner'?[-side*6.91,11.85]:[-side*5.25,7.5];
        Object.assign(q,{x,y,face:Math.atan2(h.y-y,h.x-x)});
        if(mode==='marked')Object.assign(P[3],{x:-side*3.95,y,vx:0,vy:0,speed:0});
      }
    }
    if(mode==='covered')Object.assign(P[2],{x:side*-1.1,y:12.12,vx:0,vy:0,speed:0});
    if(mode==='stay'||mode==='late')Object.assign(P[1],{x:side*-1.4,y:11.45,vx:0,vy:0,speed:0});
    if(mode==='guard')Object.assign(P[4],{x:side*-.2,y:11.85,vx:0,vy:0,speed:0});
    P.forEach((p,j)=>{
      const opp=P[(j+3)%6];
      Object.assign(p,{vz:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
        cutUntil:0,screen3:false,off:false,stance:p.tm!==tm});
      if(p.tm!==tm)marks.set(p,opp);
      if(i==='lob'){
        const at=p===h?A.HOOP:p.tm===tm?h:opp;
        p.face=Math.atan2(at.y-p.y,at.x-p.x);
      }
      p.ai.hx=opp.x;p.ai.hy=opp.y;
    });
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    Object.assign(T,{marks,acquired:now-1,defTeam:1-tm,nextPass:now-1,nextPick:now-.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
    Object.assign(h,{gotT:now-1,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
    const r={i,mode,events:[]},start=P.map(p=>({x:p.x,y:p.y}));
    game.seed(seed);
    for(let k=0;k<165&&G.phase==='live'&&G.off===tm;k++) {
      // 单独构造晚补防，先让持球人自然起跳。改变防守人的扑防和接应人位置，不指定改传或终结。
      if(mode==='late'&&r.help==null&&h.z>.45&&h.hasBall){
        r.help=k;
        Object.assign(q,{x:side*-1.52,y:12.15,vx:0,vy:0,speed:0});
        Object.assign(P[1],{x:side*.28,y:10.55,vx:side*2.8,vy:.4,speed:Math.hypot(2.8,.4)});
      }
      const old=T.pass,prev=old&&speed(old.to);
      T3.tick(1/60,{});
      const c=T.brain.last?.[id],a=T.brain.last?.[q.id];
      if(trace&&k<34&&h.hasBall)console.log(k,h.x.toFixed(2),h.y.toFixed(2),q.x.toFixed(2),q.y.toFixed(2),h.action?.type,c?.why,a?.why,c?.options.filter(v=>v.to===q.id).map(v=>[v.pass,v.value.toFixed(2),v.blocked]));
      if(!k)r.first=[c?.why,a?.why];
      if(pace!=null && r.sent==null && a?.route && r.routes?.at(-1)?.[1]!==a.route)(r.routes??=[]).push([k,a.route]);
      if(a?.route==='spread' && r.show==null){r.show=k;r.startGap=dist(h,q)}
      if(a?.route==='slip'&&r.cut==null)r.cut=k;
      if(h.action&&r.events.at(-1)?.[1]!==h.action.type)r.events.push([k,h.action.type,h.action.v]);
      if(T.pass?.from===h&&r.sent==null){
        r.sent=k;r.to=T.pass.to.id;r.kind=T.pass.kind;r.air=T.pass.air;r.target=T.pass.delivery;
        const to=T.pass.to;
        r.moved=dist(to,start[to.id]);r.before=game.isThree(to.x,to.y);r.fromZ=h.z;
        r.lead=dist(to,r.target);
        if(r.show!=null && to===q){
          r.run=(r.target.x-to.x)*to.vx+(r.target.y-to.y)*to.vy;
          r.spread=dist(h,q)-r.startGap;
        }
      }
      if(old?.from===h&&T.pass!==old&&r.caught==null){
        r.caught=T3.holder()===old.to&&T.lastPass?.from===h&&T.lastPass.to===old.to;
        const to=old.to;
        r.speed=prev;r.arc=game.isThree(to.x,to.y);r.travel=dist(to,start[to.id]);r.height=to.z;r.at=k;
        r.gap=T.lastPass?.catchGap;r.alley=!!G.stats[to.id].alleyCatch;
      }
      if(r.caught && !r.next && k>r.at && T3.holder()===q && a?.kind!=='wait')r.next=[a?.kind,a?.why];
      if(G.lastShot){r.shot=[G.lastShot.who,G.lastShot.name,G.lastShot.pts,G.lastShot.made];break}
    }
    return r;
  }
  return run;
}
// 广州 C1。沿用录像站位，只改变外撤初速、朝向，或单独移动一名守将，不指定任何人的决策。
function verifySupport(PH){
  const run=meetTrial(PH), rows=[];
  for(const side of [1,-1]){
    for(const pace of [0,-3,-4.4]){
      const r=run(5240,{side,pace});
      const quick=pace===0 || r.air && r.sent<28 && r.spread>1 && !r.routes.some(([,route])=>route==='outlet');
      if(!(r.show<9 && r.show<r.sent && quick && r.to===2 && r.run>0 && r.lead>1 &&
          !r.before && r.caught && r.at>r.sent && r.speed>2 && r.arc && r.gap>1.6))
        throw Error('协防收缩后提前跑出接球角度，球领人在线外接稳 '+JSON.stringify(r));
      rows.push(r);
    }
    for(const variant of [{mode:'stayHome'},{mode:'denyWing'},{keys:{2:'gobert'}}]){
      const r=run(5240,{side,pace:0,...variant});
      if(r.show!=null || r.to===2 || variant.mode && r.shot?.[0]!==1)
        throw Error('未夹击、外线受阻或非射手不强行跑外线 '+JSON.stringify(r));
      rows.push(r);
    }
    const corner=run(5240,{side,pace:0,mode:'corner'});
    if(corner.show!=null || corner.to!==2 || !corner.caught || !corner.arc)
      throw Error('空出的底角继续接应 '+JSON.stringify(corner));
    const marked=run(5240,{side,pace:0,mode:'marked'});
    if(!(marked.show<10 && marked.to===2 && marked.run>0 && marked.caught && marked.arc))
      throw Error('外线受阻主动换角度 '+JSON.stringify(marked));
    rows.push(corner,marked);
  }
  PH.T3.stop();PH.manager.cancel();
  return rows;
}
function verifyMeet(PH){
  const run=meetTrial(PH), rows=[];
  const check=(r,ok,what)=>{if(!ok)throw Error(what+' '+JSON.stringify(r));rows.push(r);};
  const c1=PH.game.K.shotJump===.15&&PH.game.K.foulJump===.08;
  for(const side of [1,-1]){
    const r=run(6473,{side});
    check(r,r.cut<r.sent&&r.to===4&&r.caught&&r.travel>.85&&r.shot?.[0]===4&&
      (!c1||r.air&&r.events[0][0]<r.events[1][0]&&r.events[1][1]==='airPass'),'弱侧切入接稳');
  }
  for(const opt of [{mode:'stay'},{mode:'covered'},{clock:2.2}]){
    const r=run(6473,opt);
    check(r,r.sent==null&&r.shot?.[0]===3,'不协防、篮下有人或读秒，保持自己的出手');
  }
  for(const keys of [{},{4:'gafford'}]){
    const r=run(6473,{mode:'late',keys});
    check(r,r.air&&r.fromZ>.1&&r.help<r.sent&&r.caught&&r.to===4&&r.shot?.[0]===4&&
      (keys[4]?r.shot[1].includes('扣'):r.shot[1].includes('上篮')),'腾空后改传，接应人按能力终结');
  }
  const wing=run(5240),corner=run(5001),roll=run(6198);
  check(wing,c1?wing.to===2&&wing.caught&&!wing.before&&wing.arc&&wing.lead>1&&wing.speed>2&&wing.next?.[0]==='move':
    wing.shot?.[1]==='抛投','扑防已到，或提前抛投');
  check(corner,corner.to===1&&corner.caught&&!corner.before&&corner.arc&&corner.lead>1&&corner.speed>2&&
    corner.next?.[0]==='shot'&&corner.shot?.[0]===1&&corner.shot[2]===3,'边跑边接，空位三分');
  check(roll,roll.to===4&&roll.caught&&roll.speed>2&&roll.travel>2&&roll.shot?.[0]===4,'顺下不停步');
  const lob=run('lob'),guard=run('lob',{mode:'guard'});
  check(lob,lob.kind==='alley'&&lob.alley&&lob.lead>1.4&&lob.travel>1.4&&lob.height>.5&&lob.shot?.[1]==='空接','送空接，起跳接稳终结');
  check(guard,guard.kind!=='alley','有人护筐不硬吊');
  PH.T3.stop();PH.manager.cancel();
  return rows;
}
if(typeof module!=='undefined'){
  module.exports=meetTrial;
  if(require.main===module){
    for(const r of verifyMeet(PH))console.log(JSON.stringify(r));
    if(PH.game.K.shotJump===.15 && PH.game.K.foulJump===.08)
      for(const r of verifySupport(PH))console.log(JSON.stringify(r));
  }
}
