// node qa/brain-screen-height.cjs [--profile file]
// 经理人真实运球、站定、撞挡、过肩与顺下。左右镜像，只换掩护人或领防站位。
'use strict';
const assert = require('node:assert/strict');
const {stage,complete} = require('./brain-teamwork.cjs');
const {T3,game} = PH, {G} = game;

function probe(side, big, y, x, guard) {
  const keys=['harden','mccollum',big,'scoot','avdija','clingan'];
  const at=[[0,y],[-6.8,9],[x,9],[0,guard],[-6.1,10.9],[x-.7,10.9]];
  const tick=T3.tick, trace={side,big,y,x,guard,step:0};
  T3.tick=function(...args) {
    const before=T3.T.brain.last, result=tick.apply(this,args);
    const [h,,s]=G.players, choices=T3.T.brain.last, pick=T3.T.pick;
    if (choices===before || !h.hasBall || !choices?.[0]) return result;
    const link=choices[0].link;
    if (link?.mate===2 && !link.exchange && trace.start==null) {
      trace.start=game.distHoop(h);
      trace.high=link.high;
    }
    if (trace.start!=null && trace.set==null) {
      trace.step=Math.max(trace.step,side*h.x);
      if (pick?.h===h && pick.s===s && !pick.handoff && !pick.offball) {
        trace.set=game.distHoop(s);
        trace.owner=game.distHoop(h);
      }
    }
    return result;
  };
  try {
    const play=stage({side,keys,at,attack:'pick'});
    const hit=play.hits.find(e=>e.h===0 && e.s===2 && !e.off && !e.exchange);
    return {...trace, hit:hit&&game.distHoop(hit.spot), top:hit&&Math.abs(hit.spot.x)<3.5, complete:!!hit&&complete(hit)};
  } finally { T3.tick=tick; }
}

for (const side of [-1,1]) {
  const primary='hbeatyze01';
  const near=probe(side,primary,5.8,6.8,7.25), drop=probe(side,primary,5.8,6.8,7.6);
  const wing=probe(side,primary,4.65,5.5,6.5), other=probe(side,'robwilliams',4.65,5.5,6.5);
  const inside=probe(side,primary,4.65,4,6.5);
  console.log(JSON.stringify({near,drop,wing,other,inside}));
  for (const r of [near,drop,wing,other]) {
    assert(r.high && r.owner>6.75 && r.step>1, '踩线附近呼叫，持球人应运到线外并主动靠向掩护人');
    assert(r.set>6.75 && r.top && r.hit>6.75, '应在线外站定并在弧顶真实挡住领防人');
    assert(r.complete, '接触后持球人应过肩推进，掩护人应真实顺下');
  }
  assert(!inside.high && inside.hit<6.75 && inside.complete, '内线已经落位仍能就近借肩、顺下');
}
