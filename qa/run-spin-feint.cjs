// 真实快拨；阈值采样在手势开始。用鞋的实际骨架落点、对手状态和球权核对动作。
const assert=require('node:assert/strict'),fs=require('node:fs');
const PH=require('./replay-record.cjs').load(),{stage}=require('./spin-footwork.cjs'),gm=PH.game,K=gm.K,z=gm.t5.zeroInp();
if(process.argv[2])PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
let gestures=0,maxSlip=0;
for(const train of [false,true])for(const key of ['kyrie','luka','shaq','joe'])for(const h of [-1,1]){
 for(const [dx,dy,busy] of [[0,0,false],[0,K.spinRunV-.01,false],[0,K.spinRunV,true],[-3.2,0,true],[0,-3.6,true]]){
  const s=stage(PH,key,{train,gap:4,hand:h}),p=s.p,ox=p.x,oy=p.y;
  Object.assign(p,{vx:dx,vy:dy,speed:Math.hypot(dx,dy)});
  const rear=h>0?'R':'L',lead=h>0?'L':'R',planted=PH.footTarget(p,lead),home=PH.footTarget(p,rear);
  const a=s.start();assert.equal(!!a.runSpin,busy);assert.equal(a.kind,busy?'spin':'hesi');
  let retreat=0,shift=0,slip=0,rise=0,frames=0;
  for(;p.action===a&&frames<180;frames++){if(!busy && a.t/a.T<.89){
    const f=PH.footTarget(p,lead),back=PH.footTarget(p,rear);slip=Math.max(slip,Math.hypot(f[0]-planted[0],f[1]-planted[1]));
    retreat=Math.max(retreat,home[1]-back[1]);rise=Math.max(rise,back[2]-home[2]);shift=Math.max(shift,oy-p.y);
    const copy={...p,action:null,pose:{...p.pose}},old=PH.footTarget(copy,lead);
    assert(Math.hypot(...f.map((v,i)=>v-old[i]))<1e-5,'仅有姿势的回放也应踩住前脚');
   }s.tick(false);}
  assert(frames<180&&p.hasBall);if(busy){assert(Math.abs(p.x-ox)<.015&&p.y>oy+.3,'跑转仍沿正前收步');}
  else{assert.equal(a.mv,'prep');assert(retreat>.23&&shift>.055&&shift<retreat*.45&&rise>.04&&slip<.04,JSON.stringify({key,h,retreat,shift,rise,slip}));assert(Math.hypot(p.x-ox,p.y-oy)<.012);assert(!p.pose.laneW);}
  maxSlip=Math.max(maxSlip,slip);gestures++;
 }
}
// 篮下延迟辨别快拨和长推时，按下那一帧才决定静／动。跑着松开左杆减速仍是转身；慢速保持准备。
for(const [speed,run] of [[2.15,false],[2.75,true]])for(const train of [false,true]){
 const s=stage(PH,'lebron',{train,gap:5}),p=s.p,ball=s.G.ball;p.y=gm.t5.HOOP.y-2.6;ball.y=p.y;s.d.off=true;
 Object.assign(p,{vy:speed,vx:0,speed});s.tick(true,0);assert(p.rsGesture.wait&&p.rsGesture.frontRun===run);
 for(let i=0;i<5;i++)s.tick(true,0,run?{}:{my:1,sprint:true});
 assert(p.speed<K.spinRunV,'到松杆时已降到分界线下');s.tick(false);
 assert.equal(!!p.action.runSpin,run);assert.equal(p.action.kind,run?'spin':'hesi');
}
// 真正用左杆从静止跑起来，在不同步相起转；不要把正在摆动的那只脚硬扯到地上。
for(const key of ['kyrie','luka','shaq','joe'])for(const h of [-1,1])for(const ticks of [16,31,48]){
 const s=stage(PH,key,{gap:5,hand:h}),p=s.p;p.y=3.8;s.G.ball.y=p.y;
 for(let i=0;i<ticks;i++)s.tick(false,0,{my:1});
 const rig=PH.dishRig(p);s.tick(true,0,{my:1});if(!p.action)s.tick(false);const a=p.action;assert(a?.runSpin);
 const side=a.pivotSide>0?'R':'L',other=side==='R'?'L':'R';
 assert(rig['foot'+side][2]<=rig['foot'+other][2]+.016,'采用地面承重脚');
 let n=0;for(let i=0;p.action===a&&i<140;i++){if(Math.abs(p.pose.spinW)>.998){const f=PH.footTarget(p,side);assert(Math.hypot(f[0]-a.pivotX,f[1]-a.pivotY)<.04);n++;}s.tick(false);}
 assert(n>0&&!p.pose.spinW,'轴脚被加载并在收招交还：'+JSON.stringify({key,h,ticks,n,plantIn:a.plantIn}));
}
// 正前沿空侧绕，正面堵路仍由实体碰撞决定；左右肩只影响中段，不改出招。
for(const h of [-1,1])for(const side of [-1,1]){
 const s=stage(PH,'kyrie',{gap:1.5,angle:side*19,hand:h}),p=s.p;Object.assign(p,{vy:3.8,speed:3.8});
 const a=s.start();assert(a.runSpin);s.d.off=true;let arc=0;
 for(let i=0;p.action===a&&i<120;i++){arc=Math.max(arc,-side*p.x);s.tick(false);}
 assert(arc>.18&&Math.abs(p.x)<.015,'有遮挡的一侧相反方向绕行');
}
function probe(mode,seed){
 const s=stage(PH,'kyrie',{gap:mode==='far'?4.4:1.65,angle:mode==='behind'?175:-4}),p=s.p,d=s.d;d.stun=0;gm.seed(seed);
 let a,scored=0,was=false,stun=0,tier;
 // 在试探前先启动真实掏球，落脚时断球已经判完，不能抢在抢断判定前打断它。
 if(mode==='miss')for(let i=0;i<6;i++)PH.T3.tick(1/120,{0:z,3:{...z,a2:i===0}});
 for(let i=0;i<85;i++){
  const driving=['rush','far','behind'].includes(mode);
  const input=i<2?{...z,a3:true,rs:true,rsPad:true,dy:1}:z;
  PH.T3.tick(1/120,{0:input,3:driving?{...z,my:mode==='behind'?1:-1,sprint:true}:{...z,a3:true}});
  if(!a)a=p.action;
  if(a?.prep?.planted&&!was){was=true;scored=d.stun>0?1:0;stun=d.stun;tier=d.stunK;}
  if(p.action!==a)break;
 }
 if(!was && mode==='miss' && (!p.hasBall || s.G.ball.state!=='held' || d.action?.poked)){assert.equal(scored,0);return 0;}
 assert(was,JSON.stringify({mode,seed,has:p.hasBall,phase:s.G.phase,k:p.action?.type,stun:p.stun,ball:s.G.ball.state}));if(scored)assert(tier==='off'&&stun<=K.akHesi*gm.CFG.stunMul+.001,'试探最多轻微失重心');
 return scored;
}
const reads={};for(const m of ['stay','rush','far','behind','miss']){let n=0;for(let i=0;i<16;i++)n+=probe(m,193901*i+13);reads[m]=n;}
assert(reads.stay===0 && reads.far===0 && reads.behind===0 && reads.rush>0 && reads.miss>0,JSON.stringify(reads));
// 贴边或调小脚步不可产生先撞墙、回程却多走一步的效果。
for(const train of [false,true]){const s=stage(PH,'curry',{train,gap:4}),p=s.p,edge=Math.max(.01,K.mvEdge);
 p.y=edge+.012;s.G.ball.y=p.y;const y=p.y,a=s.start();let low=y,high=y;
 for(let i=0;p.action===a&&i<100;i++){low=Math.min(low,p.y);high=Math.max(high,p.y);s.tick(false);}
 assert(low>=edge-1e-6&&high<=y+.001&&Math.abs(p.y-y)<.003);
}
// 重复提手也只能落到同一枚脚印，不会靠连点一路退运。
const loop=stage(PH,'lebron',{gap:5}),p=loop.p,y=p.y,startFoot=PH.footTarget(p,'R');let deepest=0,hip=0;
for(let i=0;i<180;i++){loop.tick(i%19<2);deepest=Math.max(deepest,startFoot[1]-PH.footTarget(p,'R')[1]);hip=Math.max(hip,y-p.y);}
for(let i=0;i<100&&p.action;i++)loop.tick(false);
assert(deepest<.39&&hip<.13&&Math.abs(p.y-y)<.01,JSON.stringify({deepest,hip,end:p.y-y}));
const prev=K.spinRunV;PH.TUNE.set('l1_spinRunV',4.2);const tuned=stage(PH,'kyrie',{gap:5});Object.assign(tuned.p,{vy:3.8,speed:3.8});assert.equal(tuned.start().mv,'prep');assert(gm.spinHelp().includes('4.2'));PH.TUNE.set('l1_spinRunV',prev);
console.log('PASS '+gestures+' standing/running gestures and 4 near-rim speed snapshots, mirrored world feet/replay, open shoulder, no repeated drift; max support slip '+maxSlip.toFixed(4)+' m; light reads / 16 '+JSON.stringify(reads));
