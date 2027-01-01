// 81 号比赛的快切。只摆起手站位，读人、输入、传球、起跳与触球都走实际比赛。
(function(root){
'use strict';
function trial(PH,key='giddey',def='open',side=1,draw){
 const {game,T3,manager:m}=PH,{G,t5:A}=game,{T}=T3,seed=9820;
 const keys=['harper','holiday','robwilliams',key,'cwilson','jalensmith'];
 T3.stop();m.cancel();game.seed(seed);m.plan({core:-1,attack:'pick',defense:'auto'});
 const {config,bench}=m.begin();
 T3.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
 A.checkStep(2);
 const P=G.players,from=P[3],to=P[4],marks=new Map();
 Object.assign(G,{phase:'live',time:4.533,off:1,score:[0,0],shotClock:23.8,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const rows=[[-1.937,5.1594,3.394,4.9112],[2.6218,5.6027,.0129,-.0949],[-.2758,6.5572,.4913,1.7499],[-2.0466,6.2111,2.0319,6.1693],[.6229,7.0668,1.4085,6.6374],[3.2449,4.1855,3.3851,5.4566]];
 // 保留原切入速度，只把朝向设为偏离攻筐轴 22 度。击地送球和空接不能共用角度上限。
 if(def==='diagonal'){
  const [x,y,vx,vy]=rows[4], H=game.t5.HOOP, speed=Math.hypot(vx,vy);
  const a=Math.atan2(H.y-y,H.x-x)-22*Math.PI/180;
  rows[4]=[x,y,speed*Math.cos(a),speed*Math.sin(a)];
 }
 if(def==='rim')rows[2]=[0,11.7,0,0];
 if(def==='deny')rows[1]=[.5,9.3,0,-.5];
 if(def==='side')rows[4]=[.62,7.06,5.9,1.25];
 // 同一内切，防守人站篮下或前移到击地线路。
 if(def==='pocket'||def==='front'){
  rows[4]=[.6229,8.35,-.85,6.6374];rows[2]=[.3,def==='pocket'?11.6:10.2,0,0];
 }
 rows.forEach(([x,y,vx,vy],i)=>{
  const p=P[i],opp=P[(i+3)%6];
  Object.assign(p,{x:side*x,y,vx:side*vx,vy,face:Math.atan2(vy,side*vx),stam:96,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,
    action:null,hasBall:i===3,post:false,prev:A.zeroInp(),dribDead:false,gather:false,off:false});
  Object.assign(p.ai,{hx:opp.x,hy:opp.y});if(i<3)marks.set(p,opp);
 });
 Object.assign(G.ball,A.catchPt(from),{vx:0,vy:0,vz:0,state:'held',holder:3,lastTouch:3,dead:false,wasShot:false});
 Object.assign(T,{jump:null,marks,acquired:G.time-.5,defTeam:0,nextPass:G.time,nextPick:G.time+1,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
 T.brain.reset();game.seed(seed);
 const row={key,def,side,accuracy:from.tendency.accuracy};
 for(let n=0;n<108&&G.phase==='live'&&G.off===1;n++){
  T3.tick(1/60,{});
  const b=T.pass;
  if(b&&!row.kind)Object.assign(row,{n,kind:b.kind,to:b.to.id,d:game.distHoop({x:b.tx,y:b.ty}),duration:b.duration});
  if(to.hasBall && row.caught==null)Object.assign(row,{caught:n,z:to.z,distance:game.distHoop(to),act:to.action?.type,finish:!!to.action?.alley});
  if(draw)draw(G,n,row);
  if(G.lastShot){Object.assign(row,{shot:G.lastShot.name,made:G.lastShot.made,who:G.lastShot.who});break}
 }
 return row;
}
if(typeof module==='undefined'){root.sprintTrial=trial;return}
module.exports=trial;
if(require.main===module){
 require('./brain-teamwork.cjs');
 const assert=require('node:assert/strict'),results=[];
 for(const side of [1,-1]){
  for(const [passer,def] of [['giddey','open'],['giddey','diagonal'],['jokic','open'],['capela','open'],['giddey','rim'],['giddey','pocket'],['giddey','front']]){
   const v=trial(PH,passer,def,side);
   const id=JSON.stringify(v);
   if(def==='pocket')assert(v.n===0&&v.kind==='bounce'&&v.to===4&&v.z===0&&v.distance<2.6,id);
   else if(def==='front')assert(v.n>0&&v.kind==='bounce'&&v.to===4&&v.caught>v.n,id);
   else if(def==='rim')assert(v.kind!=='alley'&&v.who===3,id);
   else if(passer==='capela')assert(v.kind!=='alley'&&v.n>0,id);
   else assert(v.kind==='alley'&&v.to===4&&v.z>.45&&v.distance<1.95&&v.act==='dunk'&&v.finish&&v.shot==='空接',id);
   results.push(v);
  }
 }
 console.log(JSON.stringify(results));
}
})(globalThis);
