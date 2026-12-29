// node qa/brain-step-scoop.cjs [--profile file] [--json]
// 固定站位。只控制防守，持球人的举球、方向、起跳和出手都走经理人实际输入。
'use strict';
const assert = require('node:assert/strict');
const {trial}=require('./brain-footwork.cjs');
const {game,T3}=PH, {G,t5:A}=game;
const spot={arch:'sga',x:1.2,y:.65,vy:-2.3};
const guardSpot={arch:'kobe',distance:3.5,x:.4,y:1.62,vy:0};
const round=n=>Math.round(n*1000)/1000;
function block(side,front=.8) {
  let started=false;
  return ([h,,,q])=>{
    if(started)return;
    started=true;
    if(side)Object.assign(q,{x:h.x+side*.32,y:h.y+front,vx:0,vy:0});
    game._dbg.startBlock(q,A.zeroInp());
  };
}
function position(q,h,x,y) { Object.assign(q,{x:h.x+x,y:h.y+y,vx:0,vy:0}); }
function check(options={},record=()=>{}) {
  const obs={};
  let from, distance=0, nearest=10, yaw=0, reached=false;
  const r=trial({...spot,...options,onLand(h) {
    obs.rim=round(game.distHoop(h));
    const f=A.finPlan(h);
    if(h.uuShot?.mv==='uuForward') {
      assert(h.gather && h.dribDead);
      assert(!A.canFinish3(h,f,'normal') && !A.canFinish3(h,f,'euro'));
      const eligible=(change,plan=f)=>A.canFinish3({...h,...change},plan,'stepScoop');
      assert(!eligible({gather:false}) && !eligible({dribDead:false}) && !eligible({hasBall:false}));
      assert(!eligible({stun:.1}) && !eligible({ctrl:'human'}) && !eligible({stam:0}));
      assert(!eligible({uuShot:{...h.uuShot,until:G.time-.01}}));
      for(const mv of ['uuBack','uuRight','uuLeft'])assert(!eligible({uuShot:{...h.uuShot,mv}}));
      assert(!eligible({},{...f,inside:false}) && !eligible({},{...f,d:A.stepScoopRange()+.01}));
    }
    options.onLand?.(h);
  },onFrame:([h,,,q],f)=>{
    const a=h.action;
    if(PH.jabPose(h)?.e>.35)obs.probe??=f;
    if(q.action?.type==='block'&&q.z>.08)obs.jump??=f;
    if(a?.kind==='uu' || from && !reached) {
      if(a?.arc){obs.arc=a.arc.side;obs.wide=!!a.arc.wide;}
      if(Math.abs(h.pose.yaw)>Math.abs(yaw))yaw=h.pose.yaw;
      nearest=Math.min(nearest,Math.hypot(q.x-h.x,q.y-h.y));
      if(from)distance+=Math.hypot(h.x-from.x,h.y-from.y);
      from={x:h.x,y:h.y};
      if(!a)reached=true;
    }
    if(a?.stepScoop) {
      obs.start??=f;
      obs.side=a.scoopSide;
      obs.hand=a.hand;
      assert.equal(a.type,'layup');
      assert(a.uu?.mv==='uuForward' && a.sty==='scoop' && !a.postUnder && !a.cv);
      assert.deepEqual(a.wp,[],'收球跨步后不能另加上篮步');
      if(!a.inSteps && h.z>.02)obs.lift??=f;
      if(a.released)obs.release??=f;
    }
    record(f);
  }});
  const h=G.players[0],a=h.action;
  if(r.pass) {
    const target=T3.T.pass.to;
    for(let i=0;i<90 && T3.T.pass && G.phase==='live';i++){T3.tick(1/60,{});record(r.pass+i+1)}
    obs.caught=target.hasBall;
    assert.equal(G.stats[0].fga,0);
  }else{
    assert.equal(G.stats[0].fga,1);
    for(let i=0;i<92 && G.phase==='live';i++){
      T3.tick(1/60,{}); record((r.release??100)+i+1);
      if(G.stats[0].fg || G.ball.holder>=0)break;
    }
  }
  return {...r,obs,kind:a?.type,style:a?.sty,travel:round(distance),minGap:round(nearest),turn:round(yaw),
    fga:G.stats[0].fga,fg:G.stats[0].fg};
}
function scoop(r){
  const o=r.obs;
  assert(o.probe<r.step && r.step<r.land && r.land+1===o.start && o.lift>o.start && o.release>o.lift);
  assert.equal(r.finish,'stepScoop');
  assert.equal(r.fga,1);
  assert(r.travel<=r.stride+.025);
}
if(require.main===module){
  const results={};
  for(const arch of ['sga','iverson','luka','booker','curry','holiday','gobert','giannis']){
    const r=results[arch]=check({arch});
    if(['sga','iverson'].includes(arch))scoop(r);
    if(['luka','booker'].includes(arch)) {
      if(r.obs.rim<=A.stepScoopRange())scoop(r);
      else assert(r.finish==='shot' && !r.obs.lift);
    }
    if(['curry','holiday','gobert','giannis'].includes(arch))
      assert(!r.obs.probe && !r.step && ['layup','dunk'].includes(r.kind));
  }
  const s=results.jump=check({onPump:block()});
  scoop(s);
  assert(s.obs.jump<s.step);
  for(const side of [-1,1]){
    const j=results['turn'+side]=check({...guardSpot,onPump:block(side)});
    scoop(j);
    assert(j.obs.jump<j.step && j.obs.arc===side && j.turn*side>.4 && j.dx*side<-.7);
    assert(j.minGap>=game.K.bdR-.002,'绕过防守，不能从身体穿过');
    const g=results['recover'+side]=check({...guardSpot,onPump:P=>position(P[3],P[0],side*.32,.8)});
    assert(g.obs.arc===side && !g.obs.lift && !g.obs.jump && g.finish==='shot');
  }
  // 内线原地举球也可借用同一套跨步。防守只退十厘米时应保留第一拍抛投。
  const near={...guardSpot,distance:2.4,y:1.25};
  const under=results.inside=check({...near,onPump:block(1,.95)});
  scoop(under);
  assert(under.obs.arc && under.obs.jump<under.step);
  let first;
  const runner=trial({...near,y:1.35,onFrame:([p])=>{if(p.action)first??=p.action.v}});
  assert(first==='floater' && !runner.pump && !runner.step);
  results.runner={...runner,first,fga:G.stats[0].fga,fg:G.stats[0].fg};
  const cover=results.close=check({onPump:P=>position(P[4],P[0],0,1.53)});
  assert(!cover.step && cover.pass && cover.obs.caught);
  // 两个追防都在身后，不能光数人数就否掉合法的直接起跳。反例为下方同人正面补防。
  const trail=results.trail=check({onPump:block(),onLand:h=>{
    position(G.players[3],h,1.2,-.8);
    position(G.players[4],h,-1.2,-.8);
  }});
  scoop(trail);
  assert(trail.obs.jump<trail.step);
  // 直线擦到补防人，仍有空间从另一侧起跳。实际起跳方向、持球手随补防位置一起变。
  for (const side of [-1,1]) {
    const r=results['reach'+side]=check({x:-side*1.2,onPump:block(),onLand:h=>position(G.players[side>0?5:4],h,.69*side,.87)});
    assert(r.obs.side===-side && r.obs.hand===-side && r.obs.start===r.land+1 && r.obs.lift>r.obs.start);
    scoop(r);
  }
  // 同一落点让对侧防守横跨补位，弱侧被放空；保留起手后改传，不能计作挑篮离手。
  const cross=results.cross=check({onPump:block(),onLand:h=>position(G.players[4],h,.69,.87)});
  assert(cross.obs.side===-1 && cross.obs.hand===-1 && cross.obs.start===cross.land+1);
  assert(cross.pass && cross.obs.caught && !cross.obs.release && cross.fga===0);
  const late=results.help=check({onLand:h=>position(G.players[4],h,0,1.16)});
  assert(late.variant==='uuForward' && !late.obs.lift && (late.pass ? late.obs.caught : late.finish==='shot'));
  if(process.argv.includes('--json'))console.log(JSON.stringify(results));
  else console.log('PASS 同站位换八名球员，起跳、左右绕肩、追防、补防，停球和实际出手',s.obs);
}
