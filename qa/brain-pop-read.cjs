// 经理人「吹杨等 12-30 13:52 (2)」，下标按 30 Hz 录像。只复原可见站位，固定记忆和传球质量。
// node qa/brain-pop-read.cjs [--profile C1.json]
'use strict';
if(typeof require==='function' && require.main===module)require('./brain-teamwork.cjs');
function popRead(PH,frame,key='kat',mode='',side=1,draw,intervene){
  const {game:g,T3:t,manager:m}=PH,{G,t5:A}=g,{T}=t;
  const fixtures={
    827:[[-6.291,10.014,-1.695,3.922,1.566,93.942],[3.429,4.767,0.488,4.545,1.48,97.329],[1.202,3.758,-5.727,3.731,2.612,96.816],[1.817,4.815,2.997,4.727,0.963,96.912],[-5.489,10.202,1.752,-2.919,-7.313,98.653],[2.423,4.285,-0.366,-0.056,-1.71,98.386]],
    839:[[-6.863,11.708,-0.373,1.135,1.888,97.97],[3.75,5.772,-1.149,0.638,1.666,98.406],[-0.969,5.401,-4.649,4.498,2.453,94.104],[2.954,6.721,1.573,3.28,0.838,98.237],[-5.693,10.396,-0.818,3.874,-9.496,98.401],[1.194,5.24,-3.964,4.694,-4.011,97.268]],
    3881:[[-2.92,12.362,4.946,-1.151,-6.879,55.061],[5.523,7.86,0.665,0.105,4.79,89.65],[-5.432,9.476,-3.613,5.803,2.13,73.254],[3.868,9.57,-0.062,-0.251,-14.324,90.577],[-4.435,11.47,2.81,0.602,-5.595,70.492],[-1.983,10.768,2.647,6.353,-11.39,84.321]],
    3893:[[-1.531,12.647,4.857,2.5,-8.243,49.608],[6.314,10.065,2.053,6.171,7.531,87.325],[-6.364,10.973,-0.222,0.357,1.343,76.271],[4.188,10.242,0.375,3.457,-12.337,90.335],[-2.677,11.869,5.991,2.039,-5.932,65.884],[-1.372,12.221,-0.905,0.513,-13.628,83.858]],
  };
  const seed=553,keys=['trae','ginobili',key,'y2022OKC_dort','y1995SEA_hkempsh01','chet'];
  t.stop();m.cancel();g.seed(seed);
  m.plan({core:-1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  t.start({...config,clock:24,target:21,opening:[0,0],replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
  A.checkStep(2);
  const P=G.players,id=frame===3881?0:frame===827?1:2,h=P[id],marks=new Map(),catching=id===2;
  Object.assign(G,{time:30,phase:'live',off:0,score:frame<1000?[0,4]:[10,14],shotClock:mode==='rush'?.8:12,chk:null,intro:null,
    banner:null,needClear:false,clearOk:null,lastShot:null});
  fixtures[frame].forEach(([x,y,vx,vy,face,stam],j)=>{
    const p=P[j],opp=P[[4,3,5,1,0,2][j]];
    if(mode==='deny'&&j===5){x=-6.62;y=10.66;vx=vy=0}
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,z:0,vz:0,face:side>0?face:Math.PI-face,stam,stun:0,speed:Math.hypot(vx,vy),
      opp,action:null,cd:0,hasBall:false,prev:A.zeroInp(),post:false,dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(j>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});A.pickup(h);
  const at=catching?30:28.8;
  Object.assign(T,{marks,acquired:at,defTeam:1,nextPass:29,nextPick:32,cover:null,swap:null,lastPass:catching?
    {from:P[frame===839?1:0],to:h,at,kind:'chest'}:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:at,passCatchT:at,catchT:at,catchHold:catching,catchDribbled:!catching,gaUsed:!catching,
    passQuality:.8,gather:false,dribDead:false,cd:0});
  G.needClear=false;T.brain.reset();g.seed(seed);
  if(intervene)intervene(T);
  const r={frame,key,mode,side},z=P[2];
  for(let i=0;i<160&&G.phase==='live'&&G.off===0;i++){
    t.tick(1/60,{});
    if(draw)draw(i,G);
    const c=T.brain.last?.[2];
    if(!i)r.first=c?.route||c?.kind;
    if(T.pass&&!r.target){r.target=T.pass.delivery;r.to=T.pass.to.id;r.pass=i}
    if(z.hasBall&&r.catch==null){r.catch=i;r.at=[z.x,z.y];r.arc=g.isThree(z.x,z.y);r.pace=Math.hypot(z.vx,z.vy)}
    if(G.lastShot){const s=G.lastShot;Object.assign(r,{who:s.who,atShot:i,pts:s.pts,shot:s.name,d:g.distHoop(P[s.who]),contest:s.effectiveContest??s.contest,fga:G.stats[s.who].fga});break}
  }
  return r;
}

// 前一组从吹杨准备出球开始，后一组固定原片中唐斯已接稳的位置。两组各自重新读防。
function checkPopRead(PH){
  const rows=[];
  const check=(r,ok)=>{if(!ok)throw Error(JSON.stringify(r));};
  for(const side of [1,-1]){
    const test=(frame,key='kat',mode='')=>{
      const r=popRead(PH,frame,key,mode,side);
      rows.push(r);
      return r;
    };
    const direct=test(3881),low=test(3881,'gafford'),blocked=test(3881,'kat','deny');
    check(direct,direct.to===2 && direct.pass<10 && direct.catch<24 && direct.arc && direct.who===2 &&
      direct.pts===3 && direct.fga===1 && direct.contest<.25);
    check(low,low.first==='seal' && low.to===2 && low.catch!=null && !low.arc);
    check(blocked,blocked.to!==2 && blocked.who===0);
    const step=test(3893),seal=test(3893,'gafford'),close=test(3893,'kat','deny'),late=test(3893,'kat','rush');
    check(step,!step.arc && step.first==='arcSlide' && step.who===2 && step.pts===3 && step.fga===1 && step.contest<.35);
    check(seal,seal.first!=='arcSlide' && seal.to!=null);
    check(close,close.first!=='arcSlide' && close.to!=null);
    check(late,late.first==='shot' && late.who===2 && late.pts===2 && late.atShot<48 && late.fga===1);
  }
  return rows;
}
// 仅 --compare 反事实对照。第 827 帧用同一条胸传候选，分别保留原落点或领向弧外。
// 第 839 帧固定第一段摇杆方向和起手拍，保留物理、追防、投篮判定，不允许这次试投改传。
// 新开局会创建全新的大脑。此组不并入自然统计和正式动作频率。
function comparePopRead(PH){
  const rows=[];
  for(const [frame,cases] of [[827,['free','lead','wide']],[839,['free','now','drive','arc']]])for(const trial of cases){
    const inject=trial==='free'?null:T=>{
      let saved,frameNo=0;
      Object.defineProperty(T.brain,'last',{configurable:true,get:()=>saved,set:choices=>{
        saved=choices;
        if(!choices)return;
        const i=frameNo++;
        if(frame===827){
          if(i)return;
          const c=choices[1],line=c.options.find(o=>o.kind==='pass'&&o.to===2&&o.pass==='chest');
          if(!line)throw Error('缺少胸传候选');
          choices[1]={...c,...line};
          if(trial==='wide')Object.assign(choices[1],{target:{x:-1.12,y:4.92},inStride:true});
        }else if(PH.game.G.players[2].hasBall){
          const c=choices[2],n=trial==='now'?0:trial==='drive'?18:14;
          if(i<n)choices[2]={...c,kind:'move',target:trial==='drive'?{x:0,y:12.425}:{x:-2.8,y:4.38}};
          if(i===n)choices[2]={...c,...c.options.find(o=>o.kind==='shot')};
          if(i>n&&c.kind==='pass')choices[2]={...c,kind:'wait'};
        }
      }});
    };
    rows.push({trial,...popRead(PH,frame,'kat','',1,null,inject)});
  }
  return rows;
}
if(typeof require==='function' && require.main===module){
  const rows=process.argv.includes('--compare')?comparePopRead(PH):checkPopRead(PH);
  console.log(JSON.stringify(rows,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
}
