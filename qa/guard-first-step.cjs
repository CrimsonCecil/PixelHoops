// node qa/guard-first-step.cjs --profile C1.json
'use strict';
const assert=require('node:assert/strict');
require('./brain-handles.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
function trial(arch,deg,defender,side=1,seed=721) {
  const run=true,dy=5.1,dx=0;
  T3.stop(); game.seed(417);
  const slots=[arch,'strus','portis',defender,'jjj','nurkic'].map((arch,i)=>({arch,role:i===3?'cpu':'human'}));
  T3.start({slots,local:3,clock:18,target:21,diff:1,brain:true,replay:false});
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,shotClock:18,chk:null,intro:null,banner:null,needClear:false,freeze:0});
  const ps=G.players, pts=[[0,3],[-5.9,3],[5.9,3],[dx,3.1+dy],[-5.9,12],[5.9,12]];
  for(const p of ps) Object.assign(p,{x:pts[p.id][0],y:pts[p.id][1],vx:0,vy:0,z:0,vz:0,speed:0,
    face:-Math.PI/2,stam:100,stun:0,action:null,cd:0,hasBall:false,opp:ps[(p.id+3)%6],prev:A.zeroInp(),off:false});
  const h=ps[0];
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false,noPick:0});
  A.pickup(h);
  Object.assign(T,{marks:new Map(ps.slice(3).map((p,i)=>[p,ps[i]])),defTeam:1,acquired:29,nextPass:31,nextPick:35,cover:null,pass:null,pick:null,handoff:null});
  Object.assign(h,{y:3.1,face:Math.PI/2,hand:side,gotT:29,gather:false,gaUsed:true,dribDead:false,catchDribbled:true});
  G.ball.y=h.y; G.needClear=false; game.seed(seed);
  const mx=Math.sin(deg*Math.PI/180),my=Math.cos(deg*Math.PI/180);
  const rows=[],d=ps[3];
  for(let i=-36;i<70;i++){
    const ins=ps.map(()=>A.zeroInp());
    Object.assign(ins[0],i<0?{my:run?.68:0}:!i?{a3:true,dribble:true,rsNoFin:true,mx,my}:
      i<26?{mx:mx*.86,my:my<-.6?-.6:.58,sprint:true}:{my:1,sprint:true,mx:-Math.sign(mx)*.13});
    T3.tick(1/60,ins);
    const q=d.ai.rx?.shade;
    rows.push({f:i+37,move:h.action?.type==='move',x:d.x,hx:h.x,v:d.vx,w:d.loadShift?.x,stun:d.stun,mode:q?.mode,at:q?.at,aim:q?.side});
  }
  const first=rows.find(t=>t.mode),finish=rows.find(t=>t.f>37&&!t.move);
  assert(rows[36].move && finish);
  const act=rows.slice(36,finish.f-1);
  console.log(arch,deg,defender,first?.f,first?.mode,finish.f,rows[51].x);
  if(rows[36].stun>0){assert(!first);return null;}
  assert(first && first.f>37 && first.f<45 && Math.abs(first.hx)<.01);
  assert.equal(new Set(act.filter(t=>t.mode).map(t=>[t.mode,t.at,t.aim].join('/'))).size,1);
  assert(act.every(t=>!(t.stun>0)));
  assert.equal(act.length,arch==='kyrie'?27:34);
  assert(side*rows[51].x>.03 && side*rows[51].w>0);
  if(arch==='kyrie')assert(rows.slice(51,66).some(t=>t.v*side<-.2));
  return rows[51];
}
const a=trial('kyrie',-90,'caruso'),b=trial('kyrie',-90,'dort'),c=trial('kyrie',-90,'gobert');
assert(a.x>b.x && b.x>c.x && a.mode==='press' && c.mode==='sag');
const left=trial('kyrie',90,'caruso',-1);
assert(Math.abs(a.x+left.x)<.002);
assert.equal(trial('kyrie',-90,'dort',1,441).mode,'hold');
assert(trial('luka',90,'caruso').aim>0);
assert.equal(trial('kyrie',-90,'shaq'),null);
