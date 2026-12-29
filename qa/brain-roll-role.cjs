// node qa/brain-roll-role.cjs [--profile file] [--root dir]
// 经理人。轮换第一位与德明、基肖恩搭档，卡德韦尔对位。只摆初态，之后不覆盖输入。
'use strict';
const assert=require('node:assert/strict');
require('./brain-patience.cjs'); // 共用经理人初始化、种子和 --root / --profile 加载
const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3,H=A.HOOP;
function start(arch,core=-1,mates=['demin','kyshawn'],guards=['cardwell','lavine','kmurray']) {
  T3.stop();m.cancel();game.seed(721);
  assert(m.plan({core,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=[arch,...mates,...guards].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain:true,replay:false},bench);
  assert(T.manager&&T.brain);
  assert.deepEqual(G.players.map(p=>p.arch.key),slots.map(q=>q.arch));
  A.checkStep(2);
  return T3.holder().arch.key;
}

// 站在三分线外时由比赛本身完成清球。对位沉退 3.3 米，两翼传球线均有防守人。
function play(arch,{depth=7,x=0,y=3.3,clock=18,clear=true,wingMark=7.1,driving=false,second}={}) {
  if (second) start(arch,-1,['markkanen','portis'],['kgeorge','jjj','nurkic']);
  else start(arch,-1,driving?['curry','klay']:undefined);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,banner:null,clearOk:null});
  const P=G.players,h=P[0],line=H.y-depth,marks=new Map();
  // 冲筐组只换协防人的位置。库里一直站在左底角，领防已经被过。
  // 取 #562 混合阵容种子 431207 第 10877 帧的位置与速度。领防已落后，努尔基奇从另一侧上前。
  // 重建站位后让比赛接管，不把原局的运球记忆、战术或结果塞给替换的持球人。
  const at=second ? [
    [3.418,9.933,-3.683,-.868],[3.145,10.685,.979,1.111],[-6.81,11.56,0,0],
    [4.69,10.447,-.229,.118],[-4.966,12.232,1.011,.61],[1.248,11.549,2.259,.329]
  ] : driving ? [[0,line],[-6.65,11.7],[6.65,11.7],[1.35,line-1.26],[x,line+y],[5.92,11.85]] :
    [[0,line],[-3.6,6.2],[3.6,6.2],[x,line+y],[-3.35,wingMark],[3.35,wingMark]];
  if(second==='free') at[5]=[-2.94,11.8,-1.4,0];
  if(second==='deny' || second==='recover') at[4]=[second==='deny' ? -2.15 : -1.8,10.81,0,0];
  P.forEach((p,i)=>{
    const [x,y]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy:0,speed:0,stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=clear;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:second?35:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for(const p of P){
    p.ai.hx=p.opp.x;p.ai.hy=p.opp.y;
    const gaze=p===h?H:p.tm?p.opp:h;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(721);
  if (second) P.forEach((p,i)=>{
    const [,,vx,vy]=at[i];
    Object.assign(p,{vx,vy,speed:Math.hypot(vx,vy)});
  });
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
      const pick=T.brain.last?.[h.id]?.options?.find(o=>o.kind==='pass' && !o.blocked && o.to===T.pass.to.id);
      if(pick) r.lane={gap:pick.receiveSpace,margin:pick.passLine-pick.passLimit,recover:pick.canRecover};
      r.frame=i;
      r.pass=T.pass.to.arch.key;
      r.handoff=!!T.pass.route?.handoff;
    }
    if(pass?.from===h&&T.pass!==pass){
      r.gap=T.lastPass?.catchGap;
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
assert.equal(start('gafford'),'gafford','均衡发起时低控球终结者也亲自接开球');
assert.equal(start('hakeem'),'hakeem','有自主进攻能力的中锋保留自动开球机会');
assert.equal(start('gafford',0),'gafford','点名核心时遵从教练安排');
const fields=game.playGroups.flatMap(([,items])=>items.map(([key])=>key));
assert.equal(fields.length,20);
assert.equal(new Set(fields).size,20);
assert.deepEqual(fields.slice(-4),['crash','protect','outlet','threeShot']);
for(const card of Object.values(game.ARCH)){
  const play=game.playProfile(card);
  assert(Object.isFrozen(play));
  assert.deepEqual(play,game.playProfile(card));
  assert(fields.every(k=>Number.isFinite(play[k])&&play[k]>=0&&play[k]<=1),card.key);
}
assert(game.playProfile(game.ARCH.gafford).create < game.playProfile(game.ARCH.jokic).create);
const same={...game.ARCH.gafford,tend:{...game.ARCH.gafford.tend,play:{create:1,initiate:1}}};
assert.equal(game.playProfile(same).create,1);
assert.equal(game.playProfile(same).initiate,1);
assert.equal(game.playProfile(same).dunk,game.playProfile(game.ARCH.gafford).dunk);
for (const core of [-1,0]) {
const turns=[start('harden',core,['gafford','klay'])];
for (let i=1;i<6;i++) {
  Object.assign(G,{phase:'dead',phaseT:0,intro:null,banner:null,winner:-1});
  T.next=0;
  T3.tick(1/60,{});
  A.checkStep(2);
  turns.push(T3.holder().arch.key);
}
assert.deepEqual(turns,core<0 ? ['harden','gafford','klay','harden','gafford','klay'] :
  ['harden','harden','gafford','harden','harden','klay'],'均衡按槽轮转，点名时两个队友轮流接第三球');
}
const drop=play('gafford'), creator=play('harden');
// 同一位主攻手面对接应人被贴住、接应人跑出空位两档防守。严格自投对照只留给没有传球优势的场景。
const guarded={wingMark:6.25}, solo=play('harden',guarded), short=play('gafford',guarded);
const free=play('gafford',{x:-3,y:-1}), low=play('gafford',{depth:3,y:.95,clear:false});
// 主防再往篮下退一步，另测两翼让出直接传球线以及读秒时的选择。
const deep=play('gafford',{y:3.8}), live=play('gafford',{clear:false,wingMark:8.6}), late=play('gafford',{clock:1.65});
console.table({drop,deep,creator,free,low,live,late});
assert(drop.handoff&&drop.caught&&drop.min>4&&!drop.handle,'清球后正面沉退，应在外围递手给接应人并接稳');
assert(deep.caught&&deep.min>4&&!deep.handle,'沉退更深但仍能护筐，不能当作空篮一路直冲');
assert(solo.handle && !solo.handoff,'主攻手先自己运招，不能照搬终结型内线交球');
if (solo.pass) {
  assert(solo.caught && solo.frame>60 && solo.lane?.gap>1.8 && solo.lane.margin>.5 && solo.gap>2,
    '运招后找到真实空位才可转移 '+JSON.stringify(solo));
} else assert(solo.shot && solo.fga===1);
assert(short.handoff && short.caught && short.min>4 && !short.handle,'同站位终结型内线应在外围完成交接');
assert(creator.handle && creator.shot && creator.fga===1 && !creator.pass,'同样站位的主攻手应保留运招和自主出手');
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

// 同一过肩位置只改第二人或截球人的落位。人空但传线被占时允许在重新打开后出球。
for(const arch of ['nash','lebron']) {
  const read=second=>play(arch,{second,clock:21.217,clear:false,depth:4});
  const take=read('free'), give=read('help'), wait=read('deny');
  assert(take.shot && !take.pass && take.fga===1 && take.actions.some(k=>k==='dunk'||k==='layup'),JSON.stringify(take));
  assert(give.pass==='portis' && give.caught && give.frame<6 && !give.release,JSON.stringify(give));
  // 同样先封线。防守能追到传球路线上时，持球人须等到可靠的新接应点。
  const recover=read('recover');
  assert(recover.frame>give.frame && recover.pass==='portis' && recover.caught,JSON.stringify(recover));
  assert(wait.frame>give.frame && wait.caught && (wait.pass==='portis' ||
    wait.pass==='markkanen' && wait.lane?.gap>1.6 && wait.lane.margin>.5 && !wait.lane.recover),JSON.stringify(wait));
  console.log(arch,'补防与传线对照',take.actions,give.frame,wait.frame);
}
