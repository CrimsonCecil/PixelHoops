// node qa/brain-layup-crossing.cjs [--profile C1.json]
// 经理人自然局 eb19382 的三组收球前站位。用同一位置、速度、朝向重开并镜像。
// 体力、时钟、动作历史与随机序列重置。此处只看进入的真实动作和碰撞，不复写原局判罚。
'use strict';
const assert=require('node:assert/strict');
// 单独在子进程屏蔽 #692 新增的扣篮压迫估价，保留原有脚步时限和所有物理、裁判规则。
// 主进程不改代码，复测完整的强弱护筐人与原有站位。两种运行有一项失败即退出。
const isolated=process.argv.includes('--isolate-dunk-pressure');
if(isolated){
 const fs=require('node:fs'),Module=require('node:module'),target=require.resolve('../js/brain3.js');
 const load=Module._extensions['.js'];
 Module._extensions['.js']=(m,f)=>{
   if(f!==target)return load(m,f);
   const src=fs.readFileSync(f,'utf8'),gate='return dunkPressure(view,defs,pick);';
   assert.equal(src.split(gate).length,2,'须仅隔离一个扣篮压迫估价入口');
   Module._extensions['.js']=load;
   m._compile(src.replace(gate,'return 0;'),f);
 };
 console.log('隔离扣篮压迫估价，核验原始收球与第一步');
}else{
 require('node:child_process').execFileSync(process.execPath,[...process.argv.slice(1),'--isolate-dunk-pressure'],{stdio:'inherit'});
 console.log('全量实机规则，核验守筐、侧移与实际起扣');
}
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const spots=[
  // #165 第 355 帧
  {seed:6248,keys:['harden', 'curry', 'giannis', 'kyrie', 'kawhi', 'jokic'],pos:[
    [2.95106, 8.77539, -4.12156, 5.09719, 2.24218],
    [3.05243, 6.59514, 4.20903, 5.73363, -5.45211],
    [-4.35605, 9.33919, -0.69626, -0.01257, 9.96107],
    [-1.31889, 11.22033, 5.28271, 0.02848, 0.08711],
    [1.60535, 7.02334, -4.24953, 2.49433, 2.61081],
    [1.29508, 6.28546, -0.56697, 0.7274, 7.12799]
  ]},
  // #81 第 18238 帧
  {seed:9820,keys:['jalensmith', 'giddey', 'cwilson', 'robwilliams', 'harper', 'holiday'],pos:[
    [3.18978, 12.33053, -3.67893, 1.71487, 8.7635],
    [-5.36556, 7.61561, 0, 0, -11.51593],
    [0.4825, 9.14343, 0, 0, 1.80911],
    [2.15219, 11.56715, -5.72682, 4.09758, 15.08691],
    [-3.49158, 7.25255, -4.15479, 2.7887, -16.2991],
    [3.2117, 9.08397, -6.51922, 1.97845, 9.13013]
  ]},
  // #174 第 9812 帧
  {seed:6671,keys:['luka', 'lebron', 'shaq', 'gobert', 'lillard', 'kawhi'],pos:[
    [-3.55107, 8.82197, 5.30762, 5.38527, -5.52856],
    [6.01776, 9.37583, -2.36028, -6.80042, -1.90465],
    [-3.54312, 11.68212, -3.14967, 0.05405, 9.51831],
    [-1.28234, 11.67985, 1.91847, -0.93766, -2.24535],
    [-4.83118, 8.81568, 0.37088, 0.71391, 4.98558],
    [5.4391, 10.59442, -1.70342, -4.6237, -1.92378]
  ]},
];
function run(site,side,mode='',actor=site.keys[0],full=false){
 const keys=[actor,...site.keys.slice(1)];
 begin(keys,site.seed,'auto');A.checkStep(2);
 Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[0],d=P[3],marks=new Map();
 P.forEach((p,i)=>{
   const [x,y,vx,vy,face]=site.pos[i],opp=P[(i+3)%6];
   Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,
      post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
   if(i>=3)marks.set(p,opp);
 });
 if(mode==='still')Object.assign(d,{vx:0,vy:0,speed:0});
 if(mode==='drop')Object.assign(d,{x:(site.pos[0][0]<0?3.8:-3.8)*side,y:10.55,vx:0,vy:0,speed:0});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
 Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});

 let first,action,at,step,advance,reset=false,waited=false,travel=0,maxCost=0,startCost,nearest=Infinity,release;
 for(let f=0;f<(full?115:42) && G.phase==='live' && h.hasBall;f++){
   const {x,y}=h;
   T3.tick(1/60,{});
   const c=T.brain.last?.[0];
   if(full && !action){
     const cost=c?.options?.find(a=>a.kind==='finish')?.pressureCost ?? 0;
     maxCost=Math.max(maxCost,cost);
     if(h.action)startCost=cost;
     travel+=Math.hypot(h.x-x,h.y-y);
     if(c?.route==='reset')reset=true;
     if(c?.kind==='wait')waited=true;
     nearest=Math.min(nearest,Math.hypot(h.x-d.x,h.y-d.y));
   }
   if(h.action?.released)release=f;
   if(f===0){
     first=c?.route || c?.kind;
     advance=Math.hypot(h.x-site.pos[0][0]*side,h.y-site.pos[0][1]);
   }
   if(!action && (h.action || T.pass?.from===h)){
     action=h.action?.type || 'pass';step=h.action?.v;at=f;
   }
 }
 return {actor,side,mode,first,action,at,step,advance,...(full?{reset,waited,travel,maxCost,startCost,nearest,release}:{}),charge:!!G.foulStop?.charge};
}
for(const side of [1,-1]){
 const [straight,base,soft]=spots;
 const closed=run(base,side),open=run(base,side,'drop');
 console.table([closed,open]);
 assert(closed.first==='angle' && closed.advance>.02 && !closed.charge,'底线有人横切，先从侧面推进，不能停球硬撞');
 assert(open.first==='clear' && open.action==='dunk' && open.at<12 && !open.charge,'守将已经离开，保留直攻与反扣');
 if(isolated){
   assert(closed.action==='dunk' && closed.at>open.at && closed.at<32,'错开封堵后仍须及时起扣');
 }else{
   // 同一轨迹开局，只交换同队两名防守人的位置和对位。
   const swap={...base,keys:[...base.keys]};
   [swap.keys[3],swap.keys[5]]=[swap.keys[5],swap.keys[3]];
   const wall=run(base,side,'',base.keys[0],true),guard=run(swap,side,'',base.keys[0],true);
   console.table([wall,guard]);
   for(const x of [wall,guard]){
     assert(x.first==='angle' && x.advance>.02 && !x.waited && x.travel>1,
       '保持运球移动，不能原地等防守走开');
     assert(!x.charge && x.nearest>=game.K.bdR-.001,'持球切入时不得穿过守将或撞人');
   }
   assert(guard.action==='dunk' && guard.at>open.at && guard.at<32 && guard.startCost===0,
     '后卫来不及回到起扣点，错开后应及时起扣');
   assert(wall.reset && wall.maxCost>guard.maxCost && wall.at>guard.at && wall.travel>guard.travel,
     '罗威能回到篮下，须保留运球、主动换角度');
   if(!process.argv.includes('--profile') && side===-1){
     assert(wall.action==='pass','默认镜像局罗威仍然卡在篮下，运开后实际传出');
   }else{
     assert(wall.action==='dunk' && wall.startCost===0 && wall.release>wall.at,
       '守筐威胁解除后实际起扣并完成出手');
   }
 }

 if(!process.argv.includes('--profile'))continue;
 const hard=run(straight,side), free=run(straight,side,'drop');
 const wall=run(soft,side), still=run(soft,side,'still');
 const creator=run(base,side,'','kyrie');
 // 同为转身路线，防守人高速横移会在第二步中途交叉。停在原地时仍能转身通过。
 const crossing=run(base,side,'','giannis'), set=run(base,side,'still','giannis');
 console.table([hard,free,wall,still,creator,crossing,set]);
 assert(crossing.at===0 && crossing.action==='layup' && crossing.step==='euro' && !crossing.charge,
   '转身中途会撞上横移的守将，首拍即可用欧洲步换肩');
 assert(set.at===0 && set.action==='layup' && set.step==='spin' && !set.charge,
   '只改变领防速度，同一位置的转身上篮应当保留');
 assert(hard.first==='clear' && hard.advance>.05 && hard.action==='layup' && hard.at>0 && hard.at<6 && !hard.charge,
   '横切到第二步时先继续运进，留出转换脚步空间');
 assert(free.action==='layup' && free.at===0 && !free.charge,'没有补位，立即收步');
 assert(wall.first==='pass' && wall.action==='pass' && !wall.charge,'迎面横移时传给现有要位点');
 assert(still.at===0 && still.step==='floater' && !still.charge,'同一位置不横移，仍有抛投路线');
 assert(creator.action==='layup' && creator.step==='floater' && !creator.charge,'换持球人后保留抛投');
}
