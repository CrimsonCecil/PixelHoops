// node qa/brain-swipe-cover.cjs [--profile C1.json] [--json]
// 相同站位只交换原始对位关系。轮转、接手、起跳、伸手、球权均经比赛逻辑。
'use strict';
const assert=require('node:assert/strict');
const {run,gm}=require('./brain-layup-strip.cjs');
const trials=[];
const setup={dx:.18,dy:.90,sd:7152};
function play(off,def,help,more={}){
  const r=run({...setup,off,def,help,...more});
  trials.push({...r,help});
  assert.equal(r.kind,'layup');
  if(help)assert(r.took!=null && r.took<=r.legal,JSON.stringify(r));
  if(r.try!=null){
    assert(r.attempts===1&&r.legal===r.try,JSON.stringify(r));
    assert.equal(r.jump,undefined,'切空也要承担失位，不能接力给同一人补跳 '+JSON.stringify(r));
  }
  assert.equal(r.swipeLabel,r.poke,'切掉收步球才显示切球破坏 '+JSON.stringify(r));
  if(r.struck){
    assert(r.touched&&r.handGap<=PH.render.BALL_R+1e-6,JSON.stringify(r));
    assert.notEqual(r.poke!=null,!!r.blockState?.cut,'收步捅球与举球切帽只能发生一个');
  }
  return r;
}
for(const help of [false,true]){
  const small=play('gafford','harden',help);
  const guard=play('gafford','caruso',help);
  const big=play('gafford','gobert',help);
  const protectedBall=play('peterson','harden',help);
  assert(guard.poke!=null&&guard.stl===1&&guard.tov===1&&!guard.fga&&!guard.blk,JSON.stringify(guard));
  assert(big.try==null&&big.jump!=null,JSON.stringify(big));
  if(gm.K.stepT<.14){
    assert(small.poke!=null&&small.stl===1&&small.tov===1&&!small.fga,JSON.stringify(small));
    assert(big.blk===1&&big.fga===1&&big.stl===0,JSON.stringify(big));
    assert(protectedBall.try!=null&&!protectedBall.touched&&protectedBall.fg===1,JSON.stringify(protectedBall));
  }
}
const chin=run({...setup,off:'gafford',def:'harden',help:true,chin:true});
assert(chin.took!=null&&chin.try==null&&!chin.struck,JSON.stringify(chin));
trials.push({...chin,help:true});
if(process.argv.includes('--json'))console.log(JSON.stringify(trials));
else console.table(trials.map(({off,def,help,chin,took,legal,try:reach,hit,touched,poke,jump,blk,stl,tov,fg})=>
  ({off,def,help,chin,took,legal,reach,hit,touched,poke,jump,blk,stl,tov,fg})));
