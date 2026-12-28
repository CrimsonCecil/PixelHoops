'use strict';
const assert=require('node:assert/strict');
function loadVersion(before=false) {
  const load=()=>require('./replay-record.cjs').load(null,()=>.36,true);
  if(!before)return load();
  const fs=require('node:fs'), path=require('node:path'), read=fs.readFileSync;
  const game=require.resolve('../js/game.js');
  const source=require('node:child_process').execFileSync('git',['show','1cec278:js/game.js'],
    {cwd:__dirname,encoding:'utf8',maxBuffer:4*1024*1024});
  try {
    fs.readFileSync=(file,...args)=>typeof file==='string'&&path.resolve(file)===game?source:read(file,...args);
    return load();
  } finally {fs.readFileSync=read;}
}
const dirs=[[1,1],[-1,1],[1,-1],[-1,-1],[0,-1]];
const dist=(v,w)=>Math.hypot(...v.map((x,i)=>x-w[i]));
function scene(PH, family, index, {key='bridges',side=1,hz=60,seed=17,defender=family==='guard',initial=0,
  neutral=false,short=false,held=false,clutch=false,steer=dirs[index],timing=0}={}) {
  const {game:gm,render:{HOOP:H}}=PH, {G}=gm, dt=1/hz, dunk=family==='single'||family==='double';
  const speed=family==='power'?0:4.8, distance=speed?3.35:1.8;
  gm.newGame({mode:'2p',arch0:key,arch1:'white',target:99});
  gm.seed(seed);
  Object.assign(G,{time:10,phase:'live',off:0,chk:null,intro:null,needClear:false,forceDunk:null,forceSty:null});
  G.vopt.replay=false;
  const [p,d]=G.players,b=G.ball,zero=gm.t5.zeroInp();
  Object.assign(p,{x:0,y:H.y-distance,vx:0,vy:speed,speed,face:Math.PI/2,hasBall:true,
    z:0,vz:0,hand:side,ctrl:'p1',sk:{...p.sk,ready:false}});
  Object.assign(d,{x:side*.99,y:p.y+.22,off:!defender,hasBall:false,face:-Math.PI/2,vx:0,vy:0,stun:0});
  Object.assign(b,{state:'held',holder:0,x:p.x+.2*side,y:p.y,z:1.12,dead:false});
  const length=Math.max(1,Math.hypot(...steer));
  let i=0,a;
  function step() {
    const active=a?.inSteps&&!neutral&&(!short||i===1);
    const inp=i===0?{...zero,mx:initial,my:1,a1:true,sprint:dunk}:
      {...zero,mx:active?steer[0]/length:0,my:active?steer[1]/length:0,sprint:family==='burst'&&active,
        a1:dunk?held:(a.inSteps||a.t+dt<a.ideal+timing)&&!(clutch&&!a.inSteps&&a.t<.055)};
    gm.tick(dt,q=>q===p?inp:zero);
    i++;
    a??=p.action;
    if(!a||p.action!==a||i>3*hz)return null;
    const u=a.inSteps?-1:a.t/(a.type==='dunk'?.8*a.T:a.ideal);
    return {i,a,u,inp,done:!!(a.done||a.released)};
  }
  return {G,p,b,dt,step};
}
const samples=['bridges','kobe','zion','dosunmu','tmac','mutombo'];
const groups=['run','burst','guard','power','single','double'];
function measure(PH,family,index,opts={}) {
 const {G,p,b,dt,step}=scene(PH,family,index,opts);
 const inputs=[], held=[], H=PH.render.HOOP;
 let a,f,seen,prev,release,gap=0,peak=0,head=1,follow=0,at;
 while(f=step()){
   a=f.a;
   const {u,inp}=f;
   if(!release)inputs.push([inp.mx,inp.my,inp.a1,inp.sprint]);
   seen??=a.finishMove;
   if(f.done){
     release??={i:f.i,d:Math.hypot(b.x-H.x,b.y-H.y),z:b.z-H.z};
     follow=Math.max(follow,p.pose[a.hand>0?'flR':'flL']);
     continue;
   }
   const k=PH.dishRig(p), c=[b.x,b.y,b.z];
   if(u<0)continue;
   const replay=PH.dishRig({...p,action:null});
   assert(p.hasBall && b.state==='held' && b.holder===p.id && dist(k.ball,c)<1e-6 && dist(replay.ball,c)<1e-6);
   if(prev && dist(c,prev)/dt>peak){peak=dist(c,prev)/dt;at=u;}
   prev=c;
   gap=Math.max(gap,Math.min(dist(c,k.handL),dist(c,k.handR)));
   head=Math.min(head,dist(c,k.head));
   const armx=a.hand>0?'R':'L',other=armx==='L'?'R':'L';
   const local=v=>[(v[0]-p.x)*a.hand,v[1]-p.y,v[2]-p.z];
   const coords=(k,c)=>[c,k['hand'+armx],k['hand'+other],k['knee'+armx],k['knee'+other],k['foot'+armx],k['foot'+other],k.head].map(local);
   const frame={u,points:coords(k,c)};
   // 离线复算同一副标准骨架，不改场上球员。排除身高、体型、弹性缩放和吸筐造成的假差异。
   if(opts.hz===60 && a.finishMove){
     const std=PH.dishRig({...p,col:{bw:1,wing:1},h:1.95,sq:1,armS:null,face:Math.PI/2,grip:{...p.grip,rim:0}});
     frame.standard=coords(std,std.ball);
   }
   held.push(frame);
 }
 const shot=G.lastShot;
 return {a,seen,held,inputs,release,peak,at,gap,head,follow,shot,land:!p.action&&!p.grip&&!p.z,
   result:[a?.v,a?.sty,a?.T,a?.ideal,release?.i,shot?.e,shot?.prob,shot?.made]};
}
const near=(r,u)=>r.held.reduce((x,y)=>Math.abs(x.u-u)<Math.abs(y.u-u)?x:y);
function contrast(a,b,mirror=false,rig='points'){
 let ball=0,limb=0;
 for(const u of [.15,.23,.31,.4,.48,.56,.64,.72,.8,.88,.94]){
   const x=near(a,u)[rig],y=near(b,u)[rig];
   for(let i=0;i<x.length;i++){
     const j=mirror?[0,2,1,4,3,6,5,7][i]:i;
     const v=mirror?[-y[j][0],y[j][1],y[j][2]]:y[j];
     const d=dist(x[i],v);
     if(i===0)ball=Math.max(ball,d);
     else limb=Math.max(limb,d);
   }
 }
 return {ball,limb};
}
function roster(PH) {
 const gm=PH.game, {G}=scene(PH,'run',0), cards=Object.getOwnPropertyNames(gm.ARCH);
 const ids=new Set(), names=new Set(),commands=new Set(),counts={}, distribution={};
 let eligible=0;
 for(const key of cards){
   const arch=gm.ARCH[key], list=gm.personalFinishes(arch);
   const p=G.players[0]=gm.t5.makePlayer(0,key,'p1');
   Object.assign(p,{x:0,y:PH.render.HOOP.y-3.35,vx:0,vy:4.8,speed:4.8,hasBall:true,action:null,stam:100});
   const dunk=gm._dbg.finPlan(p).dunk;
   if(dunk)eligible++;
   assert.equal(list.length,dunk?30:20,key);
   assert.equal(new Set(list.map(m=>m.id)).size,list.length,key);
   assert.equal(list.filter(m=>m.type==='dunk').length,dunk?10:0,key);
   for(const m of list){
     assert(m.trigger && m.name && m.id,key);
     if(!ids.has(m.id))counts[m.family]=(counts[m.family]||0)+1;
     ids.add(m.id);names.add(m.name);commands.add(m.command);
   }
   distribution[list.length]=(distribution[list.length]||0)+1;
 }
 assert.equal(ids.size,180);assert.equal(names.size,180);assert.equal(commands.size,20);
 assert.equal(gm.personalFinishes('unknown').length,0);
 console.log('cards',cards.length,{eligible,distribution,counts,actions:ids.size,commands:commands.size});
 return ids;
}
function main(){
 const PH=loadVersion(),before=loadVersion(true),gm=PH.game;
 const ids=roster(PH),rows=[],seen=new Set(), stats={pairs:0,frames:0,gap:0,head:1,peak:0,baselineBall:2,baselineLimb:2};
 function pair(family,index,o){
   const a=measure(PH,family,index,o),b=measure(before,family,index,o);
   const tag=[family,index,JSON.stringify(o)].join(' ');
   assert.deepEqual(a.inputs,b.inputs,tag+' input');
   assert.deepEqual(a.result,b.result,tag+' timing/odds');
   assert(a.land&&b.land&&a.release&&Number.isFinite(a.shot?.prob),tag+' incomplete');
   return {a,b,tag};
 }
 for(const hz of [60,30,120])for(const family of groups)for(const key of samples)for(let i=0;i<5;i++){
   const {a,b,tag}=pair(family,i,{key,hz,seed:family==='single'?1:17});
   const m=gm.personalFinishes(key).filter(m=>m.family===family)[i];
   assert.equal(a.seen,m.id,tag);assert.equal(a.shot.name,m.name,tag);
   assert(!b.seen && b.shot.name!==a.shot.name,tag+' old');
   assert(a.follow>.12 && a.head>.245 && a.gap<PH.render.BALL_R+.001 && a.peak<24,
     tag+' wrist/head/hand/speed '+[a.follow,a.head,a.gap,a.peak]);
   if(m.type==='dunk')assert(a.shot.made&&a.release.d<.23&&a.release.z>=0,tag+' rim');
   const change=contrast(a,b);
   assert(change.ball>.18 && change.limb>.18,tag+' baseline '+JSON.stringify(change));
   stats.baselineBall=Math.min(stats.baselineBall,change.ball);stats.baselineLimb=Math.min(stats.baselineLimb,change.limb);
   stats.pairs++;stats.frames+=a.held.length;
   stats.gap=Math.max(stats.gap,a.gap);stats.head=Math.min(stats.head,a.head);stats.peak=Math.max(stats.peak,a.peak);
   if(hz===60){seen.add(a.seen);rows.push(a);}
 }
 assert.deepEqual(seen,ids);
 console.log('same inputs',stats);
 // 球心、双手、双膝、双脚及头部均以运动员为原点，归一到右手，再反射并交换左右关节复查。
 for(const rig of ['points','standard']){
   let minBall=2,minLimb=2,comparisons=0;
   for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++)for(const mirror of [false,true]){
     const a=rows[i],b=rows[j],{ball,limb}=contrast(a,b,mirror,rig);
     assert(ball>.12 && limb>.2,[a.seen,b.seen,mirror,ball,limb].join(' '));
     minBall=Math.min(minBall,ball);minLimb=Math.min(minLimb,limb);comparisons++;
   }
   console.log('pairwise incl. mirrors',rig,{comparisons,minBall,minLimb});
 }
 for(const [family,opts,old] of [
   ['run',{neutral:true}],['run',{short:true}],['run',{initial:.61}],['run',{steer:[.32,.32]}],
   ['single',{key:'curry'}],['single',{held:true}],['single',{seed:41,key:'jgreen'}],
   ['run',{steer:[1,0]},'halo'],['run',{steer:[-1,0]},'switch'],['single',{key:'jgreen',steer:[-1,0]},'behind']
 ]){
   const {a,b,tag}=pair(family,0,opts);
   assert.equal(a.seen,old,tag);assert.deepEqual(a.held,b.held,tag+' old route');
 }
 const clutch=pair('run',0,{clutch:true}).a;
 assert(clutch.seen && !clutch.a.finishMove && clutch.a.clutchT!=null);
 for(const timing of [-.12,.12])assert(pair('run',0,{timing}).a.shot.prob<1);
 const miss=pair('single',0,{key:'jgreen',seed:9}).a;
 assert(miss.seen && !miss.shot.made && !miss.a.hang && !miss.follow);
 const key='y2009HOU_mutombo';
 assert(gm.ARCH[key].lay<.5 && gm.ARCH[key].dunk<.5);
 for(const family of groups.slice(0,4))for(let i=0;i<5;i++){
   const {a}=pair(family,i,{key,side:-1});
   assert.equal(a.seen,gm.personalFinishes(key).filter(m=>m.family===family)[i].id);
 }
 console.log('PASS old controls, clutch, early/late, missed dunk, 20 low-rated historical finishes');
}
module.exports={loadVersion,scene,measure};
if(require.main===module)main();
