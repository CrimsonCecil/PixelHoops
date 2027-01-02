// node qa/dribble-beats.cjs --profile C1.json
'use strict';
const assert=require('node:assert/strict');
require('./brain-handles.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
function check(arch,deg,label,frames,defender='holiday',run=true,dy=5.1,dx=0,clock=18) {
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
  Object.assign(h,{y:3.1,face:Math.PI/2,hand:1,gotT:29,gather:false,gaUsed:true,dribDead:false,catchDribbled:true});
  G.ball.y=h.y; G.needClear=false; game.seed(721);
  const mx=Math.sin(deg*Math.PI/180),my=Math.cos(deg*Math.PI/180);
  let a,t=0,peak=0,hits=0,end;
  for(let i=-36;i<70;i++){
    if(i===0 && clock<18) G.shotClock=clock;
    const ins=ps.map(()=>A.zeroInp());
    Object.assign(ins[0],i<0?{my:run?.68:0}:!i?{a3:true,dribble:true,rsNoFin:true,mx,my}:
      i<26?{mx:mx*.86,my:my<-.6?-.6:.58,sprint:true}:{my:1,sprint:true,mx:-Math.sign(mx)*.13});
    T3.tick(1/60,ins);
    if(i<0)continue;
    if(!i){
      a=h.action;assert.equal(a?.type,'move');
      assert.equal(a.floatCross?'float':a.pace?.label,label);
      assert.equal(Math.round((a.pace?.extra||0)*60),frames);
      if(label==='hang' && frames===14)assert(a.hangBeat && !a.floatCross);
    }
    if(h.action!==a){end=i;break}
    assert(h.hasBall && a.t>t && Number.isFinite(h.vx+h.vy) && G.ball.z>=.13-1e-6);
    t=a.t;peak=Math.max(peak,G.ball.z);
    if(Math.abs(G.ball.z-.13)<1e-6)hits++;
  }
  assert(end && Math.abs(end-(60*a.T+frames))<=1.01,arch+' '+deg+' 动作时长');
  if(a.handle)assert.equal(hits,label==='pair'?2:1);
  if(a.hangBeat)assert(peak>1.14);
  console.log(arch,defender,deg,a.handle||a.kind,label,frames,end,hits);
}
check('luka',90,'hang',14);
check('luka',90,'hang',14,'caruso');
check('luka',90,'hang',7,'caruso',true,3.6,.35);
check('luka',90,undefined,0,'holiday',true,5.1,0,1.25);
check('lebron',90,'shoulder',7);
check('kyrie',90,'inout',10);
check('curry',-90,'legs',11);
check('kyrie',-90,'float',13);
check('kyrie',-45,'behind',9);
check('kobe',-45,'spin',8);
check('holiday',-45,'cross',11);
check('luka',180,'stepback',7);
check('shaq',135,'retreat',8);
check('curry',90,'pair',9,'holiday',false,4);
check('luka',0,'prep',11,'holiday',false,4);
