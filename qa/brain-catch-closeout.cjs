// node qa/brain-catch-closeout.cjs [--profile file] [--form file]
// 经理人「斯隆等 12-28 19:47 (2)」接球，帧 5573 / 5914。录像未存传球质量和输入种子，分组对照。
'use strict';
const assert = require('node:assert/strict');
const {begin} = require('./brain-handles.cjs');
require('../js/managerskills.js');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
const scenes = {
  5573: [[-2.054,8.008,-6.115,-.816,-2.952,84.988],[3.72,6.573,0,0,-3.163,85.264],
    [5.964,8.117,1.329,5.182,7.376,85.461],[-.673,10.295,-1.456,-2.559,-2.088,85.483],
    [1.599,8.39,-.855,-1.05,4.094,85.193],[4.462,8.934,1.795,-.893,-.493,85.169]],
  5914: [[-5.359,7.67,0,0,13.748,84.071],[5.861,8.897,-.63,-1.773,-8.609,84.25],
    [2.424,8.15,.17,-.433,.452,84.457],[-3.801,8.978,-1.112,.809,-8.919,84.239],
    [3.946,10.318,-1.032,-1.712,11.928,84.169],[1.741,9.324,0,0,5.39,84.156]]
};
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
function run(scene,{key='gordon',side=1,quality=.7,mode='tape',seed=721,clock=18,coach=null}={}){
  const keys=['hsloanje01',key,'gobert','castle','hbarnes','wemby'];
  begin(keys,seed,'auto');
  A.checkStep(2);
  const time=scene===5914?205.183:193.817;
  Object.assign(G,{phase:'live',off:0,score:[13,11],time,shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[1],d=P[4],from=P[scene===5914?2:0],marks=new Map();
  if(coach){
    // 录像不记录经理人技能。用真实教练和触发条件补测接球提速，不直接改球员属性。
    const staff=PH.managerSkills.staff.find(s=>s.condition===coach && s.boost?.three);
    const before=h.r.three, skill=T.manager.signature=PH.managerSkills.create(staff.id);
    skill.start();
    if(coach==='assist')G.stats[0].ast=2;
    if(coach==='triple')G.stats[0].tp=1;
    skill.tick(0);
    assert(skill.active && h.r.three>before,'必须真实触发投射加成');
  }
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=scenes[scene][i],opp=P[(i+3)%6];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side>0?face:Math.PI-face,stam,opp,speed:Math.hypot(vx,vy),
      z:0,vz:0,cd:0,stun:0,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false});
    Object.assign(p.ai,{hx:opp.x,hy:opp.y});
    if(i>=3)marks.set(p,opp);
  });
  const still=(p,x,y)=>Object.assign(p,{x:x*side,y,vx:0,vy:0,speed:0});
  if(mode==='mid' || mode==='midOpen'){
    // 两人一起平移到弧内，远侧协防退回弱侧。只在空位组再撤掉领防。
    h.x-=1.45*side;
    d.x-=1.45*side;
    still(P[5],-.5,10);
    if(mode==='midOpen')still(d,1.3,11.7);
  }
  if(mode==='drop') still(d,1.3,11.7);
  if(mode==='down') Object.assign(d,{stun:1.2,stunK:'fall'});
  if(mode==='tight')still(d,h.x*side-.85,h.y+.5);
  if(mode==='help'){still(d,1.3,11.7);still(P[5],h.x*side-1.9,h.y+1.02);}
  Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:time,defTeam:1,nextPass:time-.5,nextPick:time+.7,cover:null,swap:null,
    lastPass:{from,to:h,at:time,kind:'chest',fromSpot:{x:(scene===5914?2.548:-.457)*side,y:scene===5914?7.836:9.183}},
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  Object.assign(h,{gotT:time,passCatchT:time,catchT:time,catchHold:true,catchDribbled:false,gaUsed:false,
    dribDead:false,gather:false,cd:0,passQuality:quality});
  // 录像给出的是转身中的身体朝向。视线在球飞行时已看向篮筐，用面筐初始化首次观察。
  h.face=Math.atan2(A.HOOP.y-h.y,-h.x);
  T.brain.reset();game.seed(seed);
  const at={x:h.x,y:h.y},r={scene,key,quality,mode,side,events:[],shift:0};
  for(let i=0;i<130 && G.phase==='live' && G.off===0;i++){
    const prev=h.action,pass=T.pass;
    T3.tick(1/60,{});
    const c=T.brain.last?.[1];
    if(!i){
      const shot=c.options.find(o=>o.kind==='shot');
      r.first=c.route||c.kind;
      assert(Number.isFinite(shot.closeRisk) && shot.closeRisk>=0 && shot.closeRisk<=1);
      r.risk=+shot.closeRisk.toFixed(2);
      r.lead=+shot.releaseTime.toFixed(2);
    }
    if(i<45)r.shift=Math.max(r.shift,dist(at,h));
    if(prev!==h.action&&h.action)r.events.push([i,h.action.type,h.action.v||h.action.kind]);
    if(T.pass?.from===h&&r.sent==null){r.sent=i;r.to=T.pass.to.id}
    if(pass?.from===h&&pass!==T.pass){
      r.caught=pass.to.hasBall && T.lastPass?.to===pass.to && T.lastPass.from===h;
      break;
    }
    if(G.lastShot || G.ball.state==='shot'){
      const q=G.lastShot;
      r.release=i;r.gap=+Math.min(...P.slice(3).map(p=>dist(h,p))).toFixed(2);
      r.contest=+(q?.effectiveContest??q?.contest??NaN).toFixed(2);r.pts=q?.pts;break;
    }
  }
  r.shift=+r.shift.toFixed(2);
  r.tpa=G.stats[1].tpa;
  return r;
}

