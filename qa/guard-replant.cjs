// node qa/guard-replant.cjs --profile C1.json
'use strict';
const assert=require('node:assert/strict');
require('./brain-handles.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
function trial(arch,deg,defender,side=1,seed=721,auto=false,y=3.1) {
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
  Object.assign(h,{y,face:Math.PI/2,hand:side,gotT:29,gather:false,gaUsed:true,dribDead:false,catchDribbled:true});
  ps[3].y=y+dy; G.ball.y=h.y; G.needClear=false; game.seed(seed);
  const mx=Math.sin(deg*Math.PI/180),my=Math.cos(deg*Math.PI/180);
  const rows=[],d=ps[3];
  for(let i=-36;i<90;i++){
    if(i===1 && auto)h.ctrl='cpu';
    const ins=ps.map(()=>A.zeroInp());
    Object.assign(ins[0],i<0?{my:run?.68:0}:!i?{a3:true,dribble:true,rsNoFin:true,mx,my}:
      i<26?{mx:mx*.86,my:my<-.6?-.6:.58,sprint:true}:{my:1,sprint:true,mx:-Math.sign(mx)*.13});
    T3.tick(1/60,ins);
    const q=d.ai.rx?.shade;
    rows.push({pressure:d.loadShift?.catchFoot?.pressure||0,atFoot:d.loadShift?.catchFoot?.at,
      choice:T.brain?.last?.[0]?.kind,shot:h.action?.type==='shot',release:G.ball.state==='shot' && G.ball.shot?.shooter===0,f:i+37,move:h.action?.type==='move',x:d.x,hx:h.x,v:d.vx,w:d.loadShift?.x,stun:d.stun,mode:q?.mode,at:q?.at,aim:q?.side});
  }
  const step=rows.filter(q=>q.pressure>0);
  const end=rows.find(q=>q.f>37&&!q.move).f;
  const launch=rows.find(q=>q.shot)?.f, release=rows.find(q=>q.release)?.f;
  console.log(arch,defender,deg,side,seed,end,step.length,launch,release);
  assert(new Set(step.map(q=>q.atFoot)).size<=1);
  assert(step.every(q=>!q.stun && q.pressure<=1 && q.f>37));
  return {rows,end,step,launch,release};
}
const c=trial('kyrie',-90,'caruso'),m=trial('kyrie',90,'caruso',-1);
assert.equal(c.end,64);
assert.equal(m.end,c.end);
assert(c.step.length>6 && c.step.length<25);
for(let i=36;i<74;i++)assert(Math.abs(c.rows[i].x+m.rows[i].x)<.002);
assert(c.rows[59].w>.5 && Math.abs(c.rows[59].v)<.4 && c.rows[74].v < -2);
assert(trial('kyrie',-90,'dort').rows[63].v<c.rows[63].v);
for(const t of [trial('kyrie',-90,'gobert'),trial('luka',90,'caruso'),trial('kyrie',-90,'shaq')])
  assert.equal(t.step.length,0);
for(const t of [trial('curry',-90,'holiday',1,721,true), trial('kyrie',-90,'caruso',1,67,true,3.95)])
  assert(t.launch===t.end+1 && t.release>t.launch && t.release<t.launch+40);
const stay=trial('kyrie',-90,'gobert',1,67,true,3.95);
assert(!stay.launch || stay.launch>stay.end+5);
