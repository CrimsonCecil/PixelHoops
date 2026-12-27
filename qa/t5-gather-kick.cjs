// node qa/t5-gather-kick.cjs [--profile file]
// 固定同一次上篮起步，之后交给五人场。观察送臂、离手、接稳、出手，扣转上沿用同一次判断。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
let s = 83;
const PH = require('./replay-record.cjs').load(null,()=> (s=(Math.imul(s,1664525)+1013904223)>>>0)/2**32);
const {T5, game} = PH, {G,t5:A} = game, {T} = T5;
const profile=process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
function play(scene,seed) {
  const dunk=scene==='d2l', y=dunk?9.65:8.65;
  T5.stop(); game.seed(s=seed);
  T5.start({home:dunk?'OKC':'LAL',away:'ORL',human:-1,diff:1});
  Object.assign(T,{phase:'live',time:20,phaseT:1.2,off:0,possT:17,holdT:1.2,gt:18,
    trans:false,plOff:0,plUsed:true,ps:null,help:null,tipAt:-9,uDef:{1:'man'}});
  Object.assign(G,{phase:'live',time:20,off:0,needClear:false,intro:null,shotClock:14,lastShot:null});
  const [h,q]=G.players, defs=G.players.slice(5), helper=defs[1];
  const lead=scene==='closed'?[6.95*.35,y+.35*(11.94-y)]:[-.65,y-1.52,0,3.25];
  const help=scene==='clear'?[5.95,11.65]:scene==='stepLeft'?[-.78,10.16,.75,-.8]:[.03,y+1.46];
  const slots=[[0,y,0,4.55],[6.95,11.94],[-6.88,10.6],[-4.9,5.1],[2.1,4.4],
    lead,help,[-5.99,10.93],[-4.23,5.96],[2.37,5.33]];
  G.players.forEach((p,i)=>{
    const [x,py,vx=0,vy=0]=slots[i];
    Object.assign(p,{x,y:py,vx,vy,speed:Math.hypot(vx,vy),stam:92,stun:0,cd:0,z:0,vz:0,
      action:null,hasBall:false,prev:A.zeroInp(),face:i?Math.atan2(y-py,-x):Math.PI/2});
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  Object.assign(h,{gotT:18.8,gaUsed:true,catchDribbled:true,gather:false,dribDead:false});
  // 已持球推进 1.2 秒，记录推进中本来已经看到的空位。
  Object.assign(T,{phase:'live',off:0,holdT:1.2,possT:17,trans:false});
  for(const m of G.players.slice(1,5)) {
    m.f5.opn=defs.every(d=>dist(d,m)>=1.8);
    m.f5.opS=19.65;
  }
  game.seed(s=seed);
  A.startFinish(h,{...A.zeroInp(),my:1,sprint:true,a2:true},dunk?'auto':'lay','a2');
  assert.equal(h.action?.type,dunk?'dunk':'layup');
  const r={seed};
  for(let f=1;f<=165;f++){
    const a=h.action, near=dist(h,helper)<1.6, gathering=!!a?.inSteps;
    T5.tick(1/60);
    if (a?.jpChk && r.check==null) { r.check=f; r.near=near; r.gather=gathering; }
    if (a?.type==='dunk' && h.action?.type==='layup') {
      r.change=f; r.inherited=!!(a.jpChk && h.action.jpChk);
    }
    if (h.action?.type==='airPass') r.arm??=f;
    if (T.ps?.from===h && G.ball.state==='pass' && T.ps.t>=0) {
      r.sent??=f; r.to=T.ps.to.id;
    }
    if (q.hasBall && G.ball.holder===q.id) r.caught??=f;
    if (G.lastShot) {r.who=G.lastShot.who; r.shot=f; break;}
    if (G.phase!=='live' || G.off!==0) break;
  }
  return r;
}
function batch(scene){
  const rows=Array.from({length:12},(_,i)=>play(scene,i?Math.imul(2654435761,i+1)>>>0:101));
  const own=rows.filter(r=>!r.arm && r.who===0);
  const caught=rows.filter(r=>r.to===1 && r.arm<r.sent && r.sent<r.caught);
  const shots=caught.filter(r=>r.who===1 && r.shot-r.caught<=36);
  const changed=rows.filter(r=>r.change);
  console.log(scene,'接稳',caught.length,'接投',shots.length,'自己出手',own.length,'扣转上',changed.length);
  return {rows,own,caught,shots,changed};
}
const early=batch('open'), late=batch('stepLeft'), blocked=batch('closed'), clear=batch('clear'), swap=batch('d2l');
assert(early.rows.every(r=>r.check===1 && r.near));
assert(late.rows.every(r=>r.check>1 && r.gather && r.near),'收球开始无人贴身，协防真正赶到才做首次判断');
for(const g of [early,late]) {
  assert(g.shots.length>=2 && g.own.length>=2,'有出口时既能分球接投，又保留自己终结');
  assert.equal(g.caught.length+g.own.length,g.rows.length,'收球改传要真正离手、由目标人接稳');
  assert(g.caught.every(r=>r.arm===r.check),'未选分球时不能在同次起跳反复尝试');
}
for(const g of [blocked,clear]) assert(g.rows.every(r=>!r.arm && !r.sent && r.who===0),'封线或无人补防时由原持球人终结');
assert(swap.changed.length && swap.changed.some(r=>r.who===0),'实际发生扣转上并出手');
assert(swap.changed.every(r=>r.check<r.change && r.inherited && !r.arm && !r.sent),'换动作不能再抽一次分球');
