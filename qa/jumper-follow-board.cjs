// node qa/jumper-follow-board.cjs
// 真实冲刺急停、出手和弹框。只在禁捡期结束后定位测试用散球，保留各模式实际的捡板判定。
'use strict';
const assert = require('node:assert/strict');
const { loadVersion } = require('./new-shots.cjs');
const { contact } = require('./jumper-follow.cjs');
const P = loadVersion(), { game, T3, T5 } = P, { G, t5:A } = game;
const dt = 1/60;

function court(mode) {
  T3.stop(); T5.stop(); game.seed(7);
  let pad = {};
  P.input.read5 = () => pad;
  if (mode===5) {
    T5.start({home:'GSW',away:'BOS',human:0});
    T5.setCtl(G.players[0],'manual');
    Object.assign(T5.T,{phase:'live',gclock:220,sclock:20,q:4});
  } else if (mode===3) {
    const slots=['curry','trae','jokic','white','joe','kessler'].map(arch=>({arch,role:'human'}));
    T3.start({slots,clock:24,replay:false});
    A.checkStep(2);
  } else {
    game.newGame({mode:'pvp',glen:180,arch0:'curry',arch1:'durant'});
  }
  Object.assign(G,{phase:'live',off:0,needClear:false,time:5,shotClock:20,chk:null,intro:null,tips:null});
  const [p] = G.players, b=G.ball, idle=A.zeroInp();
  for (const q of G.players) Object.assign(q,{
    x:q.id%2 ? 6 : -6,y:1+q.id*1.12,z:0,vz:0,vx:0,vy:0,speed:0,
    stun:q===p ? 0 : 30,cd:0,action:null,post:false,hasBall:q===p,gather:false
  });
  Object.assign(p,{x:0,y:P.render.HOOP.y-9.7,face:Math.PI/2,hand:1});
  Object.assign(b,A.catchPt(p),{holder:p.id,state:'held',dead:false,cT:0,lastTouch:p.id});
  function tick({mx=0,my=0,sprint=false,shoot=false,jump=false}={}) {
    const inp={...idle,mx,my,sprint,a1:shoot||jump};
    if (mode===5) {
      pad={lx:mx,ly:my,rx:0,ry:0,X:shoot,Y:jump,RT:sprint};
      T5.tick(dt);
    } else if (mode===3) T3.tick(dt,{0:inp});
    else game.tick(dt,q=>q===p ? inp : idle);
  }
  return {p,b,tick};
}

