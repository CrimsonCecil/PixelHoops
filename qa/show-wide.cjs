// node qa/show-wide.cjs --profile C1.json
// W1 外撤接应。只挪开接应人的初始站位，持球人、补防人由比赛 AI 决策。
'use strict';
const assert=require('node:assert/strict');
assert(process.argv.includes('--profile'),'使用经理人 C1 参数');
const {trial}=require('./show-read.cjs');
const {T3,game:{G},render:{HOOP}}=PH;
function run(side,atk='nash',def='jokic'){
 const tick=T3.tick;
 let f=0,shown=0,release=-1;
 try{
   T3.tick=(...args)=>{
     const [h,w]=G.players,b=G.ball;
     if(!f){
       Object.assign(w,{x:4.3*side,y:HOOP.y-2.5});
       for(const [p,q] of [[w,h],[w.opp,w]])p.face=Math.atan2(q.y-p.y,q.x-p.x);
     }
     tick(...args);
     if(f%2===0 && h.hasBall && h.pose.showBall?.w>=.25){
       const rig=PH.dishRig(h);
       const gap=Math.min(...[rig.handL,rig.handR].map(([x,y,z])=>Math.hypot(b.x-x,b.y-y,b.z-z)));
       const base=PH.dishRig({...h,pose:{...h.pose,showBall:null}});
       const shift=Math.hypot(...rig.ball.map((v,i)=>v-base.ball[i]));
       if(gap<=.28 && shift>=.1)shown++;
     }
     if(release<0 && b.state==='shot' && b.shot?.shooter===h.id && h.action?.type==='layup')release=f;
     f++;
   };
   const {pass,read,jump,weight,sent,caught}=trial({cpu:true,side,atk,def,x:-1.1,y:-4,dx:-.35,dy:-1.2,seed0:141,n:78});
   return {atk,def,side,shown,read,weight,jump,pass,sent,caught,release};
 } finally {T3.tick=tick;}
}
for(const side of [1,-1]){
 const a=run(side),b=run(side,'nash','wemby'),c=run(side,'kyrie');
 console.table([a,b,c]);
 for(const p of [a,b]){
   assert(p.shown>=2 && p.read>=0 && p.weight>=.65,'守将还没扑来时，要先真实亮球并引出抢线');
   assert(p.pass<0 && p.sent<0 && p.release>p.read,'自己上篮离手，不因刚开始高举就提早分球');
 }
 assert(c.jump>0 && c.jump<c.pass && c.pass<c.sent && c.sent<c.caught,
   '同点换持球人，跳封已到时仍可以空中改传并接稳');
}
