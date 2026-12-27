// node qa/brain-roll-role.cjs [--profile file] [--root dir]
// 经理人。轮换第一位与德明、基肖恩搭档，卡德韦尔对位。只摆初态，之后不覆盖输入。
'use strict';
const assert=require('node:assert/strict');
require('./brain-patience.cjs'); // 共用经理人初始化、种子和 --root / --profile 加载
const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3,H=A.HOOP;
function start(arch,core=-1,mates=['demin','kyshawn']) {
  T3.stop();m.cancel();game.seed(721);
  assert(m.plan({core,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=[arch,...mates,'cardwell','lavine','kmurray'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain:true,replay:false},bench);
  assert(T.manager&&T.brain);
  assert.deepEqual(G.players.map(p=>p.arch.key),slots.map(q=>q.arch));
  A.checkStep(2);
  return T3.holder().arch.key;
}

// 站在三分线外时由比赛本身完成清球。对位沉退 3.3 米，两翼传球线均有防守人。
function play(arch,{depth=7,x=0,y=3.3,clock=18,clear=true,wingMark=7.1,driving=false}={}) {
  start(arch,-1,driving?['curry','klay']:undefined);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,banner:null,clearOk:null});
  const P=G.players,h=P[0],line=H.y-depth,marks=new Map();
  // 冲筐组只换协防人的位置。库里一直站在左底角，领防已经被过。
  const at=driving ? [[0,line],[-6.65,11.7],[6.65,11.7],[1.35,line-1.26],[x,line+y],[5.92,11.85]] :
    [[0,line],[-3.6,6.2],[3.6,6.2],[x,line+y],[-3.35,wingMark],[3.35,wingMark]];
  P.forEach((p,i)=>{
    const [x,y]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy:0,speed:0,stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=clear;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for(const p of P){
    p.ai.hx=p.opp.x;p.ai.hy=p.opp.y;
    const gaze=p===h?H:p.tm?p.opp:h;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(721);
  if (driving) h.speed=h.vy=3.6;
  const r={arch,actions:[],min:depth};
  for(let i=0;i<clock*60+90&&G.phase==='live'&&G.off===0;i++){
    const a=h.action,pass=T.pass;
    T3.tick(1/60,{});
    if(clear&&G.clearOk>=30)r.cleared=true;
    if(!G.needClear && !r.pass && !r.release && h.hasBall)r.min=Math.min(r.min,game.distHoop(h));
    if(h.post)r.post=true;
    if(h.action&&h.action!==a){
      r.actions.push(h.action.kind||h.action.type);
      if(h.action.type==='move'&&!h.action.kind?.startsWith('post'))r.handle=true;
      if(['layup','shot','dunk'].includes(h.action.type))r.release=true;
    }
    if(T.pass?.from===h&&!r.pass){
      r.pass=T.pass.to.arch.key;
      r.handoff=!!T.pass.route?.handoff;
    }
    if(pass?.from===h&&T.pass!==pass){
      r.caught=T3.holder()===pass.to && T.lastPass?.from===h && T.lastPass?.to===pass.to;
      break;
    }
    if(G.lastShot){
      r.shot=G.lastShot.who===h.id;
      r.fga=G.stats[h.id].fga;
      break;
    }
  }
  if(clear)assert(r.cleared,'出线后进入正常进攻');
  return r;
}
assert.equal(start('gafford'),'demin','低控球终结者轮到自动开球时让组织者发起');
assert.equal(start('hakeem'),'hakeem','有自主进攻能力的中锋保留自动开球机会');
assert.equal(start('gafford',0),'gafford','点名核心时遵从教练安排');
const turns=[start('harden',-1,['gafford','klay'])];
for (let i=1;i<6;i++) {
  Object.assign(G,{phase:'dead',phaseT:0,intro:null,banner:null,winner:-1});
  T.next=0;
  T3.tick(1/60,{});
  A.checkStep(2);
  turns.push(T3.holder().arch.key);
}
assert.deepEqual(turns,['harden','harden','klay','harden','harden','klay'],'替内线开球不能吞掉其他队友的轮换');
const drop=play('gafford'), creator=play('harden');
const free=play('gafford',{x:-3,y:-1}), low=play('gafford',{depth:3,y:.95,clear:false});
// 主防再往篮下退一步，另测两翼让出直接传球线以及读秒时的选择。
const deep=play('gafford',{y:3.8}), live=play('gafford',{clear:false,wingMark:8.6}), late=play('gafford',{clock:1.65});
console.table({drop,deep,creator,free,low,live,late});
assert(drop.handoff&&drop.caught&&drop.min>4&&!drop.handle,'清球后正面沉退，应在外围递手给接应人并接稳');
assert(deep.caught&&deep.min>4&&!deep.handle,'沉退更深但仍能护筐，不能当作空篮一路直冲');
assert(creator.handle&&creator.shot,'同样站位的主攻手应保留运招和自主出手');
assert(free.shot&&free.actions.some(k=>k==='dunk'||k==='layup'),'主防已落后，空篮可以自己上扣');
assert(low.post&&low.shot,'近筐受阻应保留背身进攻和终结');
assert(live.caught&&!live.handoff&&live.min>4&&!live.handle,'正常高位持球也能在深入禁区前交球');
assert(late.shot&&!late.pass,'读秒时不要再等队友跑来交接');
console.log('经理人中锋开球、出线后交接与低位角色回归通过');

// 即使外线接应人是顶级射手，空篮还差一步也应继续推进。在正面真补防时保留分球。
for (const arch of ['nash','lebron']) {
  const attack={driving:true,clear:false,x:-3.8,y:-1.3};
  for (const depth of [2.15,2.85,3.5]) {
    const lane=play(arch,{...attack,depth});
    assert(!lane.pass && lane.shot && lane.fga===1 && lane.actions.some(k=>k==='layup'||k==='dunk'),
      '篮下通道畅通，要完成进攻 '+JSON.stringify(lane));
  }
  const stop=play(arch,{...attack,depth:2.15,x:-.35,y:1.12});
  assert(stop.pass==='curry' && stop.caught && !stop.shot,'补防到正面，球应送至空位底角 '+JSON.stringify(stop));
}