function trial(mode,kind) {
  const label=mode+'v'+mode+'/'+kind, {p,b,tick}=court(mode);
  for (let i=0; i<30; i++) tick({my:1,sprint:true});
  let shot,air=false;
  const error=kind==='score' ? 0 : .18;
  for (let i=0; i<120; i++) {
    tick({shoot:!shot || !shot.released && shot.t+dt<shot.ideal+error});
    if (!shot && p.action?.type==='shot') shot=p.action;
    if (shot && p.z>0) air=true;
    if (air && !p.z) break;
  }
  assert(air && !p.z && shot.released && p.pose.shotLand?.follow==='stride',label+' 未完成急停大步起手');
  const y=p.y, q=p.pose.shotLand;
  for (let i=1; i<=125; i++) {
    const jump=kind==='jump' && i===21;
    const mx=kind==='move' && i>=21 ? -1 : kind==='tap' && i===50 ? .12 : 0;
    tick({mx,jump});
    if (i===19) assert(p.y-y>.32 && p.followOffset?.y>.32,label+' 未记录真实自动位移');
    if (jump) {
      assert(p.z>0 && p.action?.reb && !p.followOffset,label+' 后摇阻塞了主动争板');
      return;
    }
    if (kind==='score') {
      if (!b.dead) continue;
      assert.equal(G.lastScorer,p.id,label+' 未复现得分');
      // 进球在收步中间，五人场此时已换边。松杆走完这一步，不能继续限制下一球的争板。
      const end=Math.ceil(q.duration/dt);
      assert(i<end && Math.abs(p.y)-y<q.dy-.1,label+' 得分时没有剩余步幅');
      for (let j=i+1; j<=end+2; j++) {
        tick();
        assert(!p.followOffset && b.dead,label+' 得分后遗留争板限制或进入下一球权');
        if(j<end-1) assert(p.pose.shotLand,label+' 得分或转镜截断收步');
      }
      assert(Math.abs(Math.abs(p.y)-y-q.dy)<.015 && !p.pose.shotLand,label+' 未走完计划距离或脚印残留');
      return;
    }
    if (b.state!=='loose' || !b.wasShot || b.dead || b.noPick>0) continue;
    assert.equal(G.phase,'live',label+' 应为活球篮板');
    const place=(x,y,wasShot=true)=>Object.assign(b,{x,y,z:1,vx:0,vy:0,vz:-.1,wasShot});
    if (kind==='move') {
      assert(Math.abs(p.x)>1 && !p.followOffset,label+' 主动跑动后仍在扣除收步距离');
      place(p.x+p.vx*dt,p.y+.05);
      tick();
      assert(p.hasBall && b.holder===p.id,label+' 主动移动到位后不能拿板');
      return;
    }
    // 新站位离球不到 30 厘米，未迈步的站位却离球 1.24 米。
    assert(p.y-y>.94 && p.followOffset?.y>.9,label+' 无输入或轻点时过早解除了限制');
    if (kind==='tap') assert(Math.abs(p.x)>.003 && Math.abs(p.x)<.05,label+' 未产生微小自主移动');
    place(0,y+1.24);
    tick();
    assert(!p.hasBall && b.state==='loose',label+' 被动收步白捡到板');
    // 同一站位切换到普通散球，旧投篮的距离限制应清空。之后的新篮板可正常拾取。
    place(p.x+2,p.y,false);
    tick();
    assert(!p.followOffset && b.state==='loose',label+' 非本次投篮仍保留收步距离');
    place(0,y+1.24);
    tick();
    assert(p.hasBall && b.holder===p.id,label+' 相同站位的新篮板仍被上一回合限制');
    return;
  }
  assert.fail(label+' 未到达目标判定帧');
}

