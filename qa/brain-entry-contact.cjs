// node qa/brain-entry-contact.cjs --profile C1.json
// 5b48c0e，经理人自然局 171 的 7132 帧和 3 的 535 帧，取当时的六人位置、朝向及速度。
// 从站位重开，体力、动作、上一次触球和随机数重置。真实碰撞和判罚在 T3.tick 中结算。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const post={keys:["giannis", "harden", "klay", "draymond", "nash", "lebron"],pos:[
  [-1.008, 6.857, 0.829, 4.579, 1.494],
  [-4.132, 9.913, 6.619, 1.702, 0.253],
  [5.164, 7.547, -5.315, -4.158, 3.819],
  [-0.71, 8.192, -0.251, 3.19, -1.788],
  [-3.955, 10.896, 6.848, 1.667, 0.239],
  [5.471, 8.919, -3.017, -4.163, -2.198]
]}, wing={keys:["holiday", "strus", "robwilliams", "lebron", "curry", "jokic"],pos:[
  [6.347, 9.023, 0.157, 1.341, 7.475],
  [3.375, 6.518, -4.204, -3.649, -2.385],
  [-2.429, 11.589, 0, 0, 0.054],
  [5.149, 9.343, 4.081, 2.117, 6.762],
  [3.831, 7.986, 1.738, 1.29, -5.892],
  [-2.04, 12.288, -0.253, 0.052, 9.096]
]};
function run(site,seed,actor=site.keys[0],drop=false,side=1,depth=13){
 const keys=[actor,...site.keys.slice(1)];
 begin(keys,seed,'auto');A.checkStep(2);
 Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[0],d=P[3],marks=new Map();
 P.forEach((p,i)=>{
   const [x,y,vx,vy,face]=site.pos[i],opp=P[(i+3)%6];
   Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,
      post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
   if(i>=3)marks.set(p,opp);
 });
 if(drop)Object.assign(d,{x:0,y:depth,vx:0,vy:0,speed:0});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
 Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});
 const log=[];let firstPost,handle,advance;
 for(let f=0;f<30&&G.phase==='live'&&h.hasBall;f++){
   T3.tick(1/60,{});
   const c=T.brain.last[0],name=c.route||c.kind;
   if(name!==log.at(-1)?.[1])log.push([f,name,c.why]);
   if (h.post) firstPost ??= f;
   if (h.action?.type==='move') handle ??= h.action.kind;
   if (f===8) advance=h.y-site.pos[0][1];
 }
 return {actor,drop,side,seed,charge:!!G.foulStop?.charge,log,firstPost,handle,advance};
}

for(const side of [-1,1]){
 const crowded=run(post,171,'giannis',false,side);
 const free=run(post,171,'giannis',true,side);
 // 正式 C1 的移动速度下，守将停在 12.2 米仍有足够距离。默认配置会在第 23 帧迎上来。
 if (process.argv.includes('--profile')) {
   const nearer=run(post,171,'giannis',true,side,12.2);
   assert(nearer.firstPost===undefined && nearer.advance>.55,'正式配置下小幅退防也不能误判为贴身');
 }
 const guard=run(post,171,'kyrie',false,side);
 const counter=run(wing,171,'holiday',false,side);
 assert(crowded.log[0][1]==='postEntry' && crowded.firstPost<8 && !crowded.charge,
   '要位遇到身前停步，必须在实际撞人前转入背身');
 assert(free.firstPost===undefined && free.advance>.55,'守将退走时不可无故收脚');
 assert(guard.handle && !guard.charge && guard.firstPost===undefined,'相同站位换成控卫，仍能向外肩运招');
 assert(!counter.charge && !counter.handle && counter.log[0][1]==='angle','启动前先绕开来人，不能用落点空掩盖第一步穿胸');
 console.table([crowded,free,guard,counter].map(({log,...r})=>({...r,first:log[0][1]})));
}
