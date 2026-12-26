// 19:02 吹杨借小贾掩护的站位，对照有／无空位；再用真实步伐检验变向和跟防。
const assert = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('./replay-record.cjs');
let random = 41;
const PH = load(null, () => ((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296));
if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
const { game, T3 } = PH, { G, t5:A } = game, T = T3.T, dt = 1/60;
function stage(points, { humans = [2], keys = ['trae','reggiemiller','jjj','curry','lebron','shaq'], age = 1.2, seed = 9, mirror = 1 } = {}) {
  T3.stop(); game.seed(41); random=seed+40;
  T3.start({ local:humans[0], clock:24, replay:false, slots:keys.map((arch,i)=>({arch,role:humans.includes(i)?'human':'cpu'})) }); A.checkStep(2);
  Object.assign(G,{phase:'live',time:30,off:0,intro:null,chk:null,tape:null,needClear:false,shotClock:18});
  const [h,w,s,d,j,b]=G.players;
  for (const [i,p] of G.players.entries()) {
    const [x,y,vx=0,vy=0,face=Math.PI/2]=points[i];
    Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror===1?face:Math.PI-face,speed:Math.hypot(vx,vy),
      z:0,vz:0,stun:0,action:null,cd:0,prev:{},hasBall:false,cutUntil:0});
  }
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false}); A.pickup(h);
  Object.assign(h,{gather:false,dribDead:false,gotT:G.time-age,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  Object.assign(T,{defTeam:1,cover:null,swap:null,nextPass:0,nextPick:99,acquired:h.gotT,marks:new Map([[d,h],[j,w],[b,s]])});
  for (const [q,p] of T.marks) { q.opp=p; p.opp=q; }
  game.seed(seed*7919);
  const step = (values={}) => T3.tick(dt,Object.fromEntries(Object.entries(values).map(([i,v])=>[i,{...A.zeroInp(),...v}])));
  return { h,w,s,d,j,b,step };
}

const replay = [[-5.956,7.313,0,0,.708],[6.992,11.874,0,0,1.504],[-4.222,7.55,-1.813,4.319,1.975],
  [-4.467,8.448,0,0,3.793],[6.054,12.368,0,0,-5.649],[-3.471,8.054,-1.629,3.888,-4.324]];
let attacks=0;
for (const mirror of [-1,1]) for (const seed of [2,5,8]) {
  const {h,w,step}=stage(replay,{age:.433,mirror,seed});
  Object.assign(G.ball,{x:-5.598*mirror,y:7.42,z:1.025});
  let hit=false, badPass=false;
  // 留满三秒，借挡、起步和腾空之后按球离手统计，不能把已经起跳当出手。
  for (let f=0;f<180;f++) {
    const [x,y]=[[-.338,.861],[-.235,.59],[-.162,.262],[-.096,.201]][f]||[0,0];
    step({2:{mx:x*mirror,my:y,k3:{B:f>=1&&f<54}}});
    hit ||= T.pick?.contact?.target===h || Boolean(h.ai.pickEdge);
    if (T.pass?.from===h && T.pass.to===w && hit) {
      badPass=G.players.slice(3).some(p=>Math.hypot(p.x-w.x,p.y-w.y)<1.85);
      break;
    }
    if (G.lastShot?.who===h.id) { attacks+=+(G.lastShot.zone==='lay'); break; }
    if (!h.hasBall) break;
  }
  assert(hit && !badPass,'挡拆后不能把球直接转给被贴住的弱侧');
}
if (process.argv[2]) assert(attacks>=3,'线上 C1 接触和跑速下，可以继续借挡打到篮下');

for (const side of [-1,1]) for (const cover of [false,true]) {
  const {h,step}=stage([[0,6.5],[-6.8,12],[6.6,12],[.15*side,7.74,3.5*side,0],[-5.8,11.8],
    cover?[-1.35*side,7.35]:[5.6,11.8]],{humans:[2,3,4,5]});
  let first;
  T.decisionTest=e=>{if(e.player===h.id)first??=e;};
  for (let f=0;f<22;f++) step({2:{},3:{mx:side},4:{},5:{}});
  delete T.decisionTest;
  if (cover) assert(!first?.reason.includes('变向攻反肩'),'对位已经重心偏移，但反肩有人补防');
  else assert(first?.reason.includes('变向攻反肩') && h.x*side < -0.35,'有空侧才突破，能换左右两侧');
}

function turn(key, ball) {
  const keys=['trae','reggiemiller','jjj','curry','lebron','shaq'], id=ball?3:4;
  keys[id]=key;
  const {h,w,d,j,step}=stage([[0,5.8],[-.35,7],[-6,11],[0,7.4],[-.35,8.24],[-6,12.6]],
    {keys,humans:ball?[0,1,2,4,5]:[0,1,2,3,5]});
  const p=ball?h:w, q=ball?d:j;
  let reversed=null, answered=null;
  // 反向指令后再观察一秒，包含识别、制动和反向第一步。
  for (let i=0;i<25+60;i++) {
    step({[p.id]:{mx:i<25?1:-1,sprint:true}});
    if (i>=25 && p.vx<-.25) reversed??=i;
    if (reversed!=null && q.vx<-.25) answered??=i;
  }
  assert(answered!=null,'能恢复跟防');
  return answered-reversed;
}
const guards=['white','curry','shaq'];
const on=guards.map(k=>turn(k,true)), off=guards.map(k=>turn(k,false));
assert(on[0]>0 && on[1]>on[0] && on[2]>on[1] && off[2]>=off[0]+4,'同样变向时外防强弱要体现到真实转身脚步');
console.log('PASS 19:02 screen read, mirrored counters, and reversal tracking:',{attacks,on,off});
