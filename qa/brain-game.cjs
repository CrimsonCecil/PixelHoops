// node qa/brain-game.cjs [--profile file]
// 在同一进程内反复开赛，核对开关、逐帧决策归属、换人与最终技术统计。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
const profile = process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);

function start(manager,brain) {
  T3.stop();
  assert(!T.brain);
  m.cancel();
  game.seed(seed=604434);
  assert(m.plan({core:-1,attack:'paint',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  PH.managerRotation.attach(bench,['nash','gobert']);
  const slots=['lebron','curry','jokic','kgeorge','jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,clock:24,replay:false,target:21,brain,slots},manager?bench:null);
  assert.equal(!!T.brain,brain!==false);
  assert.equal(!!T.manager,manager,'AI 的选择不改变经理人身份');
  return bench.rotation;
}
start(false,undefined);
start(false,false);
start(false,true);
start(true,undefined);
// 模拟前场板落地后保护球的时段。摘板保护已过，身体仍在恢复，原决策曾交替空按上篮和投篮。
start(true,true);
A.checkStep(2);
Object.assign(G,{intro:null,chk:null,phase:'live',off:0,time:45.283,needClear:false,shotClock:9});
const rebounder=G.players[2];
for(const p of G.players)p.hasBall=false;
Object.assign(rebounder,{x:1.41,y:12.965,z:0,vx:0,vy:0,action:null,cd:0,stun:0,hasBall:true,
  landT:G.time-.15,rebLandEnd:G.time-.05,recT:G.time+.24,prev:A.zeroInp()});
Object.assign(G.ball,{holder:2,state:'held',x:1.41,y:12.965,z:1});
assert(A.landLocked(rebounder));
assert(A.canFinish3(rebounder,A.finPlan(rebounder),'back'),'位置本身容许反篮');
const br=T.brain;
for(let i=0;i<8;i++){
  const inp=br.step(rebounder)[2];
  assert(!inp.a1&&!inp.a2&&!inp.a3,'落地恢复未结束，不能再空按');
  assert(!br.last[2].options.some(o=>!o.blocked&&['finish','shot','handle'].includes(o.kind)));
  if(T.pass)break;
  G.time+=1/60;
}
G.time+=.25;
assert(!A.landLocked(rebounder));
if(!T.pass){
  br.step(rebounder);
  assert(br.last[2].options.some(o=>o.kind==='finish'&&!o.blocked),'恢复后应重新开放终结');
}
const rotation=start(true,true), first=G.players[0], record=G.stats[0];
let calls=0, checks=0, passes=0, shots=0, sub=0, changed=0;
const step=T.brain.step, ai=A.aiInput;
A.aiInput=function(p,...args){
  assert(!(G.phase==='live' && p.hasBall && !p.action && G.ball.state==='held' && !G.needClear),
    '旧持球 AI 不应在实验决策之后重新选招');
  return ai.call(this,p,...args);
};
T.brain.step=h=>{
  assert.equal(++calls,1,'单帧重复决策');
  const team=G.off;
  const out=step(h);
  if(h){
    assert(T.brain.last?.[h.id]);
    if(!h.action&&A.landLocked(h))assert(!out[h.id].a1&&!out[h.id].a2&&!out[h.id].a3);
    const defenders=G.players.filter(p=>p.tm!==team);
    assert.equal(new Set(defenders.map(p=>p.opp)).size,3,'延误时也应保留三个独立对位');
    assert(defenders.every(p=>p.opp?.tm===team));
    assert(!(T.show && (T.cover || T.brain.coverage)),'挡拆轮转与弱侧补防不能争抢同一个人');
    checks++;
  }
  for(const p of G.players)assert.equal(!!out[p.id],p.tm===team);
  return out;
};
for(let f=0;f<72000 && G.phase!=='over';f++){
  const live=G.phase==='live', time=G.time, pass=T.pass;
  const h=live&&G.ball.state==='held'?G.players[G.ball.holder]:null;
  const clear=G.needClear;
  if(live){
    if(!sub && f>150){
      assert(rotation.request(0,'nash')&&rotation.request(2,'gobert'));
      sub++;
    } else if(sub===1 && !rotation.pending){
      assert.equal(G.players[0].arch.key,'nash');
      assert.equal(G.players[2].arch.key,'gobert');
      assert(rotation.request(1,first.arch.key));
      sub++;
    } else if(sub===2 && !rotation.pending){
      assert.equal(G.players[1],first);
      assert.equal(G.stats[1],record);
      assert.equal(first.id,1);
      sub++;
    }
    if(!changed && pass?.from.tm===0){
      const to=pass.to;
      assert(m.plan({attack:'paint',core:1,defense:'arc'}));
      assert.equal(T.pass,pass);
      assert.equal(T.pass.to,to);
      changed++;
    } else if(changed===1 && h?.tm===0 && ['shot','layup','dunk'].includes(h.action?.type)){
      const action=h.action, clock=G.shotClock;
      assert(m.plan({attack:'iso',core:0,defense:'rim'}));
      assert.equal(h.action,action);
      assert.equal(G.shotClock,clock);
      changed++;
    }
  }
  calls=0;
  const prev=G.players.map(p=>p.action);
  T3.tick(1/60,{});
  if(time===G.time)assert.equal(calls,0,'停帧不重新决策');
  else if(h&&!clear)assert.equal(calls,1,'正常半场持球必须有人决策');
  if(T.pass&&T.pass!==pass)passes++;
  for(const p of G.players){
    assert(Number.isFinite(p.x+p.y+p.z+p.stam));
    if(p.action!==prev[p.id] && ['shot','layup','dunk'].includes(p.action?.type)){
      assert(!clear,'清球前不能启动投篮');
      shots++;
    }
  }
}
assert.equal(G.phase,'over');
assert.equal(sub,3);
assert.equal(changed,2);
assert(checks&&passes&&shots);
const totals=[0,0];
for(const p of G.players)totals[p.tm]+=G.stats[p.id].pts||0;
for(const {stats} of rotation.extras())totals[0]+=stats.pts||0;
assert.deepEqual(totals,G.score);
console.log('经理人整场实战通过',{checks,passes,shots,totals});
start(true,false);
T3.stop();
