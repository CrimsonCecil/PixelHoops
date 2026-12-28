// node qa/brain-shot-choice.cjs [--profile 文件] [--games 场数]
// 12-28 19:57 经理人录像第 3325 帧，西蒙斯横移收脚后起投前的站位、速度、朝向和体力。
// 录像没有视野记忆和剩余进攻时间。从该位置重新读防守，另测镜像、接球、倒地和真正的后撤收脚。
'use strict';
const assert = require('node:assert/strict');
const {start} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G,t5:A} = game, {T} = T3;
const roster = k => [k,'peterson','robwilliams','herro','levert','bogoljubmarkovic'];
const spot = [
  [5.071,8.965,0,0,2.318,83.924],[-6.723,11.183,1.688,-4.565,-1.159,90.213],
  [1.309,7.855,-3.661,5.567,2.153,86.016],[1.059,8.766,-3.011,5.289,2.084,90.239],
  [-5.654,11.594,.615,-2.996,4.915,91.303],[2.183,10.817,2.241,1.999,-.57,89.947]
];

function replay(key, mode = 'spot', side = 1, clock = 19) {
  start(roster(key),'auto',1957,21);
  A.checkStep(2);
  Object.assign(G,{time:125,phase:'live',off:0,score:[11,6],shotClock:clock,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null,lastShot:null});
  const P = G.players, p = P[0], marks = new Map();
  P.forEach((q,i) => {
    const [x,y,vx,vy,face,stam] = spot[i], opp = P[(i+3)%6];
    Object.assign(q,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,stam,stun:0,z:0,vz:0,opp,
      speed:Math.hypot(vx,vy),cd:0,action:null,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false,hasBall:false});
    if (i>=3) marks.set(q,opp);
  });
  if (mode==='tight') Object.assign(P[5],{x:p.x-.62*side,y:p.y+.49,vx:0,vy:0,speed:0});
  if (mode==='arc' || mode==='catch') Object.assign(p,{x:5.93*side,y:8.4});
  if (mode==='down' || mode==='stepDown') Object.assign(P[5],{x:p.x-side,y:p.y+.6,stun:1.45,stunK:'fall',vx:0,vy:0,speed:0});
  if (mode==='rim') Object.assign(p,{x:1.8*side,y:12.02,face:side>0?3:0});
  Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(p);
  G.needClear=false;
  Object.assign(T,{marks,acquired:122.833,defTeam:1,nextPass:123,nextPick:123,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(p,{gotT:mode==='catch'?124.95:122.833,catchDribbled:mode!=='catch',passCatchT:mode==='catch'?124.95:null,
    gaUsed:true,gather:false,dribDead:false,post:false,cd:0,mvEndT:124.97,lastMoveT:124.6,lastMove:mode==='step'||mode==='stepDown'?'stepback':'cross'});
  const row = {key, mode, side, clock}, startD = game.distHoop(p);
  for (let j=0; j<200 && G.phase==='live' && G.off===0; j++) {
    T3.tick(1/60,{});
    const c = T.brain.last?.[0];
    if (!j) {
      row.first = c?.route || c?.kind;
      row.block = c?.options.find(o=>o.kind==='shot')?.blocked;
      row.rating = c?.options.find(o=>o.kind==='shot')?.shotSkill;
    }
    if (p.action?.type==='shot' && row.jump==null) Object.assign(row,{jump:j, at:+game.distHoop(p).toFixed(2), v:p.action.v});
    if (T.pass?.from===p) row.pass = T.pass.to.id;
    if (['dunk','layup'].includes(p.action?.type)) row.finish = p.action.type;
    if (!p.hasBall) {
      row.progress = +(startD-game.distHoop(p)).toFixed(2);
      row.ball = G.ball.state;
      row.fga = G.stats[0].fga;
      row.pts = G.ball.shot?.pts;
      if (row.pass!=null) {
        for(let k=0;k<85 && T.pass;k++) T3.tick(1/60,{});
        row.caught = P[row.pass].hasBall;
      }
      break;
    }
  }
  return row;
}
const cases = [];
for (const side of [-1,1]) {
  for (const mode of ['spot','step','arc','catch','down','stepDown','tight']) {
    const r = replay('bensimmons',mode,side);
    assert(r.block && r.jump==null && !r.fga && r.caught, JSON.stringify(r));
    if (mode!=='tight') assert(r.progress>.75, JSON.stringify(r));
    cases.push(r);
  }
  const center = replay('gobert','catch',side);
  assert(center.rating<.2 && center.jump==null && center.caught, JSON.stringify(center));
  for (const key of ['bensimmons','gobert','giannis']) {
    const rim = replay(key,'rim',side);
    assert(rim.finish && rim.fga===1 && rim.jump==null && rim.progress>.65, JSON.stringify(rim));
  }
  const step = replay('curry','stepDown',side), chased = replay('curry','tight',side);
  assert(step.jump===0 && step.v==='stepback' && step.fga===1 && step.pts===2, JSON.stringify(step));
  assert(chased.first!=='shot' && !(chased.jump<4), JSON.stringify(chased));
  const arc = replay('simons','catch',side), mid = replay('derozan','arc',side);
  assert(arc.jump===0 && arc.fga===1 && arc.pts===3, JSON.stringify(arc));
  assert(mid.jump>0 && mid.progress>.5 && mid.fga===1 && mid.pts===2, JSON.stringify(mid));
  const time = replay('bensimmons','arc',side,1.9), buzzer = replay('bensimmons','arc',side,.73);
  assert(time.first!=='shot' && time.progress>.5, JSON.stringify(time));
  assert(buzzer.jump===0 && buzzer.fga===1, JSON.stringify(buzzer));
}
console.log('西蒙斯实战站位和镜像、接投、晃倒、收脚、近筐终结与读秒通过',
  {分球接稳:cases.length, 向前推进:cases.filter(r=>r.progress>.75).length});

// 按键由下一帧执行。沉底接招即将到期时，不把已经做不出来的勾手当成安全终结。
for (const left of [.002,.3]) {
  start(roster('robwilliams'),'auto',5302,11);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,shotClock:19,needClear:false,chk:null,intro:null,banner:null});
  const p=G.players[0], dt=1/60;
  G.players.forEach(q=>{q.hasBall=false;});
  Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(p);
  Object.assign(p,{x:0,y:A.HOOP.y-3.7,vx:0,vy:0,speed:0,face:Math.PI/2,prev:A.zeroInp(),cd:0,
    action:null,post:false,postFaceLock:true,postMove:{kind:'postdrop',t:G.time-game.K.poFollow+left,side:1}});
  const ready=A.postHookReady(p,G.time+dt), inputs=G.players.map(()=>A.zeroInp());
  Object.assign(inputs[0],{post:true,a1:true,plannedJumper:true});
  A.step(inputs,dt);
  assert(p.action?.type==='shot' && ready===!!p.action.V.hook && ready===(left>dt),p.action?.v);
}

