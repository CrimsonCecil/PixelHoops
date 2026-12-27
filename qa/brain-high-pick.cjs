// node qa/brain-high-pick.cjs [--profile file]
// 使用经理人真实输入、站定和碰撞。录像只给初始站位，显式点名挡拆以隔离持球人的单打选择。
'use strict';
const assert = require('node:assert/strict');
const {stage,complete} = require('./brain-teamwork.cjs');
const {T3,game} = PH, {G} = game;
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
function probe(side,wing,mark,shooter='mccollum') {
  const keys=['harden',shooter,'hbeatyze01','scoot','avdija','clingan'];
  const at=[[0,4.65],wing,[6.8,9],[0,7],mark,[6.1,10.9]];
  const tick=T3.tick, trace={side,wing,mark,shooter,step:0,still:0};
  let frame=0,run=0;
  T3.tick=function(...args) {
    const before=T3.T.brain.last, result=tick.apply(this,args);
    const [h,w,s,...defs]=G.players, choices=T3.T.brain.last, P=T3.T.pick;
    if(choices===before||!h.hasBall||!choices?.[1]) return result;
    const call=choices[0]?.link;
    if(call?.mate===2&&!call.exchange&&trace.start==null) trace.start=game.distHoop(h);
    if(frame++<45&&trace.start!=null) trace.step=Math.max(trace.step,side*h.x);
    if(P?.h===h&&P.s===s&&!P.handoff&&!P.offball&&trace.set==null) trace.set=game.distHoop(s);
    const open=defs.every(d=>dist(w,d)>1.06);
    const ready=choices[1].kind==='wait'&&!w.action&&!w.stun&&w.z<.1&&Math.hypot(w.vx,w.vy)<.55;
    const far=w.x*side<0&&w.y>10.95&&game.isThree(w.x,w.y);
    run=far&&ready&&open?run+1:0;
    trace.still=Math.max(trace.still,run);
    return result;
  };
  try {
    const a=stage({side,keys,at,attack:'pick'});
    const hit=a.hits.find(e=>e.h===0&&e.s===2&&!e.off&&!e.exchange);
    return {...trace,hit:hit&&game.distHoop(hit.spot),complete:!!hit&&complete(hit),first:a.passes[0],action:a.actions[0]};
  } finally { T3.tick=tick; }
}
for(const side of [-1,1]) {
  const wing=[-6.8,9],corner=[-6.5,11.6],help=[1.5,11.3],deny=[-6.1,10.9];
  const normal=probe(side,wing,deny);
  const space=probe(side,corner,[-4.5,8.8]),tight=probe(side,corner,deny);
  const open=probe(side,wing,help),big=probe(side,wing,help,'robwilliams');
  console.log(JSON.stringify({normal,space,tight,open,big}));
  assert(normal.start>6.75&&normal.step>1.5,'弧顶线外发起后，持球人须主动朝掩护人移动');
  assert(normal.set>6.75&&normal.hit>6.75&&normal.complete,'实际挡在线外，持球人过肩且掩护人顺下');
  assert(space.still>=15&&space.still>tight.still,'弱侧射手能退出底角三分线站稳，贴防时重新读防守');
  assert(open.first?.to===1&&open.first.f<10&&open.first.catch>open.first.f&&open.action?.[1]===1,
    '射手已空位时应直接传到并由他终结');
  assert(big.start&&(!big.first||big.first.f>=10),'同一空位换成非射手，保留原挡拆选项');
}
