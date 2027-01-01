// 经理人 12-26 21:53，录像第 4009 帧，爱德华兹右侧接球假投。按录像还原位置、速度和动作。
// 录像没保存脚步计时和对位，按相邻帧估算。摆好后让模拟器自行跑到传球或出手。
function feintTrial(PH,{who='edwards',mirror=1,jump=true,seed=31,defense,effort=.75,read=.75,guard,help=false,mark=5,axis,manager=false}={}) {
  const {game,T3}=PH, {G,t5:A}=game, {T}=T3, dt=1/60;
  const testing=defense!=null;
  const slots=[who,'kennard','zion','y2008BOS_rallen','y2008BOS_pierce',guard||'y2008BOS_garnett'].map((arch,i)=>({arch,role:testing&&i===0?'human':'cpu'}));
  T3.stop();
  if(manager) PH.manager.cancel();
  const {config,bench}=manager ? PH.manager.begin() : {};
  game.seed(seed);
  T3.start({...config,slots,clock:24,target:21,diff:1,replay:false,fouls:true,travel:true,local:0},bench);
  A.checkStep(2);
  Object.assign(G,{time:159.067,phase:'live',off:0,needClear:false,shotClock:14,clearOk:null,freeze:0,intro:null,lastShot:null});
  const positions=[[5.404,7.817,0,0,2.421,91.593],[-3.508,6.211,1.975,-1.598,-.68,91.678],
    [5.317,7.022,4.266,-.437,-.186,88.851],[-2.939,8.715,3.11,-1.291,-.393,91.898],
    [2.35,8.775,4.83,1.12,.228,91.469],[4.538,8.477,1.326,-.937,-.656,79.704]];
  const M=G.players,[p,w,s,a,b,d]=M;
  M.forEach((q,i)=>{
    const [x,y,vx,vy,face,stam]=positions[i];
    Object.assign(q,{x:mirror*x,y,vx:mirror*vx,vy,face:mirror>0?face:Math.PI-face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,stun:0,cd:0,action:null,hasBall:false});
  });
  if(axis){
    // 两翼由队友占据，封盖人分别在身后或身前。
    [[0,8],[-1,8],[1,8],[-5,10],[5,10],[0,axis==='forward'?6.9:9.1]].forEach(([x,y],i)=>
      Object.assign(M[i],{x,y,vx:0,vy:0,speed:0}));
  }
  const marks=new Map([[d,p],[a,w],[b,s]]);
  for(const [q,m] of marks){q.opp=m;m.opp=q;}
  Object.assign(T,{defTeam:1,marks,acquired:G.time-.41,nextPass:G.time-.05,nextPick:G.time+3,cover:null,show:null,
    pass:null,pick:null,switchAt:G.time+6,lastPass:null,request:null,manualRoll:null,shootCall:null});
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,dead:false,wasShot:false,vx:0,vy:0,vz:0});
  A.pickup(p);
  Object.assign(p,{gotT:T.acquired,passCatchT:T.acquired,catchT:T.acquired,passQuality:.9,gather:true,gaUsed:false,catchDribbled:false,dribDead:false,
    action:{type:'fake',t:testing?0:.2,T:.26,jf:false},fakeT:G.time-.2,uuFake:{until:G.time+.35,def:-1,bitUntil:-1}});
  T.lastPass={from:s,to:p,at:p.gotT,catchGap:2.2,fromSpot:{x:1,y:8}};
  p.ai.ballRead={at:p.gotT,since:p.gotT,catchAt:p.gotT,catchChecked:true,feint:{at:G.time-.32,seen:G.time-.2,close:M[mark]}};
  if(testing) {
    // 固定面对抬手时已决定尝试封盖且反应时间到，检验假投分支是否真的起跳。
    d.r.def=defense;d.r.hus=effort;d.r.dcon=read;d.tendency={...d.tendency,read};
    Object.assign(d.ai,{jumpAt:G.time+.01,willJump:true});
  } else if(jump) Object.assign(d,{action:{type:'block',t:.017,zmax:1.3},z:.118,vz:6.2});
  const start={x:p.x,y:p.y},out={};game.seed(seed);
  T.decisionTest=e=>{if(e.player===0 && e.choice!=='wait')out.first??=e.reason;};
  for(let i=0;i<(testing?16:135);i++){
    if(help && p.action?.kind==='uu' && p.action.t>p.action.T*.72 && !out.help){
      Object.assign(b,{x:p.x-.3*mirror,y:p.y+1,vx:0,vy:0});out.help=true;
    }
    T3.tick(dt,{});
    if(testing){ if(d.action?.type==='block'&&d.z>.05){out.jumped=true;out.at=i;break;}continue; }
    if(p.action?.kind==='uu') {out.at??=i;out.step=p.action.mv;out.shift=Math.hypot(p.x-start.x,p.y-start.y);}
    if(T.pass?.from===p){out.pass=T.pass.to.id;out.passAt=i;break;}
    if(p.action?.type==='shot')out.shotAt??=i;
    if(G.lastShot?.who===0){out.release=i;out.made=G.lastShot.made;break;}
    if(!p.hasBall || G.phase!=='live')break;
  }
  T.decisionTest=null;T3.stop();if(manager)PH.manager.cancel();return out;
}
if(typeof module==='object') module.exports=feintTrial;

