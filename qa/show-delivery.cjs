// node qa/show-delivery.cjs --profile C1.json
// 同一开局速度与站位，换持球人或最后一名护筐人。只读实际持球、出手、飞球和接球。
'use strict';
const assert=require('node:assert/strict');
assert(process.argv.includes('--profile'),'本组对照使用经理人 C1 参数，请传 --profile C1.json');
const {trial}=require('./show-read.cjs');
const {T3,game:{G}}=PH;
const tick=T3.tick;
const downhill={x:-1,y:-3.6,dx:-.4,dy:-1.3,seed0:6091,speed:4.5};
const near={x:-1,y:-3.65,dx:.25,dy:-1.2,seed0:141,speed:3.7};
function replay(atk,def,site=downhill){
  const frames=[];
  T3.tick=(dt,inputs)=>{
    const [h,,,,d]=G.players;
    // show-read 的开局速度固定为 3.7，本例重建下坡时已加到 4.5 的回合。
    if(!frames.length) h.speed=h.vy=site.speed;
    tick(dt,inputs);
    const b=G.ball,t=T3.T.pass,cmd=T3.T.brain.last?.[h.id];
    const routes=cmd?.options?.filter(o=>o.route==='dish')||[];
    assert.equal(new Set(routes.map(o=>o.to)).size,routes.length,'同一拍不能为同一接应人重复加入改传选项');
    assert(new Set(routes.map(o=>o.roll)).size<=1,'同一拍只有一次改传意愿');
    frames.push({holding:h.hasBall,block:d.action?.type==='block',lay:h.action?.type==='layup',
      change:h.action?.type==='airPass',sent:t?.from===h&&t.to.id===1&&t.t>=0&&b.state==='pass',
      caught:G.players[1].hasBall,loose:b.state==='loose',shot:h.action?.type==='layup'&&b.state==='shot'&&b.shot?.shooter===0});
  };
  try{trial({cpu:true,atk,def,...site,n:65});}
  finally{T3.tick=tick;}
  return {atk,def,...Object.fromEntries(Object.keys(frames[0]).map(k=>[k,frames.findIndex(r=>r[k])]))};
}
const shut=replay('luka','jokic'),late=replay('luka','wemby'),split=replay('nash','jokic');
const hands=[replay('luka','wemby',near),replay('harden','mccollum',near),replay('nash','klay',near)];
console.table([shut,late,split,...hands]);
for(const r of [shut,late,split,...hands]){
  assert(r.lay>=0 && r.block>r.lay,'先攻筐，护筐人再起跳');
  assert(r.loose<0 || r.loose>Math.max(r.caught,r.shot),'出手或接稳前球不能先被近手碰掉');
}
for(const r of [shut,...hands])
  assert(r.change<0 && r.sent<0 && r.shot>r.block,'起跳手在送臂内侧且尚未让出线路，保留原上篮');
for(const r of [late,split])
  assert(r.change>r.block && r.sent>r.change && r.caught>r.sent && r.shot<0,'封盖后传线重新出现，改传并接稳');
