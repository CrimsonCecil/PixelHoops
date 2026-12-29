// node qa/brain-drive-dish.cjs [--profile file]
// 同一条跑道更换持球人。同一人只改防守。以实际落脚和记账为准。
'use strict';
const assert = require('node:assert/strict');
const {trial} = require('./brain-handles.cjs');
const {driveTrial} = require('./t3-board-kick.cjs');
const {game,T3} = PH, {G,K}=game;
function runDrive(key,defense,seed=1) {
  let f=0,action;
  const result={key,defense,seed,steps:0};
  const fixture={...PH,T3:{...T3,tick(dt,input){
    const h=G.players[0],before=h.action,stepping=before?.inSteps,distance=game.distHoop(h);
    // 两条接球线都有人留守。只封住右侧时左侧仍有机会，不能视为无球可传。
    if(defense==='blocked' && h.hasBall){
      for(const [q,b] of [[G.players[1],G.players[3]],[G.players[2],G.players[5]]])
        Object.assign(b,{x:q.x*.9,y:q.y+.14,vx:0,vy:0,speed:0});
    }
    T3.tick(dt,input);
    const a=h.action;
    if(!action && h.hasBall && (a?.type==='layup'||a?.type==='dunk')){
      action=a;
      Object.assign(result,{start:f,depth:distance,type:a.type,v:a.v});
    }
    if(action && before===action){
      result.steps=Math.max(result.steps,action.si||0);
      if(stepping && !action.inSteps && a===action) result.plant=game.distHoop(h);
      if(!action.inSteps && h.z>0 && a===action) result.lift??=f;
      if(a?.type==='airPass'){
        assert.equal(a.source,action.type);
        Object.assign(result,{change:f,air:!!a.fromAir,gather:!!a.inGather});
      }
    }
    if(T3.T.pass?.from===h && result.sent==null){
      assert(T3.T.pass.finishFeed && T3.T.pass.air && h.action?.released && G.ball.state==='pass');
      result.sent=f;
    }
    if(result.sent!=null && T3.T.lastPass?.from===h && T3.T.lastPass.to.hasBall) result.caught??=f;
    f++;
  }}};
  const r=driveTrial(fixture,defense==='blocked'?'help':defense,seed,key);
  result.shot=r.name;result.who=r.who;result.fga=G.stats[0].fga;
  console.log(JSON.stringify(result));
  return result;
}
for (const [key,type] of [['nash','layup'],['lebron','dunk'],['shaq','dunk']]){
  const r=runDrive(key,'open');
  assert.equal(r.type,type,key);
  assert(r.depth>3.5 && r.start<r.lift && r.plant<r.depth-1 && r.plant>0,key);
  assert.equal(r.steps,2,key+' 两次落脚再腾空');
  assert(r.sent==null && r.who===0 && r.fga===1,key);
}
const help=runDrive('nash','help'),deny=runDrive('nash','blocked');
assert(help.start<help.change && help.change<help.sent && help.sent<help.caught && help.gather && !help.air && help.fga===0);
assert(deny.sent==null && deny.who===0 && deny.fga===1);
const drop={big:'portis',depth:4.12,pace:4.8,x:0,y:1.88,vy:.8};
for (const arch of ['trae','curry','giannis']) {
  const r=trial({...drop,arch});
  console.log(JSON.stringify({arch,drop,acts:r.acts,runner:r.float,result:r.result,fga:r.fga}));
  if(arch==='giannis')assert(!r.float && r.acts[0]?.v==='hop');
  else assert(r.float?.style==='runner' && r.float.tk<=K.floMax*K.layK*K.floK);
  assert.equal(r.fga,1);
}

// 读秒不能用整段助跑换一次来不及完成的跑扣。
for (const clock of [.8,.91,14]) {
  const r=trial({arch:'shaq',depth:4.3,pace:5.5,x:-4,y:2,clock});
  console.log(JSON.stringify({clock,acts:r.acts,fga:r.fga,tov:r.tov,result:r.result}));
  // trial.result 用 released 识别投篮，扣篮用 done，完成扣篮后球权已丢失。
  assert.equal(r.acts[0].t,clock<1?'shot':'dunk');
  if(clock<1)assert.equal(r.result,'shot');
  else assert(r.acts[0].steps===2 && G.players[0].action?.done);
  assert.equal(r.fga,1);assert.equal(r.tov,0);
}
