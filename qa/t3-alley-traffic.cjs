// 13:27 录像：两个受阻的切入路线，以及第二球错过名义接球点后的一次补接。
const assert = require('node:assert/strict'), fs = require('node:fs');
const PH = require('./replay-record.cjs').load(null, () => 0.42);
if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const { game:gm, T3 }=PH, { G, t5:A }=gm, roster=['trae','reggiemiller','jjj','curry','lebron','shaq'];
const spots=[
  [[1.352,5.953,.014,4.993,1.263],[-6.992,11.874,0,0,1.637],[3.552,8.317,-5.858,2.359,2.874],[-.103,5.808,.878,.918,.082],[-6.138,12.221,-.122,1.835,1.636],[3.774,9.291,-4.714,.728,-2.462]],
  [[-3.537,8.188,6.668,2.412,.347],[-2.377,5.208,-1.039,-.556,3.019],[-.413,8.571,-3.626,5.667,2.147],[-3.923,8.911,4.794,1.683,.331],[-1.859,6.212,-3.178,-.7,-2.14],[.658,8.647,-3.591,2.981,-3.672]],
  [[.514,9.445,5.142,.554,.232],[-4.911,7.694,-3.058,6.303,2.03],[-2.342,10.451,-4.355,.688,2.8],[-2.234,9.254,5.865,2.495,.414],[-3.853,7.83,-2.188,4.653,-4.216],[-1.479,11.013,-4.583,-.883,-3.264]]
];
function stage(look, mirror, manual=false) {
  const from=look===0?0:1;
  T3.stop();gm.seed(41);T3.start({local:2,clock:24,replay:false,slots:roster.map((arch,i)=>({arch,role:i===2||i===from&&manual?'human':'cpu'}))});A.checkStep(2);
  Object.assign(G,{phase:'live',time:20,off:0,intro:null,replay:null,chk:null,needClear:false,shotClock:18});
  for(const [i,p] of G.players.entries()){
    const [x,y,vx,vy,face]=spots[look][i];Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,speed:Math.hypot(vx,vy),face:mirror===1?face:Math.PI-face,
      z:0,vz:0,prev:{},stun:0,action:null,off:false,hasBall:look<2&&i===from,gather:look<2&&i===from,cd:0,cutUntil:0});
  }
  const [x,y,z]=[[1.801,6.497,.456],[-2.985,4.964,.396],[-2.102,11.084,3.024]][look];
  Object.assign(G.ball,{state:look<2?'held':'pass',holder:look<2?from:-1,lastTouch:from,x:mirror*x,y,z,vx:0,vy:0,dead:false,wasShot:false});
  Object.assign(T3.T,{acquired:G.time-.8,nextPass:G.time-.1,nextPick:99});gm.seed(7*7919);
  return G.players[2];
}
function offer(look,mirror,manual,clear) {
  const p=stage(look,mirror,manual), from=look===0?0:1;
  if(clear)for(const q of G.players)if(q!==p&&q.id!==from)Object.assign(q,{x:q.id%2?-6:6,y:2+q.id*.6,vx:0,vy:0,speed:0});
  for(let j=0;j<8;j++){
    T3.tick(1/60,{[from]:{...A.zeroInp(),...(manual&&j===0?{pass:true,passKind:'alley',to:p}:{})},
      2:{...A.zeroInp(),mx:mirror*(look?-.85:-.80),my:look?.5:.6,sprint:true,k3:{}}});
    if(T3.T.pass)return T3.T.pass.kind;
  }
  return null;
}
for(const m of [-1,1]){
  assert.notEqual(offer(0,m,false,false),'alley','奥尼尔正和切入路线相交，不能马上吊');
  assert.notEqual(offer(1,m,false,false),'alley','队友和对手同拍横穿起跳路线');
  assert.equal(offer(0,m,false,true),'alley','清空跑道仍会主动抛');
  assert.equal(offer(1,m,true,false),'alley','真人持球可以自己承担风险');
}
function falling(dt,mode) {
  const p=stage(2,1),b=G.ball;Object.assign(b,{vx:.099,vy:.706,vz:-1.067});
  if(mode==='open'||mode==='buffer')for(const q of G.players)if(q.tm!==p.tm)Object.assign(q,{x:6,y:2+q.id,vx:0,vy:0});
  if(mode==='buffer'){p.stun=.09;p.stunK='off';p.vx=0;p.vy=0;p.x=b.x-.28;p.y=b.y-.25;}
  const P=T3.T.pass={from:G.players[1],to:p,kind:'alley',t:.525,duration:.5,windup:.09,tx:b.x,ty:b.y,error:.12,faced:true,
    oop:{manual:true,drop:true,id:100,lead:.232,width:.1,quality:.9,finish:.84,run:3,pressure:.32,down:false}};
  // 恢复到下落段，只推进真实输入、弹道和碰撞。
  let press=false,jump=false,buffered=false;
  for(let j=0;j*dt<1 && T3.T.pass===P;j++){
    const dx=b.x-p.x,dy=b.y-p.y,d=Math.hypot(dx,dy);
    const x=!press && j*dt>=.055;press ||= x;
    T3.tick(dt,{2:{...A.zeroInp(),mx:mode==='away'?-1:dx/Math.max(.12,d),my:mode==='away'?-1:dy/Math.max(.12,d),sprint:true,k3:{X:x}}});
    jump ||= p.action?.type==='alleyReach';
    if(x && P.oop.used && !P.oop.jumped)buffered=true;
  }
  assert(P.oop.used && !G.stats[2].alleyTimed,'下落时的轻点有响应，不算完美');
  if(mode==='away'){assert(!G.stats[2].alleyCatch,'跑离落点不能吸回来');return;}
  assert(jump && G.stats[2].alleyCatch===1 && p.hasBall,'下落途中真实接稳');
  if(mode==='recover')assert(!p.action?.alley && !G.stats[2].alleyFga,'这个球先落地');
  if(mode==='buffer')assert(buffered,'被撞时记住一次轻点，恢复后才起跳');
  const k=PH.dishRig(p);assert(Math.min(...[k.handL,k.handR].map(h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)))<=PH.render.BALL_R+.002);
}
for(const dt of [1/30,1/60,1/120]){falling(dt,'open');falling(dt,'away');}
falling(1/60,'recover');falling(1/60,'buffer');
console.log('PASS: blocked and open cutter reads, manual lob, falling-ball tap, real palm contact and no distant catch.');