// 欧文碰臂后撑地，分别在最低点、起身、出球进筐或判罚即将切换时按抢板。
// 头部要量完整三维距离，只看高度会漏掉刚起身又突然向后仰的情况。
function floorTrial(hz,frame,finish) {
  const reset=finish==='ft', foul=finish==='foul'||reset, blocked=finish==='blocked';
  const label=reset ? '倒地转罚球/'+hz : '倒地追板/'+hz+'/'+frame+'/'+finish;
  T5.stop();
  const p=contact(P,foul), idle=A.zeroInp(), dt=1/hz;
  // 同一站位、同一触地后第 41 帧。原种子 20 现被封盖，另用 14 复现倒地起跳后进球。
  if (blocked || finish==='dead') game.seed(blocked ? 20 : 14);
  G.stats[p.id].fga=foul ? 0 : 6;
  let shot,air=false,land,prev,peakHead=0,peakHip=0,plannedEnd,earlyWhistle=false;
  for (let n=0; n<3*hz; n++) {
    const since=n-land, jump=since===frame;
    const a1=jump || !shot || !shot.released && shot.t+1.5*dt<shot.ideal;
    const contest=!!shot && !shot.released && shot.ideal-shot.t<.10;
    T3.tick(dt,{0:{...idle,a1},4:{...idle,a1:contest,a3:!contest}});
    if (!shot && p.action?.type==='shot') shot=p.action;
    if (shot && p.z>0) air=true;
    if (air && land==null && !p.z) {
      land=n;
      assert(shot.shotTouches?.[4]?.side && !!shot.shootingFoul===foul,label+' 碰臂判罚不符');
      if (blocked) {
        assert(shot.blocked && G.lastShot?.who===p.id && G.lastShot.blocked && !G.lastShot.made,label+' 未复现原回合封盖');
        assert(G.stats[4].blk===1 && G.ball.state==='loose' && G.ball.holder===-1,label+' 封盖未记账或未形成散球');
        // 普通屈膝缓冲要保留，不能携带倒地追板的平移或禁捡距离。
        const landing=p.pose.shotLand;
        assert(landing && !landing.follow && landing.dx===0 && landing.dy===0 && !p.followOffset,
          label+' 被盖落地未原地缓冲');
        continue;
      }
      assert.equal(p.pose.shotLand?.follow,'fall',label+' 未触发倒地');
      plannedEnd=n+p.pose.shotLand.duration*hz;
    }
    if (land==null) continue;
    if (blocked) {
      assert(!p.pose.shotLand?.follow && !p.followOffset,label+' 被盖后残留倒地动作');
      if (!jump) continue;
      assert(!p.pose.shotLand && G.phase==='live' && G.ball.state==='loose' && p.z>0 && p.action?.type==='block' && p.action.reb && G.ball.wasShot,
        label+' 已计出手的封盖散球未立即按争板起跳');
      return;
    }
    if (reset) {
      // 这次早哨重摆比完整起身更早。必须检查换到罚球线的第一帧，下一拍旧脚印已被普通更新清掉。
      if (G.phase==='foul' && p.pose.shotLand) earlyWhistle=true;
      if (G.phase!=='ft') continue;
      assert(earlyWhistle && n<plannedEnd,label+' 未覆盖后摇中途重摆');
      assert(G.ft.id===p.id && G.ball.holder===p.id && p.anim==='ftPrep',label+' 未重新持球准备罚球');
      assert(!p.followOffset && !p.pose.shotLand && p.pose.shotPhase==null && p.pose.shotExit==null,
        label+' 罚球首帧保留上一回合脚印或后摇时钟');
      const rig=P.dishRig(p);
      assert(rig.pelvis[2]>.65 && ['footL','footR'].every(s=>Math.hypot(rig[s][0]-p.x,rig[s][1]-p.y)<.45),
        label+' 罚球首帧仍在撑地或双脚没有随人重摆');
      return;
    }
    if (jump) {
      assert(p.z>0 && p.action?.reb && !p.followOffset,label+' 未立即起跳或残留争板限制');
      assert.equal(G.phase,'live',label+' 应在活球时起跳');
      assert.equal(G.ball.state,finish==='loose' ? 'loose' : 'shot',label+' 球的阶段不符');
    }
    const rig=P.dishRig(p);
    if (since>=frame) {
      const delta=name=>Math.hypot(...rig[name].map((v,i)=>v-prev[name][i]))*hz/60;
      peakHead=Math.max(peakHead,delta('head'));
      peakHip=Math.max(peakHip,delta('pelvis'));
    }
    prev=rig;
    if (since>=frame+Math.ceil(.2*hz)) {
      assert.equal(G.phase,finish==='loose' ? 'live' : finish,label+' 未覆盖指定的比赛阶段切换');
      assert(!p.pose.shotLand && !p.followOffset,label+' 腾空后仍在执行倒地动作');
      assert(peakHead<.42 && peakHip<.28,label+' 单帧位移过大，折算60Hz头/髋 '+peakHead+'/'+peakHip+' m');
      return;
    }
  }
  assert.fail(label+' 缺少完整的起跳记录');
}

for (const mode of [1,3,5]) for (const kind of ['still','tap','move','jump','score']) trial(mode,kind);
for (const args of [[30,11,'live'],[60,22,'live'],[60,45,'loose'],[60,41,'blocked'],[60,41,'dead'],[120,84,'foul'],[120,null,'ft']])
  floorTrial(...args);
console.log('PASS 1v1、3v3、5v5 冲刺后争板 15 场、倒地追板 5 场、封盖散球 1 场、提前转罚球 1 场，覆盖被动捡板、主动接管、进球、罚球和后续球权');