if(typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict');
  const PH=require('./replay-record.cjs').load(null,()=>.42,true);
  if(process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
  function run(opts,dir='uuRight') {
    const r=feintTrial(PH,opts);
    assert.equal(r.step,dir);
    assert.equal(r.at,0,'看到封盖离地，合法时当帧启动');
    assert(r.shift>.6 && (r.passAt??r.release)>10,'发生真实位移，再分球或出手');
    return r;
  }
  const base=run({}), left=run({mirror:-1},'uuLeft');
  assert(Math.abs(base.shift-left.shift)<.02,'镜像落点');
  run({mark:4}); // 起跳者不是原来预判的防守人
  run({axis:'forward'},'uuForward');
  const back=run({axis:'back'},'uuBack');
  assert(back.release>back.shotAt && back.shotAt>10,'后撤落地后才起手并完成出手');
  const other=run({who:'curry'});
  assert(Math.abs(other.shift-base.shift)>.01,'步幅按球员能力变化');
  const help=run({axis:'back',help:true},'uuBack');
  assert(help.help && help.passAt && help.passAt<back.release && !help.shotAt,'补防堵住落点，取消投篮并传球');
  assert(!feintTrial(PH,{jump:false}).step,'防守没跳不触发骗跳脚步');
  // 三项分别单独变化，保留真实起跳检查，观察到假投收势。
  function rate(change={}) {
    const frames=[];
    for(let j=0;j<400;j++) {
      const r=feintTrial(PH,{defense:.75,...change,seed:1+j*1000002});
      if(r.jumped) frames.push(r.at);
    }
    assert(frames.length>0 && frames.length<400);
    return {n:frames.length,mean:frames.reduce((a,b)=>a+b,0)/frames.length,early:Math.min(...frames),late:Math.max(...frames)};
  }
  const jumps=[.5,.75,.95].map(defense=>rate({defense}));
  const active=rate({effort:.95}), calm=rate({effort:.50}), smart=rate({read:.95}), raw=rate({read:.5});
  assert(jumps[0].n>jumps[1].n && jumps[1].n>jumps[2].n,'防守值越高越能识破假投');
  assert(jumps[0].mean<jumps[2].mean && smart.n<raw.n && smart.mean>raw.mean,'识别能力更强，少跳且晚跳');
  assert(active.n>calm.n && active.early===0 && active.late>=4,'积极防守增加起跳意愿，保留首帧和中段反应');
  console.log({active,calm,smart,raw});
  console.log('三对三假投、四向上下步和补防通过', {base,other,help,jumps});
}
