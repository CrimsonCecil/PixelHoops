// 同一手势换球员、持球手、防守距离和持球状态；测人、球与防守，而不只查动作名。
const assert=require('node:assert/strict'), fs=require('node:fs');
const PH=require('./replay-record.cjs').load(), {stage}=require('./spin-footwork.cjs'),gm=PH.game;
if(process.argv[2])PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
function tickN(s,n,on=false,deg=0,extra){for(let i=0;i<n;i++)s.tick(on,deg,extra);}
function flick(s,deg){s.tick(true,deg);s.tick(false);}
function until(s,fn,label=''){for(let i=0;i<160&&!fn();i++)s.tick(false);assert(fn(),label+' did not reach expected state: '+JSON.stringify([s.p.lastMv,s.p.action?.type,s.p.gather,s.G.phase,s.p.hasBall]));}
let setups=0,spins=0;
for(const train of [false,true])for(const k of ['lebron','kyrie','kobe','luka','shaq'])for(const h of [-1,1])for(const gap of [1.12,4.3]){
 const s=stage(PH,k,{train,gap,hand:h,angle:-55}),{p,d,G}=s;d.stun=0;
 if(gap>4){p.x=3;G.ball.x=p.x;d.x+=3;}p.vy=.65;p.vx=.25;p.speed=Math.hypot(p.vx,p.vy);
 const [x,y]=[p.x,p.y],defStun=d.stun,stam=p.stam;
 s.tick(true,0);if(!p.action)s.tick(false);const a=p.action;assert.equal(a?.mv,'prep');
 let high=0,low=3,otherHand=0;
 for(let i=0;i<100&&p.action===a;i++){
   assert(Math.abs(p.x-x)<.002&&p.y<=y+.002&&y-p.y<=.15,'重心只小幅倒向后脚，不能往前挤');
   assert(p.hasBall&&!p.gather&&p.hand===h);assert.equal(d.stun,defStun,'准备本身不晃晕对手');
   high=Math.max(high,G.ball.z);low=Math.min(low,G.ball.z);
   const rig=PH.rig(p),hot=h===1?rig.handR:rig.handL,cold=h===1?rig.handL:rig.handR;
   assert(Math.hypot(hot[0]-G.ball.x,hot[1]-G.ball.y)<.15||a.t<.12);
   otherHand=Math.max(otherHand,Math.hypot(cold[0]-G.ball.x,cold[1]-G.ball.y));
   s.tick(false);
 }
 assert(Number.isFinite(p.stam)&&high-low>.055&&otherHand>.34,'提手假晃保持单手活球：'+JSON.stringify({k,h,train,stam,now:p.stam,high,low,otherHand}));
 assert(Math.hypot(p.x-x,p.y-y)<.001);setups++;
 flick(s,h*45);until(s,()=>p.action?.kind==='spin');
 assert.equal(Math.sign(p.action.dx),h);assert(p.action.dy>.6);spins++;
}
// 贴防、远防、身后、没人、控球/力量不足都不换掉正确输入；模型与位移效率各随本人。
for(const [gap,ang,absent] of [[1.15,0,false],[2.6,0,false],[1.0,165,false],[4,0,true]]){
 const s=stage(PH,'joe',{gap,angle:ang}),p=s.p; s.d.off=absent;
 Object.assign(p.r,{hnd:.32,str:.50}); assert.equal(s.spin(-45).kind,'spin');assert(p.action.dx<0);
}
// 重复前拨、贴边、超时、一直压杆未回中、丢球再接均不能偷出转身或自动推进。
for(const deg of [-22,0,22]){
 const s=stage(PH,'lebron',{gap:5}),p=s.p;p.x=7.02;s.G.ball.x=p.x;const x=p.x,y=p.y;
 for(let i=0;i<4;i++){flick(s,deg);tickN(s,16);assert(p.lastMv==='prep'&&Math.abs(p.x-x)<.001&&p.y<=y+.001&&y-p.y<.15,'连按静态前拨不能一路退运');}
}
for(const type of ['expired','sweep','possession','shot']){
 const s=stage(PH,'kyrie',{gap:5}),p=s.p,b=s.G.ball;s.tick(true,0);assert.equal(p.action?.mv,'prep');
 if(type==='expired'){s.tick(false);until(s,()=>!p.action);tickN(s,Math.ceil((Math.max(gm.K.cbWin,gm.K.cbLate)+.06)*120));}
 if(type==='sweep'){tickN(s,13,true,0);tickN(s,5,true,62);s.tick(false);tickN(s,25);assert.notEqual(p.lastMove,'spin');continue;}
 if(type==='possession'){p.hasBall=false;b.holder=-1;b.state='loose';s.tick(false);p.hasBall=true;b.holder=p.id;b.state='held';p.gather=false;p.action=null;p.cd=0;}
 if(type==='shot'){s.tick(false,0,{a1:true});assert.equal(p.action?.type,'shot');s.tick(false);flick(s,45);tickN(s,45);assert.notEqual(p.lastMove,'spin','收球投篮后不保留试探资格');continue;}
 flick(s,-45);until(s,()=>p.action?.mv==='btbx'||p.lastMv==='btbx',type);
}
// 空场裸斜前各打各的招牌，站位不能改写。
for(const [k,id] of [['kobe','spin'],['curry','btbx'],['lebron','shoulder'],['luka','inout']]){
 const s=stage(PH,k,{gap:3,stick:45,hand:k==='kobe'||k==='curry'?-1:1});const a=s.start();assert.equal(a.mv||a.kind,id);
}
// 篮下处理快拨／长推时，仍看按下那一刻的跑速；快拨跑起来出转身，不误上篮。
for(const pre of [1,4,7])for(const tm of [0,1]){
 const s=stage(PH,'lebron',{train:!!tm,gap:5}),p=s.p;p.x=0;p.y=gm.t5.HOOP.y-2.5;s.G.ball.y=p.y;s.d.off=true;
 Object.assign(p,{vy:4.5,vx:0,speed:4.5});const ls={my:1,sprint:true};
 tickN(s,pre,true,0,ls);s.tick(false,0,ls);const a=p.action;assert.equal(a?.runSpin,true,'跑动正前快拨直接转身');
}
// 同一输入、同一对手、同一种子：防守站在出口时仍起转，但碰撞可以截断脚步。
function lane(blocked){
 const s=stage(PH,'kyrie',{gap:4}),p=s.p,d=s.d,z=gm.t5.zeroInp(),y=p.y;gm.seed(7);
 Object.assign(d,{x:blocked?1:-1.4,y:y+(blocked?.82:3.7),face:blocked?-2.2:-Math.PI/2,stun:0});let spin,ended;
 for(let i=0;i<120;i++){const v=i<2?[0,1]:i===21||i===22?[Math.SQRT1_2,Math.SQRT1_2]:null;
  PH.T3.tick(1/120,{0:v?{...z,rs:true,rsPad:true,a3:true,dx:v[0],dy:v[1]}:z,3:{...z,a3:blocked}});
  if(p.action?.kind==='spin')spin=p.action;
  if(spin&&p.action!==spin){ended=Math.hypot(p.x,p.y-y);break;}
 } assert(spin&&ended!=null);return {distance:ended,full:spin.t>=spin.T};
}
const open=lane(false),blocked=lane(true);assert(open.full&&!blocked.full&&open.distance>blocked.distance+.3,JSON.stringify({open,blocked}));
// 已经合球时遵守三威胁规则，不能凭运球手势重新起球。
const g=stage(PH,'luka',{train:true,gap:4});g.p.gather=true;assert.equal(g.start().kind,'jab');assert.equal(gm.spinCue(g.p),null);
console.log('PASS '+setups+' stationary ball-in-hand setups / '+spins+' explicit spins, both hands, 1V1 training & 3V3; near/far/absent defender, weak ratings, held and expired inputs, possession, shot, neutral and running near-rim flicks.');
