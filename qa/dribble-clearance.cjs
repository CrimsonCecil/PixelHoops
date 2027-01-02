'use strict';
// node qa/dribble-clearance.cjs   通过实战输入触发每条新增球路，不注入 action 或改属性。
const assert = require('node:assert/strict');
const {stage} = require('./spin-footwork.cjs');
const angles = {Hs:90,Hm:90,Ss:-90,S:-90,FX:-45,FD:45,BX:-135,BD:135,B:180};
const pos = b => [b.x,b.y,b.z];
const gap = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
function start(PH,key,row,h=1,hz=120,opts={}) {
  const {slot,context} = row, deg = angles[slot]*h, rad = deg*Math.PI/180;
  const s = stage(PH,key,{hand:h,angle:opts.angle||0,gap:opts.gap??(context==='mark'?1.8:5),dt:1/hz});
  const {d,p,tick,G} = s, speed = slot==='S'||slot==='Hm' ? 4 : 0;
  d.stun=opts.stun||0;
  Object.assign(p,{speed,vy:speed,handX:h*.33,drib:opts.phase??Math.PI/2});
  Object.assign(G.ball,{x:p.x+.34*h,y:p.y+.33,z:.13+.65*Math.abs(Math.sin(p.drib))});
  const from = pos(G.ball);
  if(opts.basic) tick(true,deg);
  else if(context==='back'||context==='drive') tick(true,deg,{my:context==='back'?-1:1});
  else tick(false,0,{mx:Math.sin(rad),my:Math.cos(rad),a3:true});
  return {...s,from};
}
const ph=require('./replay-record.cjs').load(null,()=>.36,true)
function distance(b,u,v) {
 const d=v.map((x,i)=>x-u[i]),r=[b.x-u[0],b.y-u[1],b.z-u[2]];
 const t=Math.max(0,Math.min(1,r.reduce((a,x,i)=>a+x*d[i],0)/(Math.hypot(...d)**2||1)));
 return Math.hypot(...r.map((x,i)=>x-t*d[i]));
}
let min=1,n=0,bad=0;
for(const key of ['kyrie','luka','holiday','curry','lebron'])for(const slot of ['S','Hs','Hm'])for(const context of ['open','mark'])for(const h of [1,-1])for(const hz of [30,60,120]){
 const {G,p,tick}=start(ph,key,{slot,context},h,hz);
 const a=p.action;if(!a?.floatCross&&!a?.hangBeat)continue;
 n++;
 for(let i=1;p.action===a&&i<hz;i++,tick(false)){
 const rig=ph.dishRig(p),b=G.ball,s=p.hand>0?'R':'L',hand=rig['hand'+s],dist=Math.min(distance(b,hand,rig['fg'+s]),distance(b,hand,rig['el'+s]));
 min=Math.min(min,dist);
 if(dist<ph.render.BALL_R-1e-5){bad++;console.log(key,slot,h,context,hz,i,a.dropping,a.handleHits,dist)}
 }}
console.log({n,bad,min});assert.equal(n,132);assert.equal(bad,0)
