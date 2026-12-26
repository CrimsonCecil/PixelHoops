// 经理人 12-26 17:10，3:08.52 手递手前一帧。录像没有防守指派，分别用大本、锡安领防重演。
// 保留六人的位置、速度、朝向和体力，从球到手前最后一帧开始，由真实接球、掩护、决策和移动结算。
const assert = require('node:assert/strict');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
const tick=()=>T3.tick(1/60,{});
const pos=[
  [-3.409,6.134,0,0,-0.702,83.615], [1.575,3.744,0,0,4.018,84.624], [1.242,4.638,0,0,-1.176,83.813],
  [-2.917,7.174,-0.922,-3.141,-1.862,84.623], [1.594,6.086,0.795,-0.697,-1.492,82.906], [1.143,5.425,0,0,-1.188,85.303]
];

function replay({who='jbrown', mirror=1, mark='early', shotClock=17}={}) {
  T3.stop(); m.cancel(); m.plan({core:2,attack:'pick',defense:'auto'});
  const {config,bench}=m.begin(); game.seed(seed=101);
  const slots=['jerome',who,'duren','trae','zion','bwallace'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[8,10],shotClock,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players, h=M[1], s=M[2];
  M.forEach((p,j)=>{
    const [x,y,vx,vy,face,stam]=pos[j];
    Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
  });
  if (mark==='cut') Object.assign(M[4],{x:0.23,y:3.63,vx:0,vy:0});
  if (mark==='open') { // 提前沉退，射手在射程内接球
    h.y+=1.35; s.y+=1.35;
    Object.assign(M[4],{x:-3,y:9,vx:0,vy:0}); Object.assign(M[5],{x:4.5,y:9,vx:0,vy:0});
  }
  Object.assign(G.ball,{x:s.x,y:s.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(s); G.needClear=false;
  Object.assign(s,{gather:false,dribDead:false,gotT:G.time-0.52,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  const marks=new Map((mark==='late'?[0,1,2]:[0,2,1]).map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:s.gotT,defTeam:1,nextPass:G.time+1.1,nextPick:G.time+3,cover:null,swap:null});
  const point=A.catchPt(h);
  s.hasBall=false; Object.assign(G.ball,point,{holder:-1,state:'pass'});
  T.pass={from:s,to:h,kind:'chest',fromSpot:{x:s.x,y:s.y},route:{spot:{x:h.x,y:h.y},exchange:true,handoff:-mirror},
    error:0,t:.22,duration:.22,faced:true,miss:0,ext:{...point,t:0,T:1/60}};
  tick();
  assert(h.hasBall);
  const start=h.x, stats={hit:false,roll:false,shot:false,reversed:false,across:0,forward:0};
  for(let j=0;j<64;j++) {
    tick();
    if(T.pick?.handoff && T.pick.hit) stats.hit=true;
    if(T.pick?.phase==='roll' && !s.screen3) stats.roll=true;
    if(h.action?.type==='shot') stats.shot=true;
    if(j<22 && h.vx*mirror>1.5) stats.reversed=true;
    if(j===20) stats.across=(start-h.x)*mirror;
    if((s.y-pos[2][1])>stats.forward) stats.forward=s.y-pos[2][1];
    if(!h.hasBall || G.phase!=='live') break;
  }
  return stats;
}
for(const opt of [{},{mirror:-1},{who:'curry'},{who:'iverson'},{mark:'late'}]) {
  const r=replay(opt);
  assert(!r.reversed && r.across>0.9,JSON.stringify({opt,r}));
  assert(r.roll && r.forward>0.5,'递球后站稳再顺下 '+JSON.stringify({opt,r}));
  if(!opt.mark) assert(r.hit,'真实碰撞仍要结算');
}
assert(replay({mark:'cut'}).reversed,'有人提前站住出口时要能放弃原路');
assert(replay({who:'curry',mark:'open'}).shot,'沉退时保留射手的空位接投');
assert(replay({shotClock:1.2}).shot,'读秒优先出手');
console.log('PASS 手递手早撞、晚到、镜像与不同持球人，真实封路、空位接投和读秒。');
