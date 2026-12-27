// node qa/brain-paint-pump.cjs [--profile file]
// 沿用接传录像的六人站位，仅替换攻防球员、或在第一晃后平移一名防守人。不写入动作与随机结果。
'use strict';
const assert = require('node:assert/strict');
const play = require('./t3-paint-read.cjs');
const {T3, game} = PH, {G} = game;
function sample(arch, guard, mode, seed=1) {
  const start=T3.start, tick=T3.tick, lifts=[];
  let during=0, first, contact, pass;
  T3.start=function(config,...args) {
    const slots=config.slots.map((s,i)=>i===3?{...s,arch:guard}:s);
    return start.call(this,{...config,slots},...args);
  };
  T3.tick=function(...args) {
    const [p,,,d,,help]=G.players;
    const a=p.action;
    if (a?.type==='fake' && lifts.length===1 && ++during===5) {
      if (mode==='clear') Object.assign(d,{x:3.2,y:11,vx:0,vy:0,speed:0});
      if (mode==='help') Object.assign(help,{x:1.2,y:11.45,vx:0,vy:0,speed:0});
    }
    const result=tick.apply(this,args);
    if (p.action?.type==='fake') {
      if (p.action!==a) {
        assert(a?.type==='shot' && !a.released && !a.jumped && !G.stats[0].fga,'举球须由真实投篮收回，不能预记出手');
        lifts.push({low:G.ball.z,high:G.ball.z});
      }
      const lift=lifts.at(-1);
      lift.low=Math.min(lift.low,G.ball.z);
      lift.high=Math.max(lift.high,G.ball.z);
    }
    if (T3.T.pass?.from===p) pass=T3.T.pass.to.id;
    if (lifts.length===1 && !first && !p.action && a?.type==='fake') {
      first=G.time;
      contact=Math.hypot(d.x-p.x,d.y-p.y);
    }
    return result;
  };
  try {
    const r=play(true,arch,'single',seed);
    assert(lifts.length===r.probes.length && lifts.every(e=>e.high-e.low>.32),'每晃必须看见球真实举起和落下');
    return {...r,lifts,contact,receiver:pass};
  } finally { T3.tick=tick; T3.start=start; }
}
const kinds=r=>r.events.map(e=>e[1]);
for (const arch of ['gafford','portis']) {
  const wall=sample(arch,'wemby','stay'), open=sample(arch,'wemby','clear');
  assert(wall.pumps===2 && wall.probes.every(e=>e.id===3 && !e.buffer && e.z===0 && e.bite==null));
  assert.deepEqual(kinds(wall).slice(0,4),['shot','fake','shot','fake']);
  assert(wall.contact<1.42 && wall.again>wall.probes[1].at && wall.release>wall.again && wall.out[0]===1,
    '强护筐仍守在正面，允许真实二晃后对抗终结');
  assert(open.pumps===1 && open.contact>wall.contact && open.again<wall.again && open.out[0]===1 &&
    ['layup','dunk'].includes(kinds(open)[2]),'对手失位要直接攻筐，不能继续晃空篮');
  console.log({arch,wall:wall.events,open:open.events,lifts:wall.lifts});
}
const smaller=sample('gafford','haliburton','stay'), two=sample('gafford','wemby','help');
assert(!smaller.pumps && kinds(smaller)[0]==='dunk','同站位换成小个防守保留直接扣篮');
assert(two.pumps===1 && two.pass>two.pump && two.out[0]===0 && two.receiver===1 && two.out[3]===two.receiver,
  '第一晃后被夹击，安全传给空位队友并真实接稳');
console.log({direct:smaller.events,help:[two.pass,two.receiver,two.out]});
