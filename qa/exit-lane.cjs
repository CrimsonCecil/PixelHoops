// node qa/exit-lane.cjs --profile C1.json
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
    rows.push({gap:Math.hypot(h.x-d.x,h.y-d.y),hy:h.y,why:T.brain?.last?.[0]?.why,act:h.action?.type,pressure:d.loadShift?.catchFoot?.pressure||0,atFoot:d.loadShift?.catchFoot?.at,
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

// 同一输入交给电脑，核对实际推进、出手、改线。脚步和起招不因出口选择改变。
function check(a,d,seed=721,side=1,y=3.1) {
  const z=trial(a,-90*side,d,side,seed,true,y);
  const r=z.rows.slice(z.end-1,z.end-1+48);
  const depth=p=>Math.hypot(p.hx,p.hy-12.425);
  const gain=Math.max(...r.map(p=>depth(r[0])-depth(p)));
  const gap=Math.min(...r.map(p=>p.gap));
  const outside=r.some(p=>p.why?.includes('外肩'));
  console.log({gain,gap,outside,decision:r[1].why});
  return {...z,gain,gap,outside};
}
const hold=check('kyrie','holiday',67), shooter=check('curry','holiday'),
  mirrored=check('kyrie','caruso',721,-1), pressure=check('kyrie','caruso'),
  tall=check('kyrie','gobert'), pull=check('harden','gobert'),
  lane=check('nash','caruso');
assert.equal(hold.end,64);
assert(hold.outside && hold.gain>1.8 && hold.gap>1 && !hold.launch);
assert(mirrored.outside && mirrored.gap>1.35 && mirrored.gain>1.4);
assert(pressure.outside && pressure.end===mirrored.end && pressure.launch>pressure.end+20);
assert(tall.outside && tall.end===hold.end && tall.gap>1.65 && !tall.launch);
assert(lane.outside && lane.gain>3.25 && lane.gap>1);
assert(shooter.launch===shooter.end+1 && shooter.release===85);
assert(pull.launch>pull.end+10 && pull.release===106);

// 外线拉开以后，区分继续运招和实际推进。保持相同输入及同一条投篮、碰撞结算链。
const rollPast=check('iverson','gobert'), power=check('lebron','gobert'),
  guard=check('iverson','dort',67,1,3.95), drop=check('iverson','gobert',67,1,3.95);
// f5b18c23 的历史卡按发布时校准。分别锁定两套固定回放的实测轨迹。
assert(Math.abs(rollPast.gain-1.9003)<.001 && rollPast.gap>1.79 && !rollPast.launch);
assert(power.gain>1.7 && power.gap>1.2 && !power.launch);
assert(drop.end===guard.end && Math.abs(drop.gain-2.8526)<.001 && drop.gap>1.28);
assert(Math.abs(guard.gain-2.5175)<.001 && guard.gap>1.46 && guard.launch===125);
