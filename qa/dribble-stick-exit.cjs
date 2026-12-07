// 面框快拨：从实际输入到收步，量球员脚下的位移，不用动作存下的朝向代替。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load();
const { stage } = require('./spin-footwork.cjs');
if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8')));
const A=PH.game.t5, rad=d=>d*Math.PI/180, dirs=d=>[Math.sin(rad(d)),Math.cos(rad(d))];
let total=0, worst=0;
function scene(k,deg,opt={}) {
  const s=stage(PH,k,{stick:deg,gap:5,angle:72,...opt}),p=s.p;
  if(opt.pos) { const [x,y]=opt.pos; s.d.x+=x-p.x; s.d.y+=y-p.y; p.x=x;p.y=y; s.G.ball.x=x;s.G.ball.y=y; }
  if(opt.v) { [p.vx,p.vy]=opt.v; p.speed=Math.hypot(...opt.v); }
  const start=[p.x,p.y], a=s.start(), path=[[p.x-start[0],p.y-start[1]]], hands=[p.hand];
  for(let i=0;i<240 && p.action===a;i++) { s.tick(false);path.push([p.x-start[0],p.y-start[1]]); if(hands.at(-1)!==p.hand)hands.push(p.hand); }
  assert.notEqual(p.action,a);
  return {s,a,path,hands};
}
function check(k,deg,opt={},want) {
  const {a,path,hands}=scene(k,deg,opt),[x,y]=path.at(-1),[ux,uy]=dirs(deg),along=x*ux+y*uy,across=x*uy-y*ux;
  if(want)assert.equal(a.mv||a.kind,want);
  if(a.mv==='prep'){assert(path.every(([x,y])=>Math.abs(x)<.003 && y<.002 && y>-.17)&&Math.hypot(x,y)<.015,'静态正前只向后脚加载，收稳后没有额外位移');total++;return;}
  assert(along>.07 && Math.abs(across)<.014, JSON.stringify({k,deg,along,across,dt:opt.dt,name:a.name}));
  if(a.mv==='tbb')assert.deepEqual(hands,[opt.hand,-opt.hand,opt.hand],'两拍回原手；不为落点预先倒手');
  total++;worst=Math.max(worst,Math.abs(across));
}
for(const train of [false,true]) for(const dt of [1/30,1/60,1/120]) for(const hand of [-1,1]) {
  const o={train,dt,hand};
  for(const sign of [-1,1]) {
    const same=sign===hand;
    check('curry',sign*90,o,same?'tbb':'legs');check('curry',sign*113,o,same?'stepback':'btbsb');check('kobe',sign*124,o,same?'pullback':'behind');
    check('lebron',sign*58,o,same?'shoulder':'cross');check('kyrie',sign*52,o,same?'inout':'btbx');check('kobe',sign*48,o,same?'inout':'spin');
    check('joe',sign*90,{...o,v:[sign*-2,4]},same?'hang':'cross');check('kyrie',sign*81,{...o,v:[sign*-2,4]},same?'inout':'killer');
    check('luka',sign*54,{...o,angle:sign*75},same?'inout':'cross');
  }
  check('lebron',0,o,'prep');check('luka',0,{...o,angle:hand*72},'prep');check('shaq',180,o,'retreat');
  check('lebron',34,{...o,pos:[-2.9,5.1]});check('curry',-137,{...o,pos:[2.4,7.15],v:[2.2,1.3]});
}
// 撞边线时按整步截短；从同一点往场内反拨仍可正常出招。
for(const s of [-1,1]) {
  const bound=7.5-PH.game.K.mvEdge, pos=[s*(bound-.16),6];
  const hit=scene('curry',s*120,{pos,hand:s}).path.at(-1),open=scene('curry',-s*120,{pos,hand:s}).path.at(-1);
  assert(Math.abs(hit[0]-s*.16)<.012 && Math.abs(hit[0]*dirs(s*120)[1]-hit[1]*dirs(s*120)[0])<.012,'不可沿边线滑到另一个角度：'+hit);
  assert(Math.hypot(...open)>.6 && open[0]*s<-.4);
}
// 向前跑时右拨，最后一帧不能被一直推着的左杆带向前。收招后移动权立即交还。
for (const rs of [false,true]) for (const dt of [1/30,1/120]) {
  const s=stage(PH,'kyrie',{gap:5,dt}),p=s.p,z=A.zeroInp(),y=p.y;
  Object.assign(p,{vx:0,vy:4,speed:4});
  const push={...z,a3:true,...(rs?{rs:true,rsPad:true,dx:1,dy:0,my:1}:{dribble:true,mx:1})};
  const lead=()=>PH.T3.tick(dt,{0:{...z,my:1}});
  PH.T3.tick(dt,{0:push});const a=p.action;assert(a?.type==='move');
  while(p.action===a)lead();
  assert(p.x>.3&&Math.abs(p.y-y)<.01);
  for(let i=0;i<10;i++)lead();assert(p.y>y+.035);
}
// 第一拍后另拨一个新角度，或等招式完成再拨。第二招始终从实际所在位置起算。
for(const t of [.41,1]) for(const hand of [-1,1]) for(const deg of [-121,53]) {
  const s=stage(PH,'curry',{stick:90,gap:5,angle:70,hand}),a=s.start();
  while(s.p.action===a && a.t/a.T<t)s.tick(false);
  const carry=s.p.hand,who=s.p,[ux,uy]=dirs(deg),z=A.zeroInp();let start,next;
  for(let i=0;i<30&&!next;i++) {
    const pos=[who.x,who.y];
    PH.T3.tick(1/120,{0:i<2?{...z,a3:true,rs:true,rsPad:true,dx:ux,dy:uy}:z});
    if(who.action && who.action!==a){start=pos;next=who.action;}
  }
  assert.equal(next?.type,'move');assert.equal(next.h0,carry,'不用之前动作的最终手替换当前回手');
  for(let i=0;i<240&&who.action===next;i++)s.tick(false);assert.notEqual(who.action,next);
  const x=who.x-start[0],y=who.y-start[1];assert(x*ux+y*uy>.3&&Math.abs(x*uy-y*ux)<.014,'新拨杆覆盖旧方向');
}
// 5V5 的手柄先经过比赛镜头映射；换边和转播机位不能再把已映射的向量转一次。
const pad={connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false}))};
const full=require('./replay-record.cjs').load(pad),five=full.T5;
if(process.argv[2])full.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
for (const cam of ['2k','broadcast']) for (const tm of [0,1]) for (const sample of [0,52,-119,'run']) {
  pad.axes.fill(0);five.start({home:'GSW',away:'LAL',human:tm});five.setCam({preset:cam});
  const T=five.T,G=full.game.G,p=T.ctl,dt=1/120;
  Object.assign(T,{phase:'live',off:tm,c2:null});Object.assign(G,{phase:'live',off:tm,intro:null,needClear:false});
  G.players.forEach((q,i)=>Object.assign(q,{x:6,y:3+i*.15,stun:4,hasBall:q===p}));
  Object.assign(p,{x:0,y:6,stun:0,speed:0,vx:0,vy:0,cd:0,action:null,stam:100,gather:false});
  Object.assign(G.ball,{state:'held',holder:p.id,dead:false,lastTouch:p.id});full.input.endTick();
  const sign=T.dir[tm],running=sample==='run',deg=running?(cam==='2k'?0:90*sign):sample;
  if(running)Object.assign(p,{vy:4,speed:4});
  const [sx,sy]=dirs(deg),want=cam==='2k'?[sx,sy]:[-sign*sy,sign*sx];
  pad.axes[2]=sx;pad.axes[3]=-sy;five.tick(dt);if(!p.action){pad.axes.fill(0);five.tick(dt);}
  const a=p.action;assert(a?.type==='move');if(running)assert(a.runSpin);
  pad.axes.fill(0);for(let i=0;i<140&&p.action===a;i++)five.tick(dt);
  assert.notEqual(p.action,a);const x=p.x,y=p.y-6;
  if(!running&&Math.abs(want[0])<1e-5 && want[1]>.99){assert.equal(a.mv,'prep');assert(Math.hypot(x,y)<1e-8);continue;}
  assert(x*want[0]+y*want[1]>.2&&Math.abs(x*want[1]-y*want[0])<.015,JSON.stringify({cam,tm,deg,x,y,want}));
}
console.log('PASS '+total+' full 3V3 / training moves, left/right hands, running, off-center, 30/60/120 Hz; max open-lane lateral error '+worst.toFixed(4)+' m. Boundary, separate sticks, 8 early/late re-inputs and 16 full-court gamepad/camera cases pass.');
