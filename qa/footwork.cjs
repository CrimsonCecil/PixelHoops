// node qa/footwork.cjs [--profile C1.json] [--root 旧版目录 --report]
// 在比赛的 60Hz 输入路径上量加速、退步和制动。无碰撞直线用每拍累计位移，避免半场边界。
const assert = require('node:assert/strict');
const {gm,G,A}=require('./t3-paint.cjs'), dt=1/60;
const rd=x=>+x.toFixed(3);
function court(key, ball=false, over={}) {
  gm.seed(123);
  gm.newGame({mode:'2p',arch0:ball?key:'trae',arch1:ball?'shaq':key,diff:1,target:21,clock:24,fouls:false,replay:false});
  gm.introEnd();
  Object.assign(G,{phase:'live',off:0,time:30,shotClock:20,needClear:false,chk:null,freeze:0});
  const [h,d]=G.players,p=ball?h:d;
  for (const q of [h,d]) Object.assign(q,{x:0,y:q===d?9:3,z:0,face:q===d?-Math.PI/2:Math.PI/2,
    vx:0,vy:0,vz:0,speed:0,stam:100,stun:0,action:null,cd:0,hasBall:q===h,gotT:28,gaUsed:true,gather:false});
  Object.assign(G.ball,{state:'held',holder:h.id,x:.1,y:3,z:1,dead:false,noPick:0,wasShot:false,cT:0});
  Object.assign(p.r,over);
  function step(mx,my,a3=false,sprint=true) {
    p.x=0; p.y=ball?3:9;
    if (ball) Object.assign(G.ball,{x:.1,y:3});
    gm.tick(dt,q=>q===p ? {...A.zeroInp(),mx,my,a3,sprint}:A.zeroInp());
    assert(!p.action && G.phase==='live' && h.hasBall);
  }
  return {p,step};
}
function straight(key,mode,over={},tired=false) {
  const {p,step}=court(key,mode==='ball',over);
  if (tired) p.stam=8;
  const side=mode==='slide', back=mode==='retreat'||mode==='turn';
  let x=0,first,launch,ms,turn,split;
  for(let i=1;i<=270;i++){
    step(side?1:0,side?0:back?1:-1,side||mode==='retreat');
    const v=side?p.vx:p.vy*(back?1:-1);
    x+=v*dt;
    if(i===1) launch=v;
    if(i===9) first=x;
    if(i===36) ms=v;
    if(mode==='turn'&&!turn&&Math.sin(p.face)>.95) turn=rd(i*dt);
    if (x>=22.86 && !split) split=rd(i*dt-(x-22.86)/v);
    if(i>=36 && (mode!=='forward'||split)) break;
  }
  return {first:rd(first),launch:rd(launch),ms:rd(ms),turn,split};
}
function brake(key,over={}) {
  const {p,step}=court(key,false,over);
  p.vx=p.speed=3.6;
  let x=0;
  for(let i=1;i<60;i++) {
    step(-1,0,true);
    if(p.vx<=0) return {time:rd(i*dt),slide:rd(x)};
    x+=p.vx*dt;
  }
  throw Error('未能反向');
}
// 模拟预知方向的往返滑步，测试者提前刹车。找第一次够到折返线的输入拍，取计时门两次通过间隔。
// 球员以身体中心为准，论文按脚越线，结果只能用来比量级。
function shuttle(key,line,gate) {
  const trial=n=>{
    let x=0,peak=0,start;
    const {p,step}=court(key);
    for(let i=1;i<300;i++){
      step(i<=n?1:-1,0,true);
      const last=x;
      x+=p.vx*dt; peak=Math.max(peak,x);
      if(x>=gate&&last<gate) start=i*dt-(x-gate)/p.vx;
      if(x<gate&&last>=gate) return {t:rd(i*dt-(x-gate)/p.vx-start),peak};
      if(i>n&&p.vx<0&&!start) return {peak};
    }
    throw Error('未通过计时门');
  };
  let lo=0,hi=140;
  while(hi-lo>1) { const mid=(lo+hi)>>1;if(trial(mid).peak>=line)hi=mid;else lo=mid; }
  return trial(hi).t;
}
const rows={};
for(const key of ['devincarter','clingan','fox','kyrie','caruso','giannis','ad','jokic','shaq','gobert']){
  const f=straight(key,'forward'),s=straight(key,'slide'),b=brake(key);
  rows[key]={sprint:f.ms,t75:f.split,ball:straight(key,'ball').ms,side:s.ms,side15:s.first,
    tired15:straight(key,'slide',{},true).first,back:straight(key,'retreat').ms,
    turn:straight(key,'turn').turn,stop:b.time,drift:b.slide,t22:shuttle(key,2.5,.5),t55:shuttle(key,5.3,.3)};
}
console.table(rows);
if(process.argv.includes('--report'))return;
const {shaq,caruso,giannis}=rows;
assert(shaq.stop>caruso.stop && shaq.drift>caruso.drift && shaq.turn>giannis.turn);
assert(caruso.side15>shaq.side15 && giannis.side>shaq.side && caruso.t22<shaq.t22);
for(const r of Object.values(rows)){
  assert(r.back<r.side && r.side<r.sprint && r.tired15<r.side15 && r.turn>0);
}
const vary=(mode,k,v)=>straight('caruso',mode,{[k]:v});
for(const [mode,attr] of [['forward','spd'],['ball','spdB'],['slide','lat']]) {
  const a=vary(mode,attr,.45),b=vary(mode,attr,.95);
  assert(a.ms<b.ms && a.launch===b.launch,attr+' 单独改变上限');
  const slow=vary(mode,'acc',.45),fast=vary(mode,'acc',.95);
  assert(slow.launch<fast.launch && Math.abs(slow.ms-fast.ms)<.002,mode+' 启动不改上限');
}
assert(brake('caruso',{agi:.45}).time>brake('caruso',{agi:.95}).time);
assert(vary('turn','agi',.45).turn>vary('turn','agi',.95).turn);
assert.equal(vary('slide','agi',.45).ms,vary('slide','agi',.95).ms);
