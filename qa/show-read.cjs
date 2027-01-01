// node qa/show-read.cjs [--profile file]
// 同一篮下二打一阵形。六人沿用真实属性和碰撞，持球人和接应按键，最后一名护筐人独立决策。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
global.window=global;
let seed;
const reset=()=>{seed=727;};
reset();
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history','game','b5','team5','team3','brain3']) require('../js/'+n+'.js');
const i=process.argv.indexOf('--profile');
if(i>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[i+1],'utf8')));
const {game,T3}=PH,{G,t5:A}=game,{T}=T3,H=PH.render.HOOP;
function trial({atk='kyrie',def='mccollum',show=3,button=true,hold=1,side=1,covered=false,manual=false,blind=false,
  cpu=false,seed0=19201,hz=60,shoot=-1,brake=-1,x=-.8,y=-4.5,dx=-.8,dy=-1.1,start=22,pass=-1,n=70}={}){
  reset();T3.stop();PH.T5.stop();game.seed(19201);
  const keys=[atk,'bam','klay','holiday',def,'jjj'];
  T3.start({slots:keys.map((arch,i)=>({arch,role:(i===0&&cpu || i===4&&!manual)?'cpu':'human'})),clock:24,replay:false,brain:true});
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,[h,w,,,d]=P,b=G.ball,z=A.zeroInp(),marks=new Map();
  const at=[[x,y,3.7],[2.2,-2.3,1.3],[-6.4,-.6],[-2,-6.1],[dx,dy],covered?[2.6,-2.1]:[-5.7,-2]];
  P.forEach((p,j)=>{
    assert.equal(p.arch.key,keys[j]);
    const [ax,ay,vy=0]=at[j];
    Object.assign(p,{x:side*ax,y:H.y+ay,vx:0,vy,speed:vy,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp:P[(j+3)%6],post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(j>=3)marks.set(p,p.opp);
  });
  Object.assign(b,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for(const p of P){
    const target=p===h?H:p===d?h:p.tm?p.opp:h;
    p.face=Math.atan2(target.y-p.y,target.x-p.x);
  }
  if(blind)d.face+=Math.PI;
  game.seed(seed=seed0);
  const rows=[];
  let caught=null;
  for(let f=0;f<n;f++){
    const wind=f>=show&&f<show+hold;
    const a={...z,a2:f>=start&&f<start+36,mx:wind?side:0,my:wind?0:1,k3:{showBall:button&&wind,RB:f===pass,A:f===pass}};
    const u={...z,mx:caught==null?0:-.7*side,my:f<22||caught!=null?.7:0,a2:caught!=null&&f>=caught+4&&f<caught+33};
    if (shoot>=0 && f>=shoot) a.a1=true;
    if (brake>=0 && f>=brake) a.my=a.mx=0;
    T3.tick(1/hz,{0:a,1:u,2:{...z},3:{...z},4:{...z},5:{...z}});
    if(w.hasBall && caught===null)caught=f;
    const eye=T.brain.guardEyes[d.id],read=eye?.reach;
    rows.push({f,dx:d.x*side,dy:d.y,hx:h.x*side,hy:h.y,h:h.action?.type,d:d.action?.type,w:w.action?.type,
      vx:h.vx,vy:h.vy,pose:h.pose.showBall?.w||0,read:read?.weight||0,ball:b.state,to:T.pass?.to?.id,pts:G.score[0]-2});
  }
  const first=test=>rows.findIndex(test);
  return {atk,def,pose:first(t=>t.pose>=.34),read:first(t=>t.read),weight:Math.max(...rows.map(t=>t.read)),
    start:first(t=>t.h),jump:first(t=>t.d==='block'),pass:first(t=>t.h==='airPass'),sent:first(t=>t.to===1),
    caught,shot:first(t=>t.ball==='shot'),pts:rows.at(-1).pts,rows};
}
module.exports={trial};
if(require.main===module){
  const a=trial(),base=trial({button:false}),weak=trial({def:'holiday'}),big=trial({def:'jokic'}),cut=trial({atk:'lebron'});
  assert(a.pose>=3 && a.read>a.pose && a.weight>=.65,'亮球后看见再抢线');
  assert.equal(base.pose,-1);assert.equal(base.read,-1);
  for(const t of [a,base,weak,big,cut])assert.equal(t.start,22,'按下终结当拍执行');
  assert.deepEqual([a.shot,a.rows[22].h],[base.shot,'layup']);
  assert(a.shot>22 && cut.rows[22].h==='dunk');
  assert(a.rows[30].dx-base.rows[30].dx>.4,'抢线体现在真实站位');
  assert(weak.weight<a.weight && big.weight<a.weight,'同一亮球，两种守法');
  for(const v of [{covered:true},{manual:true},{blind:true}])assert.equal(trial(v).read,-1,JSON.stringify(v));
  const mirror=trial({side:-1});
  assert(mirror.read>mirror.pose && mirror.rows[30].dx>base.rows[30].dx+.4);
  const quick=trial({pass:13}),plain=trial({pass:13,button:false});
  assert.equal(quick.sent,13);assert.equal(quick.caught,plain.caught);assert(quick.caught>quick.sent);
  const pair={x:-1.3,y:-5,dx:.2,dy:-1.7,start:11,hold:0,def:'jokic',n:118};
  const keep=trial(pair),dish=trial({...pair,pass:33});
  assert.deepEqual(keep.rows.slice(0,33),dish.rows.slice(0,33),'按键之前不得提前区分真上和改传');
  assert(keep.jump>11 && keep.jump<33 && keep.shot>33);
  assert.equal(dish.pass,33);assert(dish.caught>dish.sent && dish.sent>=33);
  assert(dish.rows.slice(dish.caught).some(t=>t.w==='dunk'));
  // 默认和 C1 的防守起跳相差四帧。先从无亮球回合测实际封盖窗口，再将亮球安排在该窗口前。
  const deep={x:-1.3,y:-4,dx:-.7,dy:-.9,start:20,show:base.jump-base.start>8?9:3};
  const wrong=trial(deep),normal=trial({...deep,button:false});
  assert(wrong.jump>normal.jump && normal.jump>=20,'抢错侧时重新判断封盖距离');
  console.table([a,base,weak,big,cut,quick,keep,dish,wrong,normal].map(({rows,...v})=>v));
}

// 人控输入按独立时间步成对执行。切换动作前的平面位置、速度和松杆后五拍逐一比较。
if(require.main===module) {
  const checked=[];
  for(const hz of [30,60,120]){
   for(const mode of ['brake','shoot','start','pass']){
    const at=Math.round(.22*hz), conf={hz,start:999,show:Math.round(.05*hz),n:at+Math.round(.2*hz),manual:true,[mode]:at};
    const run=trial(conf),direct=trial({...conf,button:false});
    const feet=r=>r.rows.slice(0,at+(mode==='brake'?5:0)).map(x=>[x.hx,x.hy,x.vx,x.vy]);
    const onset=r=>mode==='pass'?r.sent:mode==='brake'?r.rows.findIndex(x=>x.f>=at&&x.vy<r.rows[at-1].vy):r.start;
    const row={hz,mode,at,shown:run.pose,first:onset(run),plain:onset(direct),same:JSON.stringify(feet(run))===JSON.stringify(feet(direct))};
    checked.push(row);
   }
  }
  console.table(checked);
  for(const r of checked)assert(r.shown>0 && r.first===r.plain && r.same && r.first===r.at,'假传不得推迟有效输入');
}
// 经理人参数下只更换最后一名守将的横向落点。进攻人也由电脑控制。
if(require.main===module && i>=0) {
  const pair={cpu:true,seed0:141,x:-1,y:-3.65,dy:-1.2,def:'mccollum',n:85};
  const feed=trial({...pair,dx:-.6}), wide=trial({...pair,dx:.25});
  assert(feed.pose>0 && feed.pass>feed.pose && feed.sent>feed.pass && feed.caught>feed.sent);
  assert(wide.pose>0 && wide.read>wide.pose);
  const clear=trial({...pair,y:-4.25,dx:-.6});
  assert(clear.sent===0 && clear.pose<0,'空位真传无需等亮球');
  const score=trial({...pair,seed0:19201,dx:.25});
  assert(score.pose>=0 && score.read>score.pose && score.shot>score.read && score.pass<0);
  console.table([feed,wide,clear,score].map(({rows,...r})=>r));
}
