// node qa/brain-link-spots.cjs [--profile file]
// 左右镜像，只换搭档或横移一名领防人。统计站定、真实接触和接稳后的位移。
'use strict';
const assert = require('node:assert/strict');
const {stage,complete} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G} = game, {T} = T3;

function probe(side, exchange, guard, big, shade=0) {
  const keys = exchange ? [big,guard,'klay','clingan','scoot','avdija'] : [guard,'klay',big,'scoot','avdija','clingan'];
  const at = exchange ? [[0,4.65],[-3.6,4.65],[6.8,9],[shade,7],[-3.24,5.75],[6.12,10.5]]
    : [[0,4.65],[-6.8,9],[6.8,9],[shade,7],[-6.1,10.9],[6.1,10.05]];
  const tick=T3.tick, out={side,exchange,guard,big,shade,wait:0,peak:0,reverse:0,gain:0};
  let frame=0, flight, origin, wait=0;
  T3.tick=function(...args) {
    const before=T.pass, time=G.time, result=tick.apply(this,args);
    if (G.time===time) return result;
    const [a,b,c]=G.players, pick=T.pick;
    frame++;
    wait=a.hasBall&&!out.set&&!flight&&Math.hypot(a.vx,a.vy)<.35 ? wait+1 : 0;
    out.wait=Math.max(out.wait,wait);
    if (!exchange && a.hasBall && pick?.h===a && pick.s===c && !pick.handoff && !pick.offball && !out.set) {
      out.set=frame;
      out.screen=game.distHoop(c);
      out.x=side*c.x;
      out.owner=game.distHoop(a);
    }
    if (exchange && !flight && T.pass) {
      flight=T.pass;
      assert(flight.from===a && flight.to===b && flight.route?.exchange, '首传必须是指定双方的递手');
      out.release=frame;
      out.gap=Math.hypot(a.x-b.x,a.y-b.y);
    }
    if (flight && before===flight && T.pass!==flight) {
      assert(T.lastPass?.exchange && T.lastPass.from===a && b.hasBall, '球应在递手后由接应人接稳');
      out.catch=frame;
      out.depth=game.distHoop(b);
      origin=side*b.x;
    }
    if (out.catch && b.hasBall && frame-out.catch<=42) {
      const distance=side*b.x-origin;
      out.peak=Math.max(out.peak,distance);
      out.reverse=Math.max(out.reverse,out.peak-distance);
      out.gain=Math.max(out.gain,out.depth-game.distHoop(b));
    }
    return result;
  };
  try {
    const play=stage({keys,at,side,attack:exchange?'auto':'pick'});
    if (!exchange) {
      const hit=play.hits.find(e=>!e.off&&!e.exchange&&e.h===0&&e.s===2);
      assert(hit && complete(hit), '须真实挡住、过肩推进并顺下');
      out.hit=game.distHoop(hit.spot);
    }
    return out;
  } finally { T3.tick=tick; }
}

for (const side of [-1,1]) {
  const deep=probe(side,false,'curry','draymond'), inside=probe(side,false,'curry','zubac');
  const regular=probe(side,false,'harden','draymond'), shade=probe(side,false,'curry','draymond',.6);
  for (const r of [deep,inside,regular,shade])
    assert(r.screen>6.75 && r.hit>6.75 && r.set<90 && r.wait<45,'换搭档也要在线外及时站定');
  for (const r of [inside,regular])
    assert(deep.owner>r.owner+.45 && deep.screen>r.screen+.15 && deep.hit>r.hit+.15,'双人特点应改变真实运球和接触位置');
  assert(shade.x<deep.x-.1 && shade.screen>deep.screen+.06,'防守偏向来侧时向外提并减少横移');
  // 同一个慢内线和同一名防守人，只换普通射程的持球人，排除只给超远射手换点的做法。
  const burst=probe(side,false,'scoot','clingan'), steady=probe(side,false,'avdija','clingan');
  assert(burst.hit>6.75 && steady.hit>burst.hit+.06 && steady.owner>burst.owner+.07 && burst.x>steady.x,
    '快攻筐的持球人应多横移、少后撤，实际碰撞仍在线外');
  const give=probe(side,true,'curry','draymond'), close=probe(side,true,'harden','draymond');
  const deny=probe(side,true,'curry','draymond',.6);
  for (const r of [give,close,deny]) {
    assert(r.release<45 && r.gap<1.7 && r.catch>r.release && r.wait<20,'就近迎球交接，不应反跑后等球');
    assert(r.peak>1.25 && r.reverse<.6 && r.gain>.85,'递手接稳后沿出口过肩攻筐');
  }
  assert(give.depth>8.5 && give.depth>close.depth+.45 && deny.depth<give.depth-.06,
    '同站位换人或换防守，交接后的实际接球点应不同');
  console.log(JSON.stringify({deep,inside,regular,shade,burst,steady,give,close,deny}));
}
