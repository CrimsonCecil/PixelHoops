// 经理人自然局。node qa/brain-live-match.cjs 304 --profile C1.json --form 当周.json
// 304 检查受撞前后的同一次上篮分球，12781 检查真实背身脚步。用 2026-12-27 周快照。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const {game:{G},T3}=PH, {T}=T3;
const seed=Number(process.argv[2]);
assert([304,12781].includes(seed));
start(['hvanlino01','hroberal01','gafford','y1979PHI_hbibbyhe01','jbrown','y1977PHI_hmcginge01'],'auto',seed,21);
const [h,,q]=G.players;
let startArm,roll,pass,catchAt,finish,frames=0,steps=0,reads=0,conversions=0;
for(let f=0;f<(seed===304?1640:10030);f++){
  const owner=G.players.find(p=>p.hasBall),a=owner?.action;
  // 以实际动作和持球为分母，不能用大脑已识别的帧作为分母。
  const post=a?.type==='shot' && ['postfade','postfade1','hook'].includes(a.v) &&
    !owner.stun && PH.AirPass.timing(owner);
  const step=post && a.stride?.kind==='Back' && a.t<a.stride.T;
  T3.tick(1/60,{});
  if(post){
    ++frames;
    const c=T.brain.last[owner.id];
    if(c.liveRead)++reads;
    if(step){++steps;assert.notEqual(c.route,'dish')}
    if(c.route==='dish')++conversions;
  }
  if(seed!==304 || G.time<24)continue;
  const c=T.brain.last?.[h.id];
  if(c?.kickChoice)roll=c.kickChoice.roll;
  if(!startArm && h.action?.type==='airPass'){
    startArm=h.action;
    assert.equal(startArm.source,'layup');
    assert(startArm.inGather && startArm.bump && h.stun>0 && c.liveRead.roll===roll && roll!=null);
  }
  if(!pass && T.pass?.from===h && G.ball.state==='pass'){
    assert(startArm && startArm===h.action && startArm.released && T.pass.air && T.pass.to===q && h.stun>0);
    pass={f,remaining:h.stun};
  }
  if(pass && !catchAt && q.hasBall && T.lastPass?.from===h && T.lastPass.to===q)catchAt=f;
  if(catchAt && q.action?.type==='dunk')finish??=f;
}
if(seed===304)assert(pass && pass.f<catchAt && catchAt<finish && G.score[0]===4 && G.lastShot?.made);
else assert(steps>0 && frames>steps && reads===frames && conversions>0);
console.log({seed,frames,steps,reads,conversions,roll,pass,catchAt,finish,score:G.score});
T3.stop();PH.manager.cancel();
