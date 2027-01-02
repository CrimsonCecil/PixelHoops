// node qa/brain-teamwork.cjs [--profile file]
// 经理人三对三，真实接触、过肩推进、顺下和手递手分开统计。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
const profile = process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);

// gait.tick 收到的是移动层已校验体力、运动量与动作锁后的实际冲刺状态。
const running=new Set(), gait=PH.gait.tick;
PH.gait.tick=function(p,dt,sprint){
  if(sprint&&p.hasBall)running.add(p);
  return gait.apply(this,arguments);
};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y), H=A.HOOP;
function start(keys,attack,seed0,target=21,keepCoach=false,clock=24){
  T3.stop();m.cancel();game.seed(seed=seed0);
  assert(m.plan({core:-1,attack,defense:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,clock,replay:false,target,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  if(!keepCoach)bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
  assert(T.brain);
}

// 每次真实接触只记一次。持球人须在原掩护点附近经过，带球往篮下推进。
// 掩护人须在同一次进攻里实际顺下。单有跑位候选或站定不算，交接和无球另计。
function play(max,probe=false){
  const result={passes:[],hits:[],actions:[],plays:[]};
  const hit=new Set();
  let prev, touch, advancing;
  for(let f=0;f<max&&G.phase!=='over';f++){
    const pass=T.pass,h=T3.holder(),a=G.players.map(p=>p.action),time=G.time;
    running.clear();
    T3.tick(1/60,{});
    if(time===G.time)continue;
    const choices=T.brain.last;
    const c=choices!==prev && h && choices?.[h.id];
    if(c){
      const k=c.route||c.kind, last=result.plays.at(-1);
      if(last?.[2]!==k || last[1]!==h.id)result.plays.push([f,h.id,k]);
    }
    prev=choices;
    const P=T.pick;
    if(P?.contact&&!hit.has(P)){
      hit.add(P);
      const {d,target}=P.contact;
      assert.equal(d.scrHit.from,P.s.id);
      assert(d.screenSlow3>G.time);
      const spot={x:P.s.x,y:P.s.y};
      const ev={f,h:target.id,s:P.s.id,off:!!P.offball||target!==h,exchange:!!P.handoff,
        tier:d.scrHit.tier,spot,depth:dist(target,H),near:dist(target,spot),advance:0,roll:0,progress:0};
      result.hits.push(ev);
      if(!ev.off) advancing=ev;
    }
    if(advancing){
      const ev=advancing, holder=G.players[ev.h], s=G.players[ev.s];
      if(G.phase!=='live'||G.off!==s.tm||f-ev.f>85||(!holder.hasBall&&T.pass?.from!==holder))advancing=null;
      else{
        if(holder.hasBall){
          ev.near=Math.min(ev.near,dist(holder,ev.spot));
          ev.advance=Math.max(ev.advance,ev.depth-dist(holder,H));
        }
        // 跨版本复盘看实际位置。旧引擎可能在通用跑位中完成顺下，并没有名为 roll 的动作意图。
        ev.progress=Math.max(ev.progress,dist(ev.spot,H)-dist(s,H));
        if(choices?.[s.id]?.route==='roll')ev.turned=true;
        if(ev.turned)ev.roll=Math.max(ev.roll,dist(ev.spot,H)-dist(s,H));
      }
    }
    if(T.pass&&T.pass!==pass){
      const q=T.pass;
      result.passes.push({f,from:q.from.id,to:q.to.id,ex:!!q.route?.exchange,type:q.kind,d:dist(q.from,q.to)});
    }
    if(pass&&pass!==T.pass&&T.lastPass?.to===pass.to&&T.lastPass.from===pass.from&&pass.to.hasBall){
      touch=result.passes.at(-1);
      Object.assign(touch,{catch:f,depth:dist(pass.to,H),gain:0,speed:0,sprint:false});
    }
    if(touch){
      const p=G.players[touch.to];
      if(!p.hasBall||f-touch.catch>60) touch=null;
      else{
        touch.gain=Math.max(touch.gain,touch.depth-dist(p,H));
        touch.speed=Math.max(touch.speed,p.speed);
        if(p===h&&running.has(p)){
          touch.sprint=true;
          touch.firstSprint??=f-touch.catch;
        }
      }
    }
    for(const p of G.players)if(p.action&&a[p.id]!==p.action&&['shot','layup','dunk'].includes(p.action.type))
      result.actions.push([f,p.id,p.action.type]);
    if(probe&&(G.phase!=='live'||G.off!==0||G.stats.some(s=>s.fga||s.tov)))break;
  }
  Object.assign(result,{score:G.score,phase:G.phase});
  return result;
}
const normal=e=>!e.off&&!e.exchange;
const byPosition=e=>normal(e)&&e.near<2&&e.advance>.85&&e.progress>.8;
const complete=e=>byPosition(e)&&e.roll>.8;
function stats(group){
  const hits=group.flatMap(r=>r.hits), passes=group.flatMap(r=>r.passes), dho=passes.filter(q=>q.ex);
  return {plays:group.length,passes:passes.length,contacts:hits.filter(normal).length,byPosition:hits.filter(byPosition).length,complete:hits.filter(complete).length,
    offball:hits.filter(e=>e.off).length,dho:dho.length,caught:dho.filter(q=>q.catch).length,
    dhoContact:hits.filter(e=>!e.off&&e.exchange).length,attacks:dho.filter(q=>q.sprint&&q.speed>4&&q.gain>1.25).length};
}
const lineups=[
  ['markkanen','jgreen','portis','kgeorge','jjj','nurkic'],
  ['holiday','strus','robwilliams','lebron','curry','jokic'],
  ['haliburton','gobert','strus','jgreen','markkanen','portis']
];
function stage({keys=['portis','jgreen','markkanen','nurkic','kgeorge','jjj'],attack='auto',seed0=19201,side=1,at,run}){
  start(keys,attack,seed0);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[0],marks=new Map();
  P.forEach((p,i)=>{
    const [ax,y,av=0,vy=0]=at[i], x=side*ax,vx=side*av;
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp:P[(i+3)%6],post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,p.opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for(const p of P){
    const gaze=p===h?H:p.tm?p.opp:h;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(seed=seed0);
  return run ? run() : play(1080,true);
}

module.exports={stage,play,start,lineups,stats,complete};
// 旧决策在两条传球线都被封且控球不足时只剩原地等。
// 还原原始比赛条件，禁止连续两秒既没运招、出球，也没有移动换角度。
function pressureGame(seed0,keys){
  start(keys,'auto',seed0,21,true);
  let prior=null, rest=0, maxStill=0, resets=0, held=0, maxHold=0;
  for(let f=0;f<72000 && G.phase!=='over';f++){
    const h=G.phase==='live'&&!G.needClear&&G.ball.state==='held'?G.players[G.ball.holder]:null;
    const x=h?.x,y=h?.y,action=h?.action,t=G.time;
    T3.tick(1/60,{});
    if(G.time===t)continue;
    const decision=h && T.brain.last?.[h.id];
    if(h && !action && !h.action && h.hasBall && decision?.route==='reset'){
      resets++;
      assert(dist(decision.target,H)<=8.45,'受阻退运落点过远 '+seed0);
    }
    held=h && prior===h?held+1:0;
    maxHold=Math.max(maxHold,held);
    rest=h && prior===h && !action && Math.hypot(h.x-x,h.y-y)<.005?rest+1:0;
    maxStill=Math.max(maxStill,rest);
    prior=h;
  }
  assert.equal(G.phase,'over');
  assert(maxStill<120,'传球线被封后长时间不换角度 '+maxStill);
  assert(maxHold<720,'连续持球超过12秒 '+seed0+' '+maxHold);
  return {seed:seed0,maxStill,maxHold,resets};
}
function checks(){
  const exchange=[],open=[],reverse=[],solo=[],screen={auto:[],pick:[]};
  for(const side of [1,-1]){
    const at=[[0,6],[-3.6,6.35],[5.8,8.6],[.32,7.3],[-2.5,6.7],[5,9.1]];
    for(const mark of [[-2.5,6.7],[-2.8,6.7],[-3.3,7.25]])
      exchange.push(stage({side,at:at.map((x,i)=>i===4?mark:x)}));
    // 同一站位仅改变格林的防守人。放空应直接送球，贴近时才需要借肩。
    for(const attack of ['auto','pick']){
      const wing=mark=>stage({side,attack,at:[[0,5.25],[-5.65,8.38],[5.8,8.6],[.32,6.55],mark,[5,9.1]]});
      const guarded=wing([-3.5,8.4]);
      assert.equal(guarded.plays[0][2],attack==='auto'?'offer':'showPick');
      open.push(wing([1.5,11.3]));
    }
    reverse.push(stage({side,at,keys:['jgreen','portis','markkanen','nurkic','kgeorge','jjj']}));
    for(const attack of ['iso','paint'])solo.push(stage({side,at,attack}));
    for(const attack of ['auto','pick'])for(const [x,y] of [[6.8,7],[5,6.2],[3,6.6]]){
      const keys=['holiday','strus','robwilliams','kgeorge','jjj','nurkic'];
      screen[attack].push(stage({keys,side,attack,at:[[0,4.65],[-6.8,9],[x,9],[0,y],[-6.1,10.9],[x-.7,10.9]]}));
    }
  }
  const dho=exchange.map(r=>r.passes[0]).filter(q=>q?.from===0&&q.to===1&&q.ex);
  assert(dho.length>=2&&dho.every(q=>q.d<1.7&&q.catch>q.f),'波蒂斯必须近距离把球递到格林手里');
  assert(exchange.some(r=>r.hits.some(e=>e.exchange&&!e.off&&e.s===0&&e.h===1)),'递球后出现真实有球掩护接触');
  assert(dho.some(q=>q.firstSprint<=8&&q.speed>4&&q.gain>1.25),'格林接过球应能加速往篮下推进');
  assert(reverse.every(r=>!r.passes.some(q=>q.ex&&q.from===0)),'同站位交换角色，不能让格林反复给波蒂斯递球');
  assert(open.every(r=>r.passes[0]?.to===1&&r.passes[0].catch>0&&!r.passes[0].ex&&r.passes[0].f<10),'队友已被放空，不能先召回队友');
  assert(solo.every(r=>!r.plays.some(([,,k])=>['offer','showPick','handoff'].includes(k))),'单打和低位战术不自动发起配合');
  for(const [plan,group] of Object.entries(screen)){
    assert(group.filter(r=>r.hits.some(e=>e.h===0&&e.s===2&&complete(e))).length>=2,
      plan+' 下霍勒迪和罗威要完成普通挡拆、过肩推进、顺下');
  }
  assert(screen.pick.every(r=>!r.passes.some(q=>q.ex)),'点名挡拆不能被手递手替代');
  assert(screen.auto.some(r=>r.hits.some(e=>complete(e)&&r.passes.some(q=>q.f>e.f&&q.from===e.h&&q.to===e.s&&q.catch))),
    '有机会时要能传到顺下的掩护人手里');
  // 除了站住不动，还要拦住连续后退、带到超远距离才被迫出手。
  const pressure=[
    pressureGame(830839,['jgreen','markkanen','portis','kawhi','klay','wemby']),
    pressureGame(833348,['holiday','strus','robwilliams','kgeorge','jjj','nurkic']),
    pressureGame(834120,['holiday','strus','robwilliams','kawhi','klay','wemby']),
    pressureGame(833927,['jgreen','markkanen','portis','kawhi','klay','wemby'])
  ];
  return {pressure,exchange:stats(exchange),open:stats(open),reverse:stats(reverse),solo:stats(solo),
    auto:stats(screen.auto),pick:stats(screen.pick)};
}
if(require.main===module){
  const report={},games=[];
  if(!process.argv.includes('--games-only'))report.cases=checks();
  for(let i=0;i<+(process.env.N||3);i++){
    const keys=process.env.KEYS?.split(',')||lineups[i%lineups.length];
    start(keys,process.env.PLAN||'auto',+(process.env.SEED||19201)+799*i,+(process.env.TARGET||11));
    const game=play(72000);
    assert.equal(game.phase,'over');
    games.push(game);
  }
  report.games=stats(games);
  report.home=stats(games.map(r=>({hits:r.hits.filter(e=>e.h<3),passes:r.passes.filter(q=>q.from<3)})));
  report.scores=games.map(r=>r.score);
  if(process.argv.includes('--detail'))report.detail=games;
  console.log(JSON.stringify(report,null,2));
}
