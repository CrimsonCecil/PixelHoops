// node qa/brain-swipe-rate.cjs [--profile C1.json] [--root .] [--n 8] [--compare] [--seed 7152] [--legacy-facing] [--specialist]
// 同一初始攻守位置镜像、换队、换人。统计单位是一次真实上篮起手，逐帧观察不重复计数。
// --compare 读取旧版本，保留记账检查，跳过本版的个人倾向与机会上限检查。
'use strict';
const assert=require('node:assert/strict');
const {run,gm,arg}=require('./brain-layup-strip.cjs');
const first=Number(arg('seed',7152)),n=Number(arg('n',8)),compare=process.argv.includes('--compare');
assert(Number.isInteger(n)&&n>0);
function sweep(off,def,label,extra={}){
  const rows=[];
  for(const side of [-1,1])for(const dx of [.18,.54,.87])for(const dy of extra.dy==null?[.65,.9,1.21,1.52]:[extra.dy])for(let i=0;i<n;i++){
    const r=run({off,def,dx,dy,side,sd:first+i*1289,reverse:!!(i%2),...extra});
    assert.equal(r.kind,'layup',JSON.stringify(r));
    assert(!(r.attempts>1),'一次上篮不能连续抽取切球');
    if(r.try!=null)assert(r.legal!=null && r.legal<=r.try,'伸手必须先有读球条件 '+JSON.stringify(r));
    if(r.poke!=null || r.blockState?.cut){
      assert(r.struck&&r.handGap<=PH.render.BALL_R+.12,JSON.stringify(r));
      if(r.poke!=null){
        assert(r.step&&!r.blk&&!r.fga&&!r.reb&&r.stl===r.tov,JSON.stringify(r));
        if(r.state==='held')assert.equal(r.stl,Number(!r.retained));
      }else{
        assert(!r.step&&r.fga===1&&r.blk===1&&r.blockState.wasShot&&!r.stl&&!r.tov&&!r.pf,JSON.stringify(r));
      }
    }
    rows.push(r);
  }
  const count=fn=>rows.filter(fn).length;
  return {off,def,label,cm:Math.round(100*(gm.ARCH[off].h-gm.ARCH[def].h)),starts:rows.length,
    reads:count(r=>r.legal!=null),tries:count(r=>r.try!=null),hitFrame:count(r=>r.hit!=null),touch:count(r=>r.touched),jump:count(r=>r.jump!=null),
    poke:count(r=>r.poke!=null),steal:count(r=>r.stl),retained:count(r=>r.poke!=null&&r.retained),
    cutBlock:count(r=>r.blockState?.cut),blocks:count(r=>r.blk),fg:count(r=>r.fg),pf:count(r=>r.pf)};
}
const matrix=[];
const specialist=process.argv.includes('--specialist');
if(specialist)matrix.push(sweep('gafford','harden','比赛'));
else for(const off of ['gafford','clingan','peterson'])for(const def of ['curry','caruso','harden','gobert']){
  matrix.push(sweep(off,def,'比赛'));
}
if(!compare){
  const card=gm.ARCH.harden,old=card.tend;
  try{
    // 同一身材、同一能力，只动一个偏好。另测正常护球保护期与身后站位。
    for(const finishSwipe of [0,.5,1]){
      card.tend={...old,play:{...old?.play,finishSwipe}};
      assert.equal(gm.playProfile(card).finishSwipe,finishSwipe);
      matrix.push(sweep('gafford','harden','倾向'+finishSwipe));
    }
    const [low,mid,high]=matrix.slice(-3);
    assert(low.reads===mid.reads&&low.reads===high.reads&&low.tries===0);
    assert(mid.tries<=high.tries&&high.tries>0);
    // 不碰身高、站位、抢断和意愿。专项手法不能反过来让 AI 多抽一次。
    card.tend={...old,play:{...old?.play,finishSwipe:1},stripSkill:.4};
    const ordinary=sweep('gafford','harden','倾向1 技术0.4');
    matrix.push(ordinary);
    assert.deepEqual([ordinary.reads,ordinary.tries],[high.reads,high.tries]);
    for(const q of [low,mid,high,ordinary]){
      assert(q.hitFrame<=q.tries&&q.touch<=q.hitFrame&&q.poke+q.cutBlock<=q.touch,JSON.stringify(q));
    }
    if(n>=8){
      assert(high.touch>ordinary.touch && high.poke+high.cutBlock>ordinary.poke+ordinary.cutBlock,JSON.stringify([high,ordinary]));
    }
    // 仅在指定的低控球错位样本验收频次。其他进攻者和自然对局不能套用此比例。
    if(specialist&&n>=8&&arg('profile')){
      assert(high.tries>=.55*high.reads&&high.tries<=.85*high.reads,JSON.stringify(high));
      assert(high.poke+high.cutBlock>=.5*high.tries,JSON.stringify(high));
      assert(high.fg<low.fg && high.poke+high.blocks>low.blocks);
    }
    card.tend={...old,play:{...old?.play,finishSwipe:1}};
    const back=sweep('gafford','harden','身后',{dy:-1.45});
    const chin=sweep('gafford','harden','护球',{chin:true});
    matrix.push(back,chin);
    assert.equal(back.tries+chin.tries,0,JSON.stringify([back,chin]));
  }finally{card.tend=old}
}
if(process.argv.includes('--json'))console.log(JSON.stringify(matrix));
else console.table(matrix);
