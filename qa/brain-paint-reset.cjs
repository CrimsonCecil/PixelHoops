// 12 月 28 日 19:47，按录像站位重建。node qa/brain-paint-reset.cjs [--profile file]
'use strict';
if (typeof window === 'undefined') require('./brain-teamwork.cjs');
function paintTrial(PH) {
  const {game,T3,manager:m}=PH, {G,t5:A}=game, {T}=T3;
  // x、y、平面速度、朝向、体力、失衡时间和离地高度。录像不含视线与选择样本。
  const frames={
    140:[[-1.153,10.446,4.636,-0.154,0.515,76.278,0,0.132],[-5.506,7.896,-0.416,1.171,-8.347,98.519,0,0],[0.936,11.421,2.217,3.256,1.207,98.992,0,0],[0.21,9.31,-0.93,3.87,-4.271,85.259,0,0.41],[-4.976,9.34,1.713,-4.084,-7.457,99.627,0,0],[-1.208,11.244,-0.285,0.107,-1.805,81.072,0,1.072]],
    118:[[-1.86,9.021,3.57,6.535,1.132,79.683,0,0],[-6.637,11.084,2.081,-5.864,-7.461,98.372,0,0],[0.657,8.553,-1.941,3.917,2.063,92.89,0,0],[0.535,5.3,-0.029,0.56,-4.215,99.537,0,0],[-6.004,12.199,0.241,-0.595,-4.445,99.701,0,0],[0.428,9.652,-3.813,5.917,-4.14,95.04,0,0]],
    119:[[-1.741,9.238,3.57,6.535,1.107,79.54,0,0],[-6.561,10.871,2.293,-6.461,-7.485,98.146,0,0],[0.602,8.672,-1.572,3.444,2.041,92.656,0,0],[0.534,5.332,-0.059,1.121,-4.346,99.315,0,0],[-5.99,12.162,0.476,-1.285,-4.779,99.698,0,0],[0.301,9.849,-3.813,5.917,-4.14,94.814,0,0]],
    627:[[4.104,12.005,-2.783,3.61,2.196,88.184,0,0],[-6.544,10.693,2.382,-6.429,-1.265,95.826,0,0],[4.732,11.157,-2.85,3.599,8.493,98.26,0,0],[3.292,11.835,-2.208,2.764,-6.077,87.581,0,0],[-6.094,11.86,0.13,-0.86,-4.415,98.129,0,0],[3.823,11.16,-2.367,2.529,8.602,95.357,0,0]],
    643:[[3.545,12.561,-1.779,1.1,2.878,85.626,0,0],[-5.525,7.941,0.721,-1.945,-1.216,98.25,0,0],[4.343,11.859,0.887,0.277,6.994,98.215,0,0],[2.595,12.372,-1.597,0.918,-6.087,77.458,0,0],[-5.453,9.867,1.524,-4.541,-1.247,98.076,0,0],[3.399,11.771,0.612,0.382,7.777,94.054,0,0]],
    661:[[3.356,12.823,-0.484,-0.658,3.254,84.041,0,0],[-4.638,7.158,4.776,-3.838,-0.663,97.03,0,0],[4.354,11.862,0,0,7.13,98.172,0,0],[2.163,12.665,0,0,-6.152,74.402,0,0],[-4.508,8.009,3.54,-3.227,-0.739,98.018,0,0],[3.47,11.871,0,0,6.868,94.054,0,0]],
    675:[[2.97,12.514,-0.064,-0.092,3.178,81.122,0,0],[-4.474,6.969,-3.843,3.035,-3.662,97.307,0,0],[4.16,11.836,-0.115,-0.067,8.351,95.464,0,0],[1.966,12.525,-0.332,-0.103,-6.29,66.402,0,0],[-3.537,7.199,-0.938,0.37,-1.169,97.976,0,0],[3.36,11.818,0,0,7.027,91.65,0,0]],
    1425:[[2.439,11.956,-0.632,0.887,2.944,79.453,0,0],[-4.206,11.077,-4.708,1.345,-3.42,94.668,0,0],[5.832,8.811,-1.66,-4.66,-1.913,91.319,0,0],[-2,11.222,-5.044,0.458,3.051,95.921,0,0],[1.515,11.826,0.684,0.629,0.148,73.905,0,0],[5.522,10.464,-1.531,-4.635,-1.89,95.804,0,0]],
    1429:[[2.327,12.157,-0.099,0.078,2.637,78.07,0,0],[-4.834,11.257,-4.708,1.345,-3.42,96.09,0,0],[5.629,8.243,-1.391,-3.904,-1.913,93.111,0,0],[-2.671,11.296,-5.026,0.63,3.017,95.908,0,0],[1.566,11.91,-0.043,0.54,0.258,71.575,0,0],[5.318,9.846,-1.519,-4.639,-1.887,95.79,0,0]],
    1461:[[2.504,12.43,-0.132,0.068,2.509,72.356,0,0],[-5.827,8.714,1.833,-4.688,-1.2,92.652,0,0],[1.763,8.804,-1.336,1.675,-3.856,91.761,0,0],[-5.244,9.867,1.805,-4.733,5.077,95.801,0,0],[1.704,12.398,0.117,-0.081,0.041,66.492,0,0],[1.691,10.438,-4.685,4.39,-3.895,92.798,0,0]],
  };
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function run(i,{seed=721,mode='',keys={},clock=14,side=1,dead=false}={}) {
    T3.stop();m.cancel();game.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    const roster=['hsloanje01','gordon','gobert','castle','hbarnes','wemby'];
    const slots=roster.map((arch,id)=>({arch:keys[id]||arch,role:'cpu'}));
    T3.start({...config,clock:24,target:21,brain:true,replay:false,slots},bench);
    A.checkStep(2);
    const P=G.players, id=0, h=P[id], tm=0, q=P[2];
    const now=30,marks=new Map();
    Object.assign(G,{phase:'live',time:now,off:tm,needClear:false,shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,lastShot:null});
    function place(frame) {
      frames[frame].forEach(([x,y,vx,vy,face,stam,stun,z],j)=>{
        Object.assign(P[j],{x:side*x,y,vx:side*vx,vy,face:side===1?face:Math.PI-face,stam,stun,z,speed:Math.hypot(vx,vy)});
      });
    }
    place(i);
    const put=(j,x,y)=>Object.assign(P[j],{x:side*x,y,vx:0,vy:0,speed:0,stun:0,z:0});
    if(mode==='open') {put(3,-4,6);put(4,-5,5);put(5,6,5)}
    P.forEach((p,j)=>{
      const opp=P[(j+3)%6];
      Object.assign(p,{vz:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
        cutUntil:0,screen3:false,off:false,stance:p.tm!==tm});
      if(p.tm!==tm)marks.set(p,opp);
      p.ai.hx=opp.x;p.ai.hy=opp.y;
    });
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    Object.assign(T,{marks,acquired:now-1,defTeam:1-tm,nextPass:now-1,nextPick:now-.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
    Object.assign(h,{gotT:now-1,catchDribbled:true,gaUsed:true,gather:dead,dribDead:dead});
    const r={i,mode,events:[],decisions:[],start:game.distHoop(h),away:0};
    game.seed(seed);
    const initial={x:q.x,y:q.y};
    // 从收球前启动比赛的欧洲步，再按第二步中段恢复当帧。两名防守人的竖直速度
    // 用前后两帧的高度差估计。只给初态，之后的选择、出球、接球、出手由比赛完成。
    if(i===140){
      place(119);
      if(!A.startFinish(h,{...A.zeroInp(),finishPick:{v:'euro',side:-side}},'planned','a1',true))throw Error('euro');
      place(i);
      Object.assign(h.action,{si:1,st:.14});
      Object.assign(h.action.wp[1],{fx:-1.836*side,fy:10.434,x:-.38*side,y:10.44,T:.31});
      P[3].vz=5.43;P[5].vz=3.6;
      if(mode==='deny')put(4,1,12);
      if(mode==='ground'){P[5].vz=0;P[5].z=0}
    }
    // 继续跟到本回合结束。多次分球后不能在进攻钟还剩四秒时截断。
    const until=Math.ceil(clock*60);
    for(let k=0;k<until&&G.phase==='live'&&G.off===tm;k++){
      const old=T.pass;
      T3.tick(1/60,{});
      const c=T.brain.last?.[0],a=T.brain.last?.[2];
      if(a?.route==='outlet' && r.outlet==null && h.hasBall)r.outlet=k;
      if(k===40)r.moved=dist(initial,q);
      if(h.hasBall&&c && r.sent==null){
        const key=c.route||c.kind;
        if(r.decisions.at(-1)?.[1]!==key)r.decisions.push([k,key,c.why]);
        if(key==='reset' && r.reset==null){r.reset=k;r.onset=game.distHoop(h)}
        if(r.reset!=null && k-r.reset<65)r.away=Math.max(r.away,game.distHoop(h)-r.onset);
        if(c.link&&!r.link)r.link=[k,c.why];
      }
      if(h.action&&r.events.at(-1)?.[1]!==h.action.type)r.events.push([k,h.action.type,h.action.v]);
      if(T.pass?.from===h&&r.sent==null){
        r.sent=k;r.to=T.pass.to.id;r.kind=T.pass.kind;r.air=T.pass.air;r.fromZ=h.z;
      }
      if(old?.from===h&&T.pass!==old&&r.caught==null){
        r.caught=T3.holder()===old.to&&T.lastPass?.from===h&&T.lastPass.to===old.to;
        r.gap=T.lastPass?.catchGap;
        r.depth=game.distHoop(old.to);
      }
      if (old && T.pass!==old && T3.holder()===old.to && T.lastPass?.from===old.from &&
          T.lastPass.to===old.to && old.to.passCatchT===T.lastPass.at) (r.catches??=[]).push(k);
      if(G.lastShot){const s=G.lastShot;r.shot=[s.who,s.name,s.effectiveContest??s.contest,s.made,k];break}
    }
    r.tov=G.stats[0].tov;
    return r;
  }
  return run;
}
function verifyPaint(PH) {
  const trial=paintTrial(PH), rows=[];
  const run=(i,o={})=>{const r=trial(i,{seed:6,...o});rows.push(r);return r};
  const check=(r,ok,why)=>{if(!ok)throw Error(why+' '+JSON.stringify(r))};
  for(const side of [1,-1]){
    const pocket=run(140,{side});
    check(pocket,pocket.decisions[0][1]==='dish' && pocket.air && pocket.sent<18 &&
      pocket.to===2 && pocket.caught && pocket.gap>1.8 && pocket.depth<1.6 &&
      pocket.shot?.[0]===2 && pocket.shot[1].includes('扣'),'起跳补防后从欧洲步分到弱侧，队友接稳起扣');
    const exit=run(643,{side});
    check(exit,exit.outlet<24 && exit.moved>.85 && exit.reset===0 && exit.away>1.1 &&
      !exit.decisions.some(([f,key])=>f>0 && f<18 && key==='angle') &&
      (exit.caught || exit.shot?.[2]<.6),'夹击后近端主动拉开，持球人退运再传或找到更好的终结');
  }
  for(const o of [{mode:'ground'},{mode:'deny'},{clock:1.4}]){
    const stay=run(140,o);
    check(stay,stay.sent==null && stay.shot?.[0]===0,'没有看到起跳、接球点被堵或读秒不强行分球');
  }
  const swing=run(643,{seed:16});
  check(swing,swing.reset===0 && swing.away>1.1 && swing.caught && swing.depth>5 &&
    swing.sent>24 && swing.sent<200 && swing.shot && !swing.tov &&
    (swing.shot[4]<600 || swing.catches?.filter(k=>k<600).length>=2),'退出禁区后安全转移，继续组织并出手');
  for(const o of [{mode:'open'},{clock:1.5}]){
    const hold=run(643,o);
    check(hold,hold.reset==null && hold.shot?.[0]===0 && (o.mode!=='open'||hold.shot[2]<.2),
      '空路或读秒不退运，自己出手');
  }
  // 停球后两侧都受压，转头可看到 2 号队友迎球。检查传出、接稳和后续投篮。
  const dead=run(643,{dead:true});
  check(dead,dead.reset==null && dead.decisions.every(([,key])=>key==='wait') &&
    dead.sent>0 && dead.sent<90 && dead.to===2 && dead.caught && dead.gap>1.5 && !dead.tov &&
    dead.catches[0]>dead.sent && dead.shot?.[4]>dead.catches[0],
    '被夹停时不退运，护球等队友接应，安全转出后完成进攻');
  const create=run(1429);
  check(create,create.reset==null && create.shot?.[0]===0 && create.shot[2]<.25,
    '第一拍可以摆脱时不提前回撤');
  const retry=run(1461);
  check(retry,retry.reset===0 && retry.away>.9 && retry.shot?.[0]===0 && retry.shot[2]<.25,
    '单防顶住起手点后拉开再出手');
  const small=run(1425,{keys:{4:'curry'}}),big=run(1425,{keys:{0:'giannis',4:'curry'}});
  check(small,small.reset==null && small.shot?.[0]===0 && small.shot[1].includes('上篮'),'能过肩时保留直接上篮');
  check(big,big.reset==null && big.shot?.[0]===0 && big.shot[1].includes('扣'),'强终结者保留扣篮');
  return rows;
}
if(typeof module!=='undefined'){
  module.exports=paintTrial;
  if(require.main===module){
    if(process.argv.includes('--sample')){
      // 在相同初态下换选择样本。可复制本脚本到基线的 qa 目录复跑对照。
      const run=paintTrial(PH);
      for(const i of [118,119,140,627,643,661,675,1429,1461]){
        const rows=Array.from({length:16},(_,k)=>run(i,{seed:k+1}));
        const n=fn=>rows.filter(fn).length;
        console.log(i,{caught:n(r=>r.caught),toBig:n(r=>r.caught&&r.to===2),
          away:n(r=>r.away>.9),hard:n(r=>r.shot?.[0]===0 && r.shot[2]>.7),lost:n(r=>r.tov)});
      }
    }else for(const r of verifyPaint(PH))
      console.log(r.i,r.mode,r.decisions[0][1],r.away.toFixed(2),r.to,r.caught,r.shot);
  }
}
