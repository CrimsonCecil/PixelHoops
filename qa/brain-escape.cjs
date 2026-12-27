// node qa/brain-escape.cjs [--profile file]
// 经理人录像第776帧。只用可见站位和速度作输入，重建已收球的情景，不推断当时的随机种子。
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3;
const arg=process.argv.indexOf('--profile');
if(arg>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[arg+1],'utf8')));
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
const positions=[
  [-4.198,8.225,2.668,-2.075,10.064,98.095],[2.903,11.824,-.048,-.257,.47,98.212],
  [5.277,8.174,.291,.337,-.518,83.459],[-4.375,6.917,5.135,-3.955,-13.201,96.072],
  [4.231,11.36,0,0,9.441,90.379],[5.972,7.778,0,0,-3.801,88.635]
];
function trial({arch='jalensmith',clock=18.2,open=false,dead=true,side=1,number=721}={}){
  T3.stop();m.cancel();game.seed(seed=number);
  assert(m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=['harper','holiday','robwilliams','giddey','cwilson',arch].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,clock:24,brain:true,target:21,replay:false,slots},bench);
  bench.foe.plan={...bench.foe.plan,attack:'auto',core:-1};
  A.checkStep(2);
  Object.assign(G,{time:31,phase:'live',off:1,score:[5,0],shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[5],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=positions[i],opp=P[(i+3)%6];
    Object.assign(p,{x:side*x,y,vx:vx*side,vy,speed:Math.hypot(vx,vy),face:side===1?face:Math.PI-face,
      stam,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),
      dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i<3) marks.set(p,opp);
  });
  if(open)P[2].x=side*1.9;
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:27.533,defTeam:0,nextPass:30.7,nextPick:30.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:27.533,passCatchT:27.533,gaCatch:27.533,catchDribbled:true,gaUsed:true,gather:dead,dribDead:dead});
  game.seed(seed=number);
  const r={arch,side},prev=[h.x,h.y];let to;
  for(let f=0;f<300&&G.phase==='live'&&G.off===1;f++){
    const old=h.hasBall;
    T3.tick(1/60,{});
    const c=T.brain.last?.[5];
    if(!f) {
      r.first=c?.kind;
      r.blocked=c?.options.filter(o=>o.kind==='pass'&&!o.blocked).length===0;
      r.reasons=c?.options.filter(o=>o.kind==='pass').map(o=>o.blocked);
    }
    if(old&&h.hasBall&&!h.action)r.travel=Math.max(r.travel||0,Math.hypot(h.x-prev[0],h.y-prev[1]));
    if(h.action?.type==='shot')r.shot??=f;
    if(G.stats[h.id].fga){r.release=f;break}
    if(T.pass?.from===h&&!to){ to=T.pass.to;r.to=to.id;r.pass=f;r.move=Math.hypot(to.x-positions[to.id][0]*side,to.y-positions[to.id][1]); }
    if(to?.hasBall){
      r.catch??=f;
      if(f>r.catch && T.brain.last?.[to.id]?.kind && T.brain.last[to.id].kind!=='wait'){
        r.next=T.brain.last[to.id].kind;break
      }
    }
  }
  return r;
}
for(let side of [1,-1])for(const test of [{},{open:true},{clock:.78},{arch:'curry'},{dead:false}]){
  const r=trial({...test,side});
  console.log(JSON.stringify(r));
  if(test.open||test.clock){
    assert.equal(r.first,'shot');
    assert.equal(r.shot,0);
    assert(r.release>0 && r.release<(test.clock??18.2)*60,'空位或读秒实际完成离手');
  }else if(test.dead===false){
    assert(['move','handle'].includes(r.first)&&r.travel>.5,'可以继续运球时从空侧离开');
  }else{
    assert(r.blocked && r.first==='wait' && r.travel<.05,'停球两线被封时合法护球');
    assert(r.pass>0 && r.pass<70 && r.move>(test.arch ? .1 : .4),'接应跑开，出现安全传线就传');
    assert(r.to===4 && r.catch>r.pass && r.next && !r.shot,'从跑位到传球、接稳、继续下一拍');
  }
}