function direct(r) {
  return r.events[0]?.[1]==='shot' && r.events[0][0]<=3 && r.release<45 && r.tpa===1 && r.pts===3;
}
function verify(scene,side,withForm=false){
  const sample=opts=>run(scene,{side,...opts});
  const rows=[.45,.55,.7,.85].map(quality=>sample({quality}));
  for(const r of rows){
    assert(r.first!=='shot' && r.events[0]?.[1]==='move' && r.shift>1 && !r.tpa,
      '扑防能赶上离手，要实际运开，不能晚一帧再抢投 '+JSON.stringify(r));
    if(scene===5573){
      // 固定阵容仍须传到弱侧。12 月 27 日近况的镜像回合得到另一条低干扰上篮路线。
      if(withForm && side===-1 && !r.sent){
        assert(r.events[1]?.[1]==='layup' && r.pts===2 && r.contest<.3,'镜像突破后应低干扰终结 '+JSON.stringify(r));
      }else assert(r.sent>0 && r.caught,'推进后弱侧队友接稳');
    }
  }
  const fast=sample({key:'curry'}), late=sample({clock:1.2});
  for(const coach of ['assist','triple']){
    const hot=sample({coach,quality:.85});
    assert(hot.first!=='shot' && hot.events[0]?.[1]==='move' && hot.shift>1 && !hot.tpa,
      '好传球与投射加成不能让接球队员第二拍改成顶投 '+coach+' '+JSON.stringify(hot));
    const free=sample({coach,quality:.85,mode:'drop'});
    assert(direct(free) && free.contest<.3,'同一加成下放空要能直接出手 '+JSON.stringify(free));
  }
  const clear=sample({mode:'drop'}), down=sample({mode:'down'});
  const tight=sample({mode:'tight'}), help=sample({mode:'help'});
  assert(fast.lead<rows[2].lead && fast.risk<rows[2].risk && direct(fast) && fast.contest<.45,
    '同一扑防，快射手能抓住短空档 '+JSON.stringify(fast));
  assert(direct(late) && late.release<1.2*60,'读秒要来得及离手');
  for(const r of [clear,down])assert(direct(r) && r.contest<.3,'领防撤走或倒地时接稳出手 '+JSON.stringify(r));
  assert(tight.first!=='shot' && tight.shift>1,'贴身时避开正面防守');
  assert(help.first!=='shot' && help.risk>=rows[2].risk && (help.shift>1 || help.contest<.3 && help.release>10),
    '换人补位仍要读防守，离开后可以重选 '+JSON.stringify(help));
  if(scene===5914) {
    const mid=sample({mode:'mid'}), open=sample({mode:'midOpen'});
    assert(mid.first!=='shot' && mid.shift>1 && mid.risk>open.risk,'中距离面对回扑要换角度');
    assert(open.first==='shot' && open.pts===2 && open.tpa===0 && open.release<45 && open.contest<.3,
      '撤走领防时保留中距离空位接投 '+JSON.stringify(open));
  }
  console.log(scene,side,'扑防下先运开',rows.length,'接稳再传',rows.filter(r=>r.caught).length,
    '空位/快投手/抢钟离手帧',clear.release,fast.release,late.release);
}
for(const scene of [5573,5914])for(const side of [1,-1])verify(scene,side);
const formArg=process.argv.indexOf('--form');
if(formArg>=0){
  const form=JSON.parse(require('node:fs').readFileSync(process.argv[formArg+1],'utf8'));
  require('../js/form.js').apply(PH,form);
  console.log('追加球员近况对照',form.end);
  for(const scene of [5573,5914])for(const side of [1,-1])verify(scene,side,true);
}
