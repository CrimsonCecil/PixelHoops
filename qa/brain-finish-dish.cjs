// node qa/brain-finish-dish.cjs [--profile file]
// 和 gather-kick 共用起始站位。只在持球者已离地时改变防守，收球改传不能通过本测试。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {driveTrial} = require('./t3-board-kick.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
const place=(p,x,y)=>Object.assign(p,{x,y,vx:0,vy:0,speed:0});

function trial(key,mode,seed,type) {
  const tag=[key,mode,seed].join(' '), weak=mode==='weak', target=weak ? 2 : 1;
  let frame=0, gather, lift, finish, change, dish, sent, flight, caught;
  const fixture={...PH,T3:{...T3,tick(dt,input){
    const [h,q,c,d,b,w]=G.players, a=h.action, receiver=G.players[target];
    if (h.hasBall && a?.type===type && PH.AirPass.timing(h)>0) {
      if (a.inSteps) gather??=frame;
      if (lift==null && !a.inSteps && h.z>.18) {
        finish=a;
        lift=frame;
        if (mode==='clock') G.shotClock=1.9;
        // 防守方使用真实封盖动作，不修改进攻方的输入、决策、属性或出手。
        if (mode!=='open') {
          place(d,h.x-.36,h.y+1.24);
          d.face=Math.atan2(h.y-d.y,h.x-d.x);
          game._dbg.startBlock(d,A.zeroInp());
          assert.equal(d.action?.type,'block',tag);
        }
      }
    }
    if (lift!=null && h.hasBall) {
      // driveTrial 的 open 场景会每帧复位底角防守人，改传抬手期间也须保持本次防守站位。
      if (!dish) place(q,6.92,12);
      // 克拉克斯顿默认跟住特纳。弱侧对照只让他离开，右侧库里的传线仍被封。
      if (weak) place(w,-3,6.7);
      else place(w,c.x+.48,c.y-.24);
      if (mode==='blocked' || weak) place(b,(h.x+q.x)/2,(h.y+q.y)/2);
      else place(b,3.8,7);
    }
    const source=a?.type, z=h.z, before=T.pass, contest=d.action?.type==='block'&&d.z>.05;
    T3.tick(dt,input);
    const next=h.action;
    if (!dish && next?.type==='airPass') {
      assert((mode==='help' || weak) && finish===a && lift<frame && z>.18 && contest,tag+' 必须在实际起跳、对方封盖后改传');
      assert.equal(source,type,tag);
      assert.equal(next.source,type,tag);
      assert(next.fromAir && !next.inGather && !next.released && h.hasBall,tag+' 改传动作阶段错误');
      assert.equal(next.targetId,target,tag);
      change=frame;
      dish=next;
    }
    if (!flight && T.pass?.from===h) {
      assert(dish && next===dish && dish.released && T.pass.air && h.z>.1 && !h.hasBall,tag+' 必须离地出球');
      assert(T.pass.to===receiver && G.ball.state==='pass' && G.stats[h.id].fga===0,tag+' 必须取消原出手并传给底角');
      flight=T.pass;
      sent=frame;
    }
    if (flight && before===flight && T.pass!==flight) {
      assert(receiver.hasBall && T.lastPass?.from===h && T.lastPass.to===receiver && receiver.passCatchT===T.lastPass.at,tag+' 接应人须实际接稳');
      caught=frame;
    }
    frame++;
  }}};
  const result=driveTrial(fixture,'open',seed,key);
  assert(T.brain && T.manager && result.start===type && gather<lift,tag+' 初始终结动作未完成起跳');
  if (dish) {
    assert(lift<change && change<sent && sent<caught,tag+' 出球、接稳顺序错误');
    assert(result.to===target && (weak || result.caught) && result.who===target && result.pts===3 && G.stats[0].fga===0,tag+' 需由底角接球后投三分');
    return true;
  }
  assert(result.to==null && result.who===0 && G.stats[0].fga===1,tag+' 应保留自己终结');
  return false;
}
function runs(key,type,mode) {
  const count=Array.from({length:8},(_,i)=>trial(key,mode,1+7919*i,type)).filter(Boolean).length;
  console.log(key,type,mode,'air pass → caught → three',count,'self',8-count);
  return count;
}
const lay=runs('nash','layup','help'), dunk=runs('lebron','dunk','help'), big=runs('shaq','dunk','help');
assert(lay>=4 && dunk>=4,'上篮和扣篮都必须有稳定的离地后改传');
assert(dunk>big && big<4,'同一封盖站位下，强力中锋仍能更多选择自己扣篮');
for (const mode of ['open','blocked','clock']) {
  assert.equal(runs('nash','layup',mode),0);
  assert.equal(runs('lebron','dunk',mode),0);
}

// 复盘固定种子 7920，右侧库里的线路被封住，左侧特纳处于空位。
assert(trial('nash','weak',7920,'layup'),'未能转给弱侧空位的特纳接投三分');
