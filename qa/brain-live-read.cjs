// node qa/brain-live-read.cjs [--profile C1.json]。复用实战站位，逐帧检查动作、出球和接稳。
'use strict';
const assert=require('node:assert/strict');
require('./brain-teamwork.cjs');
const run=require('./brain-drive-reads.cjs')(PH);
const {T3,game:{G}}=PH;
function trace(frame,id,options) {
  const tick=T3.tick, rows=[];
  let action, late=0, changed=0;
  T3.tick=function(...args){
    const p=G.players[id], a=p.action;
    const timing=PH.AirPass.timing(p);
    const inspect=timing && !p.stun && (!action || action===a) &&
      (PH.AirPass.readingShot(a,true) || a.type==='layup' || a.type==='dunk');
    const endWindow=timing===2 || a?.type==='shot' && a.t>=a.ideal-.06;
    const result=tick.apply(this,args);
    if(inspect) {
      action=a;
      const c=T3.T.brain.last[id], r=c.liveRead;
      assert(r,'每个可改传帧都要更新自身压力和可见传线');
      const last=rows.at(-1);
      if(last){
        assert.equal(r.frame,last.frame+1);
        if(last.roll!=null)assert.equal(r.roll,last.roll,'连续判断不得重复抽签');
        if(r.pressure!==last.pressure || r.lines.some(l=>last.lines.some(v=>v.to===l.to&&v.net!==l.net)))changed++;
      }
      if(endWindow)late++;
      rows.push(r);
    }
    return result;
  };
  try {
    const result=run(frame,id,options);
    assert(rows.length>=3 && changed>0,'真实防守变化必须反映到判断数据');
    assert(rows.some(r=>r.lines.length>0),'至少有一条可见传线');
    const arm=result.events.find(a=>a[1]==='airPass');
    if(arm)assert(result.change?.released && result.change.to===result.pass && arm[0]-result.events[0][0]===rows.length && result.caught && result.sent>arm[0]);
    else assert(late>0 && result.result?.[0]===id,'保持自己出手时须包含末段读场');
    console.log(action.type,options,rows.length,changed,late,result.sent,result.caught,result.result);
    return result;
  }finally{T3.tick=tick}
}
try {
  for(const key of ['harden','jgreen']) {
    for(const mode of ['','collapse']){
      const r=trace(657,3,{mode,swap:{3:key},clock:14});
      assert.equal(r.events[0][1],key==='jgreen'?'dunk':'layup');
      assert.equal(r.sent!=null,mode==='collapse');
    }
  }
  assert.equal(trace(102,0,{clock:2.1}).pass,undefined);
  assert.equal(trace(102,0,{mode:'bothClosed'}).pass,undefined);
  for(const mode of ['stay','','closed']){
    const r=trace(102,0,{mode});
    assert.equal(r.events[0][1],'shot');
    // 移走弱侧防守人去封篮下，会放空另一侧。不能把仅封一条线当作全场都不能传。
    assert.equal(r.pass,mode==='stay'?undefined:mode==='closed'?1:2);
  }
} finally {T3.stop();PH.manager.cancel()}
