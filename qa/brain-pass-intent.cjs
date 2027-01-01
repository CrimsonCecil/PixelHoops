// node qa/brain-pass-intent.cjs [--profile file] [--double-return]（C1 回传后再次送臂）
// 12 月 28 日经理人录像 3:56.80 / 3:57.00。录像只含可见姿态，运招由引擎重新启动。
'use strict';
const assert = require('node:assert/strict');
const {begin} = require('./brain-handles.cjs');
const {driveTrial} = require('./t3-board-kick.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
// x, y, vx, vy, face, stam
const early = [
  [-6.454,10.536,1.718,-4.767,-1.212,80.023],[3.833,6.489,.745,3.986,1.794,75.14],
  [.421,8.749,-3.301,5.935,2.079,75.324],[-5.388,11.229,2.346,-3.497,-.98,79.744],
  [3.026,7.157,1.614,.865,-.691,81.688],[3.223,8.008,-4.731,4.813,2.348,70.234]
];
const gap = [
  [-6.27,10.032,.244,-.614,-1.213,79.649],[3.267,6.894,-6.502,.723,2.251,61.56],
  [-.259,9.872,-4.517,4.779,2.18,74.642],[-5.041,10.624,1.128,-2.247,-1.106,79.725],
  [3.27,7.71,.335,2.178,-1.574,78.968],[2.279,8.972,-4.924,4.615,2.388,68.826]
];
function trial(arch,seed,mode='gap') {
  begin(['draymond',arch,'randle','mccollum','daniels','ejiofor'],seed,'auto');
  A.checkStep(2);
  const moving=mode!=='early', at=moving ? gap : early, time=moving ? 242.167 : 241.967;
  Object.assign(G,{time,phase:'live',off:0,shotClock:15,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[1],marks=new Map();
  function place() {
    P.forEach((p,i)=>{
      const [x,y,vx,vy,face,stam]=at[i];
      Object.assign(p,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),stun:0,cd:0,z:0,vz:0});
    });
  }
  place();
  P.forEach((p,i)=>{
    const opp=P[(i+3)%6];
    Object.assign(p,{opp,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,
      gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  G.needClear=false;
  Object.assign(T,{marks,acquired:time-2,defTeam:1,nextPass:time-2,nextPick:time+1,
    cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,
    manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:time-2,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});
  game.seed(seed);
  T.brain.reset();
  if(moving) {
    const inp=P.map(()=>A.zeroInp());
    Object.assign(inp[1],{a3:true,dx:-1,dy:0,mx:-1,my:0,rsNoFin:true});
    A.step(inp,1/60);
    assert(h.action?.type==='move' && !h.gather && !h.dribDead);
    place();
    h.action.t=h.action.T*.48;
    Object.assign(G.ball,{x:3.536,y:6.58,z:.13});
    if(mode==='closed') Object.assign(P[5],{x:-.45,y:10.5,vx:0,vy:0,speed:0});
    if(mode==='away') h.face=-1;
    if(mode==='clock') G.shotClock=1.2;
  }
  const first=h.action;
  const r={};
  let pass;
  for(let f=0;f<80;f++){
    const before=h.action, height=G.ball.z;
    T3.tick(1/60,{});
    const c=T.brain.last?.[1];
    if(!pass){
      const lines=c?.options.filter(o=>o.to===2 && !o.alley && o.kind==='pass')||[];
      for(const o of lines) {
        assert(Number.isFinite(o.risk+o.cost) && o.riskLevel>=1 && o.riskLevel<=4);
        if(o.route==='movePass') {
          r.roll??=o.roll;
          assert.equal(o.roll,r.roll,'同一次运招不能逐帧或按传法重抽');
        }
      }
      if(!f){
        if(mode==='early' && arch==='nash'){
          // 兰德尔从筐右侧斜穿向左。球到达时他已越过中轴。
          const bounce=lines.find(o=>o.pass==='bounce');
          assert(bounce && bounce.target.x<A.HOOP.x,'斜切击地保留接球人的横向提前量');
        }
        r.level=lines.sort((a,b)=>b.value-a.value)[0]?.riskLevel;
        if(moving) assert(!T.pass && h.action===first,'球触地时不能直接从胸前传走');
      }
    }
    if(!pass && T.pass?.from===h) {
      pass=T.pass;
      r.start=f;
      r.target=pass.to.id;
      r.kind=pass.kind;
      r.move=!!first && before===first && c.route==='movePass';
      if(r.move) {
        assert(height>=.27*h.h && first.t<first.T && pass.windup>0);
        assert(!h.action && !h.buf && !h.ib && !h.finQ && !h.hasBall);
        assert.equal(G.stats[1].fga,0);
        r.travel=Math.hypot(h.x-at[1][0],h.y-at[1][1]);
      }
    }
    if(pass && T.pass===pass && pass.t>=0) r.release??=f;
    if(pass && T.pass!==pass) {
      r.caught=pass.to.hasBall && T.lastPass?.to===pass.to;
      assert(!r.caught || r.release>r.start && f>r.release);
      // 碰身形成散球时，等有人控制或死球再读统计。自己人救回不能当失误。
      for(let i=0;i<240 && !T3.holder() && G.phase==='live';i++) T3.tick(1/60,{});
      assert(T3.holder() || G.phase!=='live','散球必须有归属');
      r.turnover=G.stats[1].tov;
      assert(r.turnover===0 || r.turnover===1);
      if(r.caught) assert.equal(r.turnover,0);
      break;
    }
    if(!pass && (!h.hasBall || f>=15))break;
  }
  return r;
}

function batch(arch,mode) {
  const list=Array.from({length:20},(_,i)=>trial(arch,721+17*i,mode));
  const feeds=list.filter(r=>r.move && r.target===2);
  const now=list.filter(r=>r.start===0 && r.target===2);
  const caught=feeds.filter(r=>r.caught);
  const chosen=mode==='early'?now:feeds;
  console.log(arch,mode,mode==='early'?'首帧传':'运招中传',chosen.length,
    '接稳',chosen.filter(r=>r.caught).length,'失误',chosen.filter(r=>r.turnover).length);
  return {list,feeds,now,caught};
}
const high=batch('nash','early'), guard=batch('rsheppard','early');
assert(high.list.every(r=>r.level===4) && high.now.length>guard.now.length && high.now.length<20,
  '同一条极险线路，高手会冒险，也会等传线打开');
const open=batch('rsheppard','gap'), low=batch('gafford','gap');
assert(open.caught.length>=16 && open.caught.some(r=>r.kind==='bounce' && r.travel>.15),
  '移动中断招，击地喂给顺下人并接稳');
assert(open.list.every(r=>r.level<4) && low.feeds.length>0 && low.feeds.length<open.feeds.length,
  '同一窗口传球手有别，低传球能力也可以尝试');
assert(batch('rsheppard','closed').feeds.length<open.feeds.length,'接球点收缩时减少打断');
for(const mode of ['away','clock']) assert.equal(batch('rsheppard',mode).feeds.length,0,mode);

// 只在上篮或扣篮离地后才让补防人到达。实测两个窗口的改传、离手与接稳。
function air(arch,seed,timing,trap=false){
  let launch, arm, target, receiver, trapped=false;
  let released, returned=false, received=false;
  const sent=[], caught=[];
  const game={...PH,T3:{...T3,tick(dt,input){
    const [h,q,,,d,b]=G.players, a=h.action;
    if(a && !a.inSteps && (a.type==='layup'||a.type==='dunk') && PH.AirPass.timing(h)===timing){
      const put=(p,x,y)=>Object.assign(p,{x,y,speed:0,vx:0,vy:0,stun:0});
      put(d,h.x-.12,h.y+1.36);
      put(b,h.x-.96,h.y+.69);
      put(q,6.92,12);
    }
    const sending = T.dish?.from===h || T.pass?.from===h;
    T3.tick(dt,input);
    // 第一传到位才重建底角包夹。只摆补防人，回传、第二次起跳和接应目标均由比赛选择。
    const last=T.lastPass;
    if (last?.from===h && last.to.hasBall && last.to.id===sent.at(-1) && caught.length<sent.length)
      caught.push(last.to.id);
    if (trap && !trapped && sent.length===1 && last?.from===h && last.to===q && q.hasBall) {
      trapped=true;
      Object.assign(G.players[3],{x:q.x-.6,y:q.y-.6,vx:0,vy:0,speed:0});
    }
    if (sent.length===1 && T.pass?.from===q && T.pass.to===h) returned=true;
    if (sent.length===1 && returned && h.hasBall && last?.from===q && last.to===h) received=true;
    if(T.dish?.from===h) {
      assert(!T.dish.action.inGather && T.dish.air===timing);
      launch=T.dish.source;
      // 接回传后可能再次起跳。每次送臂独立快照，整段都核对同一接应人和原始落点。
      if (arm!==T.dish) {
        if (trap) {
          assert.equal(T.dish.source,sent.length===0?'layup':'shot');
          assert(T.dish.action.fromAir,'两次起跳都要实际离地后再改传');
          if (sent.length===1) assert(received,'二次送臂前已接稳库里的回传');
        }
        arm=T.dish;
        target={...T.brain.last[h.id].target};
        receiver=T.brain.last[h.id].to;
      }
      assert.equal(T.dish.to.id,receiver);
      assert.equal(T.dish.action.targetId,receiver);
      assert.deepEqual(T.dish.action.aim,{x:target.x,y:target.y});
      assert.deepEqual(T.dish.delivery.target,target);
    }
    if(T.pass?.from===h && T.pass.air) {
      assert.equal(T.pass.to.id,receiver,'送臂途中不能另选接应人');
      assert.deepEqual(T.pass.delivery,target,'送臂途中不能另选接球点');
      if(released!==T.pass){
        released=T.pass;
        sent.push(receiver);
      }
    }
    // 接球人还可能回传，原持球人的下一次上篮应单独算出手。
    if(sending || T.dish?.from===h) assert.equal(G.stats[0].fga,0,'空中改传不能重复记出手');
  }}};
  const r=driveTrial(game,'open',seed,arch);
  if(trap){
    // 通用站位的 160 帧结束时，第二传可能还在飞。继续跑到传球结算。
    for(let f=0;f<90 && T.pass && G.phase==='live';f++) game.T3.tick(1/60,{});
    assert(trapped && r.caught,'底角先接稳第一传');
    assert(received,'传出后要接稳队友回传');
    assert.deepEqual(sent,[1,2],'第二次起跳可以传给另一名队友');
    assert.deepEqual(caught,[1,2],'库里和特纳都要实际接稳');
  }else if(process.argv.includes('--double-return') && arch==='nash' && seed===39596 && timing===1){
    assert(r.caught && r.who===1 && r.name==='急停跳投','无新增包夹时底角接稳后自己投');
    assert.deepEqual(sent,[1]);
    assert.deepEqual(caught,[1]);
  }
  return !!launch && launch===r.start && r.to===1 && r.caught;
}
for(const key of ['nash','lebron'])for(const timing of [1,2]){
  const n=Array.from({length:6},(_,i)=>air(key,1+i*7919,timing)).filter(Boolean).length;
  console.log(key,'空中窗口',timing,'接稳',n);
  assert(n>0,'起跳后仍能改传到底角');
}
if(process.argv.includes('--double-return')){
  air('nash',39596,1,true);
  console.log('PASS 同一首传，原防守接球急停投，底角包夹时回传并再次起跳传给另一人');
}