function play(n) {
  const results = [];
  for (let i=0;i<n;i++) {
    const names = i%2 ? ['bensimmons','derozan','gobert','simons','giannis','shaq'] : roster('bensimmons');
    start(names,['auto','iso','pick','cut','paint'][i%5],1957+113*i,11);
    const row = {i,weak:0,late:0,jump:0,finish:0,pass:0,ben:0,step:0};
    let prevPass, prevShot;
    for (let f=0;f<30000 && G.phase!=='over';f++) {
      T3.tick(1/60,{});
      if (T.pass && T.pass!==prevPass) row.pass++;
      prevPass=T.pass;
      const s=G.ball.shot;
      if (!s || prevShot===s || !s.attempt) continue;
      prevShot=s;
      const p=G.players[s.shooter], a=s.attempt;
      if (a.type!=='shot' || a.V.hook) { row.finish++; continue; }
      row.jump++;
      if (a.v==='stepback') row.step++;
      if (p.id===0) row.ben++;
      if ((s.pts===3?p.r.three:p.r.mid)<.58) {
        if (G.shotClock<1) row.late++;
        else {
          console.error('弱项跳投', {i,f,key:names[p.id],move:a.v,dist:a.d0,pts:s.pts,clock:G.shotClock});
          row.weak++;
        }
      }
    }
    assert.equal(G.phase,'over');
    results.push({...row,score:G.score.join('-')});
  }
  console.table(results);
  assert(results.every(r=>r.weak===0),'样本中有低投射球员在非读秒时跳投');
  assert(results.some(r=>r.jump) && results.some(r=>r.finish) && results.some(r=>r.pass));
}
const opt = process.argv.indexOf('--games');
if (opt>=0) play(Number(process.argv[opt+1]));
T3.stop();
PH.manager.cancel();
