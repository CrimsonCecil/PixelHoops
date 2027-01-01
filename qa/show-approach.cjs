// node qa/show-approach.cjs --profile C1.json
// 真实 3V3 下坡回合。只给定起始站位，持球人和护筐人全程用比赛 AI。
'use strict';
const assert=require('node:assert/strict');
assert(process.argv.includes('--profile'),'使用经理人 C1 参数，请传 --profile C1.json');
const {trial}=require('./show-read.cjs');
const {T3,game:{G},render:{HOOP}}=PH;
const site={cpu:true,atk:'nash',def:'klay',x:-1.1,y:-4,dx:-.35,dy:-1.2,seed0:141,n:105};
function play(opts={},off=false){
  const tick=T3.tick,frames=[];
  try {
    T3.tick=(...args)=>{
      // 对照只跳过本次亮球的读传线反应，原有盯球、碰撞和跳封分别照常执行。
      const cue=T3.T.brain?.offer;
      if(off && cue?.owner.id===0)cue.read=true;
      tick(...args);
      const [h,,,,d]=G.players,b=G.ball,eye=T3.T.brain.guardEyes?.[d.id],r=eye?.reach;
      const reach=r?.owner===h && r.until>=G.time ? r : null;
      const rig=h.pose.showBall && h.hasBall && PH.dishRig(h);
      const offer=T3.T.brain.offer;
      frames.push({t:G.time,approach:offer?.approach,offer:offer?.startAt,all:G.players.map(p=>[p.x,p.y,p.vx,p.vy]),h:h.action?.type,d:d.action?.type,
        w:h.pose.showBall?.w||0,gap:Math.hypot(h.x-d.x,h.y-d.y),held:h.hasBall,
        live:G.phase==='live',shot:b.state==='shot' && b.shot?.shooter===h.id && h.action?.type==='layup',
        palm:rig && Math.min(...[rig.handL,rig.handR].map(([x,y,z])=>Math.hypot(x-b.x,y-b.y,z-b.z))),
        reach:reach && {x:r.x,y:r.y,weight:r.weight,until:r.until}});
    };
    return {...trial({...site,...opts}),frames};
  } finally {T3.tick=tick;}
}
function compare(side){
  const main=play({side}),control=play({side},true),f=main.frames;
  const t=f.findIndex(x=>x.reach?.weight>=.65),end=f.findIndex(x=>x.shot);
  assert(main.pose>0 && t>main.pose && end>t,'先亮球，守将看见后跨步，持球人亲自上篮离手');
  const before=f.findIndex(x=>x.approach && !x.h && x.held);
  assert(before>=0 && f.findIndex(x=>x.h==='layup')>before,'最后一拍先看接应点，再收球');
  assert(f.slice(before,t+1).every(x=>x.offer===f[before].offer) && !f[t].approach,
    '合球延续同一次亮球，不能重新生成试探');
  assert.equal(control.read,-1);
  assert.deepEqual(f.slice(0,t),control.frames.slice(0,t),'判断以前六个人的位置、速度和球权相同');
  assert(f.filter((u,i)=>i%2===0 && i<end && u.held && u.w>=.34 && Number.isFinite(u.palm) && u.palm<=.28).length>=2,'可见的亮球不能脱离持球手');
  const base=f[t-1],r=f[t].reach;
  const project=(u,k)=>r.x*u.all[4][k]+r.y*u.all[4][k+1];
  const active=f.slice(t,end).filter(u=>u.t<=r.until && u.held);
  const gain=(k)=>Math.max(...active.map(u=>project(u,k)))-project(base,k);
  assert(base.gap<=2.25 && gain(0)>=.18 && gain(2)>=.9,'抢线必须有实际位移和新增速度');
  const [x,y]=base.all[0],u=HOOP.x-x,v=HOOP.y-y;
  const width=a=>Math.abs((a.all[4][0]-x)*v-(a.all[4][1]-y)*u)/Math.hypot(u,v);
  const open=f.map((a,i)=>{
    const b=control.frames[i];
    return i>=t && i<end && i%2===0 && a.t<=r.until+.1 && a.held && b.held && a.live && b.live &&
      width(a)-width(b)>=.18;
  });
  assert(open.some((yes,i)=>yes&&open[i+2]),'连续两幅 30 fps 画面比同站位对照多让出 18 厘米突破通道');
  const jump=main.jump;
  assert(jump>t && jump<end,'横扑后仍能回防起跳');
  const peak=Math.max(...active.map(x=>project(x,2))),pre=project(f[jump-1],2);
  assert(peak>4 && pre<3.5 && peak-pre>1.5,'高速抢向接应侧后要先减速，不能带原来的侧向冲量直接反跳');
  return {side,t,jump,end,peak,pre,pts:main.pts};
}
const a=compare(1),b=compare(-1);
assert.equal(a.end,b.end,'镜像保持终结节奏');
const tall=play({def:'wemby'}),passer=play({atk:'kyrie'}),manual=play({manual:true});
assert(tall.jump>tall.read && tall.jump<tall.shot && tall.jump!==a.jump,'换护筐人后回防时机仍有差别');
assert(passer.jump>0 && passer.jump<passer.pass && passer.caught>passer.sent && passer.sent>passer.pass,'近身还能及时跳封，换持球人能改传顺下并接稳');
assert(manual.pose>0 && manual.read===-1 && manual.jump===-1,'不替手动防守人抢线或跳起');
console.table([a,b]);
console.log('换护筐人跳封',tall.jump,'换持球人改传',passer.pass,'接稳',passer.caught);
