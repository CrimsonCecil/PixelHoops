// node qa/show-lane.cjs --profile /path/to/C1.json
// 复用 show-read 的 3V3 固定站位。攻筐者和护筐者都由 CPU 操作，接应人按相同脚本顺下。
'use strict';
const assert=require('node:assert/strict');
assert(process.argv.includes('--profile'),'本组对照使用经理人 C1 参数，请传 --profile C1.json');
const {trial}=require('./show-read.cjs');
const {T3,render:{HOOP}}=PH;
const site={cpu:true,atk:'harden',def:'jokic',x:-1.1,y:-4,dx:-.35,dy:-1.2,seed0:141,n:120};
function compare(changes={}) {
  const opts={...site,...changes};
  const real=trial(opts);
  // 只使这次亮球不能再触发 readOffer。球仍亮出，头部、协防、持球人决策、碰撞和跳封照常运行。
  const tick=T3.tick;
  let control;
  try {
    T3.tick=(...args)=>{
      const cue=T3.T.brain?.offer;
      if (cue?.owner.id===0) cue.read=true;
      return tick(...args);
    };
    control=trial(opts);
  } finally { T3.tick=tick; }
  const t=real.read;
  assert(real.pose>=0 && t>real.pose && real.weight>=.65,'看见持球人的动作后才可能抢线');
  assert.equal(control.read,-1);
  assert.deepEqual(real.rows.slice(0,t),control.rows.slice(0,t),'读到之前攻守双方逐帧一致');
  assert.equal(real.rows[t].h,'layup');
  assert(real.shot>t && real.pass<0 && real.rows[real.shot].h==='layup','必须是本人上篮实际离手');
  const origin=real.rows[t-1],x=origin.hx,y=origin.hy-HOOP.y;
  const gap=r=>Math.hypot(r.hx-r.dx,r.hy-r.dy);
  const width=r=>Math.abs(r.dx*y-(r.dy-HOOP.y)*x)/Math.hypot(x,y);
  const rows=real.rows.slice(t,Math.min(t+18,real.shot)).map(r=>{
    const ref=control.rows[r.f];
    return {frame:r.f,extra:gap(r)-gap(ref),clear:width(r)-width(ref),step:r.dx-origin.dx};
  });
  assert(rows.some(r=>r.step>.20 && r.clear>.20),'实际向接应侧迈出，且比不读亮球多离开突破线至少 20 cm');
  return {side:opts.side||1,atk:opts.atk,def:opts.def,read:t,jump:real.jump,shot:real.shot,
    dx29:real.rows[29].dx, maxGap:Math.max(...rows.map(r=>r.extra)),maxClear:Math.max(...rows.map(r=>r.clear)),points:real.pts};
}
const normal=compare(),mirror=compare({side:-1}),different=compare({def:'klay'});
for(const measured of [normal,mirror,different]) {
  assert(measured.maxGap>.15,'向接应侧移出通道后，必须真的比对照拉开至少 15 cm 的攻守间距');
}
assert.equal(mirror.shot,normal.shot);
// 同样按时跳封也可能已经偏出不同距离。再换一名身高和移动能力不同的护筐人核对补防时机。
assert(Math.abs(different.dx29-normal.dx29)>.1,'相同跳封帧也不能掩盖护筐人实际落点的差异');
const tall=compare({def:'wemby'});
// 文班亚马虽偏离突破线，却来得及补到身前。这次不计作拉开攻守间距。
assert(tall.maxGap<.1,'展开脚步不一定给攻筐人带来空间');
assert(tall.jump>normal.jump && tall.jump<tall.shot,'同站位下三名守将的回防时机不能完全一致');
const pass=trial({...site,atk:'kyrie'});
assert(pass.pose>=0 && pass.pass>pass.pose && pass.shot<0,'相同站位仍可选择改传');
for(const change of [{manual:true},{blind:true}]){
  const r=trial({...site,...change});
  assert(r.pose>=0 && r.read<0,'有亮球也不能替手动或未看清的守将抢线');
}
console.table([normal,mirror,different,tall]);
