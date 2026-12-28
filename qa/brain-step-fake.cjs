// node qa/brain-step-fake.cjs [--profile file]
// 真正从经理人读人和按键走到脚位、录像、离手和接球，不以策略名称认定完成虚步。
'use strict';
const assert = require('node:assert/strict');
const {trial} = require('./brain-footwork.cjs');
const tape = require('../js/tape.js');
const {game,T3} = PH, {G} = game;
const spot = {arch:'sga',x:1.2,y:.65,vy:-2.3};
const guard = (x,y,z=0) => P => Object.assign(P[3],{x:P[0].x+x,y:P[0].y+y,vx:0,vy:0,z,vz:z ? 1.75 : 0});
const help = P => Object.assign(P[4],{x:P[0].x,y:P[0].y+1.53,vx:0,vy:0});
const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
function play(options={}) {
  const frames=[];
  let foot,lead=0;
  const r=trial({...spot,...options,onFrame([p],f) {
    const a=p.action, j=PH.jabPose(p);
    if(a?.kind==='uu' && a.mv==='uuForward' && foot){
      const k=PH.rig(p);
      lead=Math.max(lead,k['foot'+foot][1]-k['foot'+(foot==='L'?'R':'L')][1]);
    }
    if(!j) return;
    assert(p.hasBall && !a.jumped && !a.released && !p.stun);
    assert(a.type==='shot'||a.type==='fake');
    assert(p.pose.shotPhase==null,'虚点不能叠加跳投预备脚步');
    assert.equal(G.stats[0].fga,0);
    if(a.type==='fake') assert(p.gather && p.fakeRun===1,'只合一次球、假投一次');
    const k=PH.rig(p);
    foot??=j.ss;
    assert.equal(j.ss,foot);
    const snap=G.rec.at(-1).p[0];
    assert.equal(snap.action,null);
    const replay=PH.rig(snap);
    assert(dist(replay['foot'+foot],k['foot'+foot])<.001,'精彩回放必须能独立还原脚位');
    frames.push({f,e:j.e,pivot:k['foot'+j.ps],toe:k['foot'+foot][1],ball:G.ball.y,head:k.head[1]});
  }});
  const last=frames.at(-1), starts=frames[0], retreat=k=>starts[k]-Math.min(...frames.map(v=>v[k]));
  assert(!G.players[0].pose.stepFake,'结束或失去球权后清理虚脚');
  if(frames.length){
    assert.equal(starts.f,r.press);
    assert(frames.some(v=>v.e>.97) && last.e<.05 && last.f>=r.pump,'先探出再收回');
    assert(Math.max(...frames.map(v=>dist(v.pivot,starts.pivot)))<.035,'虚点中枢脚未留在原地');
    for(const key of ['toe','head','ball']) assert(retreat(key)>.28,key+' 应随虚点向后');
    if(r.step) {
      assert(r.step>last.f && r.land>r.step);
      assert(r.span<=r.stride+.05,'虚步不能赠送位移');
      if(r.variant==='uuForward') assert(r.dy>1.4 && lead>.25,'试探脚须接着向前跨');
    }
  }
  if(r.pass) {
    const target=T3.T.pass.to;
    for(let t=0;t<90 && T3.T.pass && G.phase==='live';t++) T3.tick(1/60,{});
    assert(target.hasBall && G.stats[0].fga===0,'真实分球须接稳');
  } else assert.equal(G.stats[0].fga,1,'只记一次实际出手');
  console.log(r.arch,options.onPump?'变防':'自然',frames.length?'后探 '+retreat('toe').toFixed(2):'无虚步',
    r.variant||'-',r.dy??'-',r.pass?'接稳':G.players[0].action?.type);
  return {...r,foot};
}
async function main(){
  const natural=play();
  assert(natural.foot && natural.variant==='uuForward' && natural.release>natural.land);
  const saved=await tape.decode(await tape.encode(G.tape));
  const steps=saved.frames.map(f=>f.p[0]).filter(p=>p.pose.stepFake);
  assert(steps.length>=4 && steps.some(p=>PH.jabPose(p).e>.95));
  const y=steps.map(p=>PH.rig(p)['foot'+natural.foot][1]);
  assert(y[0]-Math.min(...y)>.3 && y.at(-1)-Math.min(...y)>.25,'整场录像压缩后保留探脚和收脚');
  for(const x of [1.2,-1.2]){
    const jump=play({onPump:guard(x,.5,.42)});
    assert(jump.foot && jump.variant==='uuForward' && jump.release>jump.land);
  }
  const retreat=play({onPump:guard(0,4.2)});
  assert(retreat.foot && !retreat.step && retreat.release,'防守退远，直接投');
  const front=play({onPump:guard(0,1.6)});
  assert(front.foot && front.variant==='uuBack','正面没让出就不能硬穿');
  const trap=play({onPump:help});
  assert(trap.foot && !trap.step && trap.pass,'补防关门，收脚分球');
  const late=play({clock:1.2});
  assert(!late.press && !late.foot && late.release,'读秒不能为了虚点错过投篮');
  for(const arch of ['luka','iverson','booker']) {
    const r=play({arch});
    assert(r.foot && r.variant==='uuForward' && r.release>r.land);
  }
  for(const arch of ['curry','holiday','gobert','giannis']) {
    const r=play({arch});
    assert(!r.foot && ['layup','dunk'].includes(G.players[0].action?.type),'顺势冲筐不插入假动作');
  }
  // 同一个方向的扑防，急停和被撞停分别走真实的制动、接触结算。
  const fast=play({arch:'luka',x:-.88,vy:-.8});
  assert(fast.pump && !fast.foot && fast.variant==='uuBack','高速收球时不能拖轴心脚');
  let probing=false, interrupted=false;
  const bumped=trial({...spot,arch:'booker',x:-.88,vy:-.8,onFrame:([p])=>{
    if(probing && p.stun) {
      assert(!p.pose.stepFake && !p.uuFake && !p.action,'碰撞打断当帧必须撤销虚步');
      assert(!G.rec.at(-1).p[0].pose.stepFake,'录像不得残留被打断的虚步');
      interrupted=true;
    }
    probing=!!p.pose.stepFake;
  }});
  assert(interrupted && !bumped.step && bumped.pass);
  T3.stop();
  console.log('PASS 同点换人、同人换防、脚位与球、投传结算、精彩回放及整场录像');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
