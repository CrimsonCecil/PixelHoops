// node qa/charge-tendency.cjs [--profile C1.json]
'use strict';
const assert = require('node:assert/strict');
const {trial} = require('./brain-patience.cjs');
const contact = require('./manager-charge.cjs');
const {game:g}=PH, {G,t5:A}=g;
const lowry='hlowryky01', holiday='holiday', season='y2019TOR_'+lowry;
const pref=k=>g.playProfile(g.ARCH[k]).takeCharge;
assert.equal(Object.keys(PH.RX.chargeSamples).length,1462);
assert.deepEqual(g.chargeSample(g.ARCH[lowry]),[200768,16923,193]);
PH.history.season('2019TOR');
assert.equal(pref(season),pref(lowry));
assert.equal(pref('jordan'),.5);
assert(pref(lowry)>.96 && pref('brunson')>.95 && pref('smart')>.9 && pref(holiday)<.5);

// 在跳球插件加载前复用首攻站位，记录进入真实物理步的第一拍输入和落地速度。
function defend(def,pace=5.6,x=0) {
  const step=A.step;
  let first;
  A.step=(pad,...args)=>{
    const result=step(pad,...args), p=G.players[3];
    first ??= { ...pad[3], stance:p.stance, speed:p.speed };
    return result;
  };
  try { trial({arch:'lebron',def,depth:6,pace,x,y:1.25,sd:17}); }
  finally { A.step=step; }
  return first;
}
const set=defend(lowry), track=defend(holiday), slow=defend(lowry,1.5), wide=defend(lowry,5.6,1);
console.log({set,track,slow,wide});
assert(set.stance && set.a3 && !set.sprint && !set.a1 && !set.a2 && set.speed===0);
for(const o of [track,slow,wide]) assert(o.speed>0);

require('../js/managerjump.js');
const hit=(key,def,options={})=>contact(PH,{key,def,seed:127231,...options});
assert(hit('jgreen',lowry).called);
assert(!hit('jgreen','klay').called);
assert(!hit('curry',lowry).called);
assert(hit('lebron',lowry).called);
for(const mode of ['turn','arc','late','side','off','air','clear','protected'])
  assert(!hit('lebron',lowry,{mode}).called,mode);
for(const def of [lowry,season]){
  let seated=false, signalled=false;
  const play=contact(PH,{key:'lebron',def,seed:713},(f,state)=>{
    if (!state.foulStop?.charge) return;
    const p=state.players[state.foulStop.id], rig=PH.dishRig(p);
    assert.equal(p.arch.key,def);
    assert(Math.min(rig.handL[2],rig.handR[2])>0);
    if (rig.hipL[2]<.12) {
      seated=true;
      if(Math.max(rig.handL[2],rig.handR[2])>rig.head[2]+.08) signalled=true;
    }
  });
  assert(seated && signalled && play.called && play.caught>play.restart);
  assert.deepEqual(play.stats,[1,1,0,0,0]);
}
console.log('PASS 造撞实绩、领防停脚、真实接触、倒地举手与换边');
