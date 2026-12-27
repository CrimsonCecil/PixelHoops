// node qa/brain-pop.cjs [--profile file]
// 真实挡拆接触、实际接稳位置和记入统计的三分出手。左右镜像只换防守位置或掩护人。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G} = game;
const d = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
function probe(side, big, defender) {
  const keys=['haliburton','klay',big,'kgeorge','strus','nurkic'];
  const at=[[0,6.1],[-6.8,9],[5.8,9],[0,7.6],[-6.1,10.9],defender];
  const track=[],tick=T3.tick;
  T3.tick=function(...args) {
    const r=tick.apply(this,args), s=G.players[2];
    track.push({x:s.x,y:s.y,held:s.hasBall,arc:game.isThree(s.x,s.y),gap:Math.min(...G.players.slice(3).map(p=>d(s,p)))});
    return r;
  };
  try {
    const r=stage({side,keys,at,attack:'pick',seed0:6051});
    const hit=r.hits.find(x=>!x.off&&!x.exchange&&x.h===0&&x.s===2);
    assert(hit,'须先完成有球掩护接触');
    const q=r.passes.find(q=>q.f>hit.f);
    const caught=q?.from===0&&q.to===2&&q.catch>q.f&&track[q.catch];
    const shot=G.stats[2].tpa>0&&caught&&track.length-q.catch<=50&&
      track.slice(q.catch,-1).every(x=>x.held);
    return {side,big,defender,contact:hit.f,progress:hit.progress,pass:q?.f,catch:q?.catch,
      gap:caught?.gap,arc:caught?.arc,move:caught&&d(caught,hit.spot),shot:shot?track.length-1:null};
  } finally { T3.tick=tick; }
}
const results=[];
for(const side of [-1,1]) {
  const drop=probe(side,'markkanen',[5.1,10.9]);
  const show=probe(side,'markkanen',[4.4,7.5]);
  const roll=probe(side,'kuminga',[5.1,10.9]);
  results.push({drop,show,roll});
}
console.log(JSON.stringify(results,null,2));
for(const {drop,show,roll} of results) {
  assert(drop.pass-drop.contact<65&&drop.arc&&drop.gap>2&&drop.move>2&&drop.shot>drop.catch,
    '沉退时射手要从掩护点外弹，三分线外接稳并实际出手');
  assert(!show.arc&&show.shot==null,'同一射手面对提前上提，不能照搬外弹接投');
  assert(roll.progress>2&&!roll.arc&&roll.shot==null,'同位置换成切入型掩护人，应往篮下推进');
}
