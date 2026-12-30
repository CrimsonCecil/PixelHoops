// node qa/brain-arc-fan.cjs [--profile C1.json]  同一落点换射手、换领防方向。
// 三对三经理人已落阵地、弧顶运球中，两侧有队友及对位。仅摆初态，后续走双方每帧真实输入。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {game,T3}=PH,{G}=game,{T}=T3;
const round=v=>+v.toFixed(3);
const guards={
  left:[-.93,6.86,-4.82,-1.5],right:[.93,6.86,4.82,-1.5],
  recover:[-.54,6.86],drop:[0,9.4]
};
function run(key,mark){
  const at=[[0,5.48],[-6.78,11.52],[4,11.7],guards[mark],[-6.21,10.6],[3.21,11.24]];
  const keys=[key,'bridges','mrobinson','jmurray','hopkins','jokic'];
  return stage({keys,at,run(){
    const p=G.players[0],out={key,mark,choices:[],earlyArc:0,three:0};
    assert.equal(p.arch.key,key);
    for(let frame=0;frame<150;frame++){
      T3.tick(1/60,{});
      const c=T.brain.last?.[0],a=p.action;
      const k=c?.route||c?.kind;
      const pos={frame,x:round(p.x),y:round(p.y),depth:round(game.distHoop(p)),arc:game.isThree(p.x,p.y),
        speed:round(p.speed),gap:round(Math.min(...G.players.slice(3).map(d=>Math.hypot(d.x-p.x,d.y-p.y))))};
      if(k&&k!==out.choices.at(-1)?.[1])out.choices.push([frame,k]);
      if(frame<=18&&pos.arc)out.earlyArc++;
      if(frame===18)out.at18=pos;
      if(!out.action&&['shot','layup','dunk'].includes(a?.type))out.action={kind:a.type,...pos};
      if(T.pass?.from===p){out.pass={to:T.pass.to.id,...pos};break;}
      if(G.stats[0].fga){out.release=pos;out.three=G.stats[0].tpa;break;}
      if(G.off!==0||G.phase!=='live'||!p.hasBall){out.end=pos;break;}
    }
    return out;
  }});
}
const rows=[];
for(const key of ['klay','hield','jgreen'])for(const mark of Object.keys(guards))rows.push(run(key,mark));
console.log(JSON.stringify({guards,rows},null,2));
{
  const get=(key,m)=>rows.find(r=>r.key===key&&r.mark===m);
  for(const side of ['left','right']){
    for(const key of ['klay','hield']){
      const r=get(key,side),sign=side==='left'?1:-1;
      assert.equal(r.choices[0][1],'arcSlide',key+' 看见领防横扑，先向空侧调整');
      assert(r.action?.kind==='shot'&&r.action.arc&&r.action.x*sign>.16&&r.action.speed>1,
        key+' 防守扑偏时，持球侧移后在弧外起跳');
      assert(r.release?.arc&&r.three===1&&r.release.frame<45&&r.release.speed<r.action.speed,
        key+' 真实收脚并完成三分出手，统计不看命中');
    }
    const drive=get('jgreen',side);
    assert(drive.at18.depth<5.8&&!drive.at18.arc&&['dunk','layup'].includes(drive.action?.kind),
      '同站位换突破手，有直线通道时实际进入篮下动作');
  }
  for(const key of ['klay','hield']){
    const tight=get(key,'recover'),free=get(key,'drop');
    assert(tight.at18.x>.85&&tight.earlyArc>=17&&tight.at18.speed>2.5,
      key+' 贴防没失位时实际沿弧继续跑动');
    assert(tight.choices.some(([f,k])=>f>0&&k==='handle')&&(!tight.action||tight.action.frame>18),
      key+' 防守仍在时允许接运球动作，不能一横移就强投');
    assert(free.three===1&&free.action?.frame<5&&Math.abs(free.action.x)<.1,
      key+' 对手回收时原地拔起，避免重复横移');
  }
}
