// node qa/brain-self-clear.cjs [--profile C1.json]
// 经理人 12-29 23:54 与 13:13。30Hz 录像中首次过线帧，六人 x、y、vx、vy、朝向、体力。
'use strict';
function selfClear(PH,frame,{key='mrobinson',mode='',attack='auto',core=-1,seed=721,side=1,clock=21,draw}={}) {
  const {game:g,T3:t,manager:m}=PH,{G,t5:A}=g,{T}=t;
  const cases={
    2684:{
      keys:['hriverdo01','lendeborg','mrobinson','y2016CLE_kyrie','y2016CLE_lebron','y2016CLE_hloveke01'],
      score:[4, 8],from:[-3.783, 9.618, -2.29],at:[
        [-2.46,5.964,-0.611,0.067,-4.513,92.791],
        [5.137,7.748,0.216,0.501,-3.565,93.322],
        [-5.202,8,-3.246,-3.543,-2.295,79.915],
        [-2.049,7.276,-0.096,-0.428,-2.399,93.043],
        [4.461,8.844,0.053,-0.373,-1.738,93.074],
        [-2.923,10.021,-3.473,-3.508,3.867,93.229],
      ]
    },
    2516:{
      keys:['vassell','lendeborg','mrobinson','jmurray','hopkins','jokic'],
      score:[8, 6],from:[0.05, 7.415, -1.594],at:[
        [4.439,7.052,0,0,-3.492,93.058],
        [-2.217,5.81,0,0,7.973,92.96],
        [0.008,5.66,-0.052,-2.196,-1.594,75.686],
        [4.18,7.809,0,0,4.543,92.712],
        [-2.042,6.611,-0.331,-0.269,4.97,93.432],
        [0.018,8.141,-0.065,-4.652,-1.575,93.392],
      ]
    },
  };
  const {keys,at,from,score}=cases[frame];
  keys[2]=key;
  t.stop();m.cancel();g.seed(seed);
  m.plan({core,attack,defense:'auto',switchRule:'auto'});
  const {config,bench}=m.begin();
  t.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
  A.checkStep(2);
  const P=G.players,p=P[2],marks=new Map();
  if(!T.brain||!T.manager)throw Error('未进入经理人 AI 大脑');
  if(P.some((q,i)=>q.arch.key!==keys[i]))throw Error('阵容不符');
  Object.assign(G,{time:30,phase:'live',off:0,score:score.slice(),shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  P.forEach((q,i)=>{
    let [x,y,vx,vy,face,stam]=at[i];
    if(mode==='open'&&i===5){x=6;y=10;vx=vy=0;}
    if(mode==='deny'&&i===3){x=-3.5;y=6.6;vx=vy=0;}
    const opp=P[(i+3)%6];
    Object.assign(q,{x:side*x,y,vx:side*vx,vy,face:side<0?Math.PI-face:face,stam,z:0,vz:0,stun:0,opp,speed:Math.hypot(vx,vy),
      cd:0,action:null,post:false,hasBall:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(q,opp);
  });
  for(const q of P){q.ai.hx=q.opp.x;q.ai.hy=q.opp.y;}
  Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',dead:false,holder:-1,wasShot:false});
  A.pickup(p);
  Object.assign(T,{marks,acquired:28,defTeam:1,nextPass:29,nextPick:29,cover:null,swap:null,
    lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(p,{gotT:28,catchDribbled:true,passCatchT:null,catchT:null,catchHold:false,gaUsed:true,gather:false,dribDead:false,post:false,cd:0});
  // 恢复清球转头时间。录像没有视线记忆、战术、进攻钟和种子，过线后不替球员下指令。
  const end=[p.x,p.y,p.face];
  for(let n=0;n<24;n++){
    const [x,y,face]=from;
    const a=side<0?Math.PI-face:face;
    p.x=x*side+(end[0]-x*side)*n/24;
    p.y=y+(end[1]-y)*n/24;
    p.face=a+(end[2]-a)*n/24;
    T.brain.clearStep(p,1/60);
  }
  [p.x,p.y,p.face]=end;
  if(!g.isThree(p.x,p.y))throw Error('尚未出线');
  G.needClear=false;G.clearOk=30;g.seed(seed);
  const r={frame,key,mode,attack,core,side,seed,clock,min:g.distHoop(p),idle:0,events:[]};
  let last,idle=0;
  for(let f=0;f<clock*60+90&&G.phase==='live'&&G.off===0;f++){
    const pass=T.pass,a=p.action,stepping=a?.inSteps,x=p.x,y=p.y;
    t.tick(1/60,{});
    const c=T.brain.last?.[2],act=c?.route||c?.kind;
    if(act!==last)r.events.push([f,act,c?.why,+g.distHoop(p).toFixed(2)]);
    last=act;
    // 动作起手和真正起跳可以相隔两步。记录到最后一脚落地，不能把远处收球当作离地。
    if(p.hasBall && (r.rise==null || stepping && a===p.action)) r.min=Math.min(r.min,g.distHoop(p));
    if(stepping && a===p.action && !a.inSteps)r.plant=g.distHoop(p);
    idle=p.hasBall&&!p.action&&!pass&&Math.hypot(p.x-x,p.y-y)<.005?idle+1:0;
    r.idle=Math.max(r.idle,idle);
    if(p.action&&p.action!==a&&['layup','shot','dunk'].includes(p.action.type)){
      r.rise=f;r.action=p.action.type;r.startDepth=g.distHoop(p);
    }
    if(T.pass?.from===p){
      r.start??=f;r.to=T.pass.to.arch.key;r.exchange=!!T.pass.route?.handoff;r.kind=T.pass.kind;
      if(G.ball.state==='pass'&&T.pass.t>=0)r.sent??=f;
    }
    if(draw)draw(f,G);
    if(pass?.from===p&&T.pass!==pass){
      r.end=f;r.caught=t.holder()===pass.to&&T.lastPass?.from===p&&T.lastPass.to===pass.to;
      if(r.caught){
        r.gap=T.lastPass.catchGap;
        r.handoff=!!T.lastPass.exchange;
      }
      break;
    }
    if(G.lastShot&&G.ball.state!=='shot')break;
  }
  const {fg,fga,tov}=G.stats[2];
  return {...r,min:+r.min.toFixed(2),fg,fga,tov};
}
if(typeof module==='object')module.exports=selfClear;
if(typeof module==='object'&&require.main===module){
  const assert=require('node:assert/strict');
  const {start}=require('./brain-teamwork.cjs');
  const rows=[];
  function test(frame,options){
    const r=selfClear(PH,frame,options);
    rows.push(r);
    return r;
  }
  for(const side of [1,-1])for(const attack of ['auto','iso','pick','paint','cut']){
    const wing=test(2684,{side,attack});
    assert(wing.min>6 && wing.sent<18 && wing.to==='hriverdo01' && wing.caught && wing.rise==null && !wing.tov,JSON.stringify(wing));
    const top=test(2516,{side,attack});
    assert(top.min>6 && top.sent<48 && top.idle<18 && top.to==='lendeborg' && top.rise==null && top.exchange && top.handoff && top.caught && !top.tov,JSON.stringify(top));
  }
  // 同一站位换人，同一个人只移走主防或只堵传线。不要求每次都投进。
  const drive=test(2516,{key:'zion'});
  assert(drive.action==='dunk' && drive.min<3 && drive.fga===1,JSON.stringify(drive));
  const roll=test(2516,{key:'gobert',attack:'iso'});
  assert(roll.min>6 && roll.handoff && roll.caught,JSON.stringify(roll));
  const open=test(2684,{mode:'open',attack:'iso'});
  assert(open.min<3 && open.action==='dunk' && open.fga===1,JSON.stringify(open));
  const deny=test(2684,{mode:'deny'});
  assert(deny.start>10 && deny.caught && deny.min>6 && !deny.tov,JSON.stringify(deny));
  const named=test(2684,{core:2,attack:'iso'}),late=test(2684,{clock:1.7});
  // 点名后第一拍要真攻。C1 在篮下出手，默认参数下退运再攻后传给里弗斯。
  assert(named.events[0][1]==='angle' && named.idle<6,JSON.stringify(named));
  if(process.argv.includes('--profile'))assert(named.min<3 && named.fga===1 && !named.to,JSON.stringify(named));
  else assert(named.min<4.5 && named.start>120 && named.to==='hriverdo01' && named.caught,JSON.stringify(named));
  assert(late.rise<102 && late.fga===1,JSON.stringify(late));
  // 用两次同侧出界让轮次自然到达第三人，弧顶接稳后再跟到实传和接球。
  const {game:g,T3:t}=PH,{G}=g,{T}=t;
  for(const attack of ['auto','iso','paint','cut','pick']){
    start(['vassell','lendeborg','mrobinson','jmurray','hopkins','jokic'],attack,721);
    if(G.intro)g.introEnd();
    for(let id=0;id<3;id++){
      if(id){G.ball.passTip=true;G.h5.oob(3);}
      for(let f=0;f<90&&G.phase==='check';f++)t.tick(1/60,{});
      assert(t.holder()===G.players[id] && G.phase==='live','不能跳过终结者的开球轮次');
    }
    const h=t.holder();
    let caught=false,depth=g.distHoop(h);
    for(let f=0;f<180&&G.phase==='live'&&G.off===0;f++){
      const pass=T.pass;
      t.tick(1/60,{});
      if(h.hasBall)depth=Math.min(depth,g.distHoop(h));
      if(pass?.from===h && pass!==T.pass){
        caught=t.holder()===pass.to && T.lastPass?.from===h;
        break;
      }
    }
    assert(caught && depth>6 && !G.stats[h.id].fga,attack+' 轮到接开球后应在外围完成交接');
  }
  console.table(rows.map(({frame,key,mode,attack,side,core,clock,min,start,sent,end,to,caught,handoff,action,fga,tov})=>
    ({frame,key,mode,attack,side,core,clock,min,start,sent,end,to,caught,handoff,action,fga,tov})));
}
