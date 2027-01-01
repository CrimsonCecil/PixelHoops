// node qa/brain-drive-steering.cjs [--profile C1.json]
// 原局 3f6761e 盲测 #176、#187。复用第 658、9727 帧六人坐标、速度和朝向，重置时钟、体力及持球历史。
'use strict';
const assert=require('node:assert/strict');
// 战术选择已在上层完成。只固定第一拍的原运球目标，通过真实大脑执行层、脚步和碰撞重算。
// 接下来每一帧由正常经理人决策，未替换站位、物理、输入或判罚。
const Module=require('node:module'),fs=require('node:fs');
const load=Module._extensions['.js'];
Module._extensions['.js']=(m,file)=>{
 if(!file.endsWith('/brain3.js'))return load(m,file);
 const src=fs.readFileSync(file,'utf8');
 const pivot='if (drive) win=driveChoice(view,mem,options,win,drive);';
 assert(src.includes(pivot));
 m._compile(src.replace(pivot,pivot+`
   if(own && p.id===0 && global.firstMove) {
     win=global.firstMove;
     global.firstMove=null;
   }`),file);
};
const {begin}=require('./brain-handles.cjs');
Module._extensions['.js']=load;
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const spots=[
  {seed:1324660709,keys:['jordanmiller', 'hdandrbo01', 'mara', 'hthompda01', 'hjohnsma01', 'pjhall'],pos:[
    [-4.087717, 12.83991, 7.203481, -0.731165, -0.031437],
    [4.827687, 7.258754, 3.982663, 3.079869, 6.942925],
    [-1.946341, 11.113488, 0, 0, 1.071188],
    [-4.685749, 11.933444, 4.451478, -0.101171, -12.589094],
    [3.162057, 7.058533, 1.116181, 1.697683, 2.62246],
    [-1.266001, 11.880924, -0.012381, 3.607429, 7.71164]
  ]},
  {seed:136018546,keys:['ajjohnson', 'isaiahevans', 'sengun', 'hwilkele01', 'coward', 'duncan'],pos:[
    [2.832487, 11.955449, -3.506126, 3.071426, 2.221817],
    [-5.487565, 7.844797, 0, 0, 5.503905],
    [-0.580308, 10.76103, -1.532439, 4.673984, 1.999761],
    [1.014295, 11.791757, -1.985762, 3.947998, 2.501043],
    [-4.114085, 9.700923, -1.211653, -4.822778, -1.816938],
    [1.811484, 11.036328, -1.9153, 4.799647, 1.148321]
  ]},
];
function run(site,side,mode='',actor=site.keys[0]){
 const keys=[actor,...site.keys.slice(1)];
 begin(keys,site.seed,'auto');A.checkStep(2);
 Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[0],d=P[5],marks=new Map();
 P.forEach((p,i)=>{
   const [x,y,vx,vy,face]=site.pos[i],opp=P[(i+3)%6];
   Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,
      post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
   if(i>=3)marks.set(p,opp);
 });
 if(mode==='drop')Object.assign(d,{x:(site.pos[0][0]<0?3.8:-3.8)*side,y:10.55,vx:0,vy:0,speed:0});
 if(mode==='turn') d.face+=Math.PI;
 const shift=mode==='room' ? 2:0;
 if(shift) for(const a of P) a.y-=shift;
 Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
 Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});

 const [route,x,y]=site===spots[0] ? ['clear',-2.157634,12.644003]:['angle',1.255298,10.757253];
 global.firstMove={kind:'move',route,target:{x:x*side,y:y-shift},sprint:true,value:1,why:'回放原运球目标'};
 let firstVia;
 let first,action,at,step,advance,slip=0,near=10,stun=0,frames=0;
 for(let f=0;f<50 && G.phase==='live' && h.hasBall;f++){
   T3.tick(1/60,{});
   const c=T.brain.last?.[0];
   if(f===0){
     firstVia=!!c?.via;first=c?.route || c?.kind;
     advance=Math.hypot(h.x-site.pos[0][0]*side,h.y-site.pos[0][1]+shift);
   }
   if(c?.via) slip++;
   frames++;
   near=Math.min(near,Math.hypot(d.x-h.x,d.y-h.y));
   if(f<30) stun=Math.max(stun,h.stun);
   if(!action && (h.action || T.pass?.from===h)){
     action=h.action?.type || 'pass';step=h.action?.v;at=f;
   }
 }
 return {actor,side,mode,first,firstVia,action,at,step,advance,slip,frames,near,stun,charge:!!G.foulStop?.charge};
}
for(const site of spots) for(const side of [1,-1]){
 for(const actor of [site.keys[0],'giannis']){
   const rows=['','turn','drop','room'].map(mode=>run(site,side,mode,actor));
   console.table(rows);
   const [risk,back,drop,room]=rows;
   assert(rows.every(a=>a.first===(site===spots[0]?'clear':'angle') && a.advance>.05),'沿用原先战术，每拍有位移');
   assert(risk.firstVia && risk.near>.8 && !risk.charge && !risk.stun,'第一拍错肩，前半秒无撞停，保持运球空间');
   assert(risk.slip<risk.frames && risk.action && risk.at<50,'不锁定退运，能继续传、投或运招');
   assert([back,drop,room].every(a=>!a.firstVia),'守将转身、撤走或底线仍有空间均不过度改向');
   if(actor===site.keys[0])assert(drop.action==='layup' && drop.at<13,'无人挡路时仍能迅速反篮');
 }
}
