// node qa/board-block-transition.cjs [--root DIR] [--profile FILE]
// 对手球已离手，争板起跳也可能在球上升时盖到。抢断后的脚步尚未收回时，
// 继续推进过定格帧，脚步采样和接触姿势必须同时可用。
'use strict';
const assert=require('node:assert/strict');
const {trial}=require('./chase-drill.cjs');
const {game:{G,t5:A},T3}=PH;
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
for(const side of [-1,1]){
  const row=trial({key:'wemby',lag:1.8,lat:.72,speed:6.4,side,delay:40,sd:82131});
  assert(row.blk&&row.reb&&G.players[3].pose.board,'必须同时触发摘板姿势和封盖记账');
  assert(row&&row.release<row.jump&&row.jump<row.touch&&row.touch===row.block&&!row.lateTouch,'必须实际争板起跳，在触板前盖到上升球');
  const p=G.players[3],a=p.action,leg=side<0?'R':'L',pos=PH.footTarget(p,leg);
  assert(vec(p.pose.board.center)&&vec(pos)&&a?.contactPose,'盖帽瞬间缺争板姿势或触球姿势');
  const t=G.time;
  // 只还原上次抢断撤步的剩余 0.09 秒，不写盖帽、争板或持球状态。
  p.stealFoot={side:leg,start:pos.slice(),end:pos.slice(),pos:pos.slice(),t:0,back:0,cancelled:true,returnT:0,returnDuration:.09};
  let live=0,sampled=0;
  for(let n=0;n<120&&G.time-t<.18;n++){
    const prev=G.time;
    T3.tick(1/60,{0:A.zeroInp(),3:A.zeroInp()});
    if(G.time===prev)continue;
    live++;
    if(p.action===a&&a.t-a.hitT<.06&&p.stealFoot)sampled++;
    for(const k of ['L','R'])assert(vec(PH.footTarget(p,k)),'落脚点必须有限');
    if(p.pose.board)assert(vec(p.pose.board.center),'争板球心必须是三维局部坐标');
    assert.equal(G.stats[3].blk,1,'一次接触只能记一次盖帽');
  }
  assert(live>=8&&sampled>0&&!p.stealFoot,'必须走完触球、撤脚和恢复阶段');
  assert(vec(a.contactPose.board.center),'定格姿势须保留三维球心，不能对对象做数值插值');
  console.log({side,release:row.release,jump:row.jump,touch:row.touch,live,sampled});
}
