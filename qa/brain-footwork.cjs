// node qa/brain-footwork.cjs [--profile file]
// 真正经过经理人输入、短按、收球、脚步位移和球权结算。不会直接调用投篮或脚步技能。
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

function begin(keys, n) {
  T3.stop();
  m.cancel();
  game.seed(seed=n);
  assert(m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=keys.map(arch=>({arch,role:'cpu'}));
  T3.start({...config,clock:24,target:21,replay:false,brain:true,slots},bench);
  assert(T.brain && T.manager);
  assert.deepEqual(G.players.map(p=>p.arch.key),keys);
  game.seed(seed=n);
}

// 同一点位只换持球人，或只换防守落点。两名接应人各带一名防守。
function trial({arch='kobe', x=.53, y=1.38, vy=0, distance=4.85, clock=14, trap=false, onPump, onLand, onFrame}={}) {
  begin([arch,'robwilliams','strus','kgeorge','jjj','nurkic'],721);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null});
  const P=G.players, h=P[0], depth=A.HOOP.y-distance;
  const at=[[0,depth],[-5.6,9.1],[5.6,9.1],[x,depth+y,vy],[-5.12,9.6],trap?[-.7,depth+1.1]:[5.12,9.6]];
  const marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vy=0]=at[i], opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy,speed:Math.abs(vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3) marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,passCatchT:30,gaCatch:30,catchDribbled:false,gaUsed:false,gather:true,dribDead:false});
  for(const p of P){
    const gaze=p===h?A.HOOP:p.tm===0?h:p.opp;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(seed=721);
  const r={arch,x,y}, br=T.brain, step=br.step;
  let f=0, pivot;
  br.step=p=>{
    const input=step(p);
    if(p!==h) return input;
    const c=br.last[p.id], cmd=input[p.id];
    r.first??=c.kind;
    if(c.kind==='fake'){
      assert.equal(r.press,undefined,'同一次持球重复假投');
      assert(cmd.a1 && cmd.plannedJumper && cmd.plannedFake);
      r.press=f;
    }
    if(c.kind==='upstep'){
      assert(h.action?.type==='fake' && h.gather && A.canUpStep(h));
      assert(f-r.pump>=4,'不能把假投跳过');
      assert(cmd.a3 && cmd.plannedStep && !cmd.a1 && !cmd.a2);
      assert.equal(r.command,undefined,'同一次假投重复跨步');
      r.command=f;
      pivot={x:h.x,y:h.y};
    }
    if(h.action?.kind==='uu') assert(!cmd.a1 && !cmd.a2 && !cmd.a3,'跨步时不预按出手');
    if(r.land && !h.action) assert(!['move','handle','fake'].includes(c.kind),'跨步之后不再运球');
    return input;
  };
  for(;f<150 && G.phase==='live' && h.hasBall;f++){
    const prev=h.action;
    T3.tick(1/60,{});
    const a=h.action;
    if(onFrame) onFrame(P,f);
    if(a?.type==='fake'&&prev!==a){
      assert.equal(prev?.type,'shot');
      assert(!prev.released && !prev.jumped,'假投不消耗出手');
      assert.equal(G.stats[h.id].fga,0);
      r.pump=f;
    }
    if(a?.type==='fake' && onPump) onPump(P);
    if(a?.kind==='uu' && prev!==a){
      assert.equal(f,r.command);
      r.step=f;
      r.variant=a.mv;
      assert(h.dribDead,'接球后迈出上下步即已停球，不能因碰撞丢失约束');
    }
    if(prev?.kind==='uu' && prev!==a){
      r.land=f;
      r.dx=+(h.x-pivot.x).toFixed(2);
      r.dy=+(h.y-pivot.y).toFixed(2);
      r.stride=A.upStepSpan(h,prev.mv);
      r.span=Math.hypot(h.x-pivot.x,h.y-pivot.y);
      r.expected=A.upStepSpan(h,'uuLeft');
      if(onLand) onLand(h);
    }
    if(r.land && f>r.land && h.hasBall && !h.uuShot && !a){
      assert(h.gather && h.dribDead,'碰撞清空骗跳奖励后，仍须保留停球');
      if(!h.stun) r.recovered=f;
    }
    if((a?.type==='shot' || a?.type==='layup' && a.stepScoop) && a.released){r.release=f; r.finish=a.stepScoop?'stepScoop':'shot';}
    if(T.pass?.from===h)r.pass=f;
  }
  return r;
}

module.exports = {trial};
if (require.main !== module) return;

const site={x:.4,y:1.62};
const place=(P,i,x,y)=>Object.assign(P[i],{x:P[0].x+x,y:P[0].y+y,vx:0,vy:0});
const natural=trial(site);
// 初始站位完全相同。只在真实假投期间给防守人换侧，不替他起跳，也不指定进攻方向。
const left=trial({...site,onPump:P=>place(P,3,.6,1.42)});
const right=trial({...site,onPump:P=>place(P,3,-.6,1.42)});
assert(left.dx<0 && right.dx>0,'跨步方向必须随假投后的防守位置改变');
for(const r of [natural,left,right]){
  assert(r.press===0 && r.step>r.pump && r.land>r.step);
  assert(Math.abs(r.span-r.expected)<.1,'真实位置变化应符合球员步幅');
  assert(r.release>r.land || r.pass>r.land,'落脚以后应实际出手或传球');
}
// 假投起手前站位一致。只改防守人的实际位置，方向由大脑重新判断。
const back=trial({...site,onPump:P=>place(P,3,0,1.78)});
const forward=trial({...site,onPump:P=>place(P,3,1.20,.50)});
for(const [r,move,sign] of [[back,'uuBack',-1],[forward,'uuForward',1]]){
  assert.equal(r.variant,move);
  assert(r.dy*sign>1 && Math.abs(r.dx)<.1 && Math.abs(r.span-r.stride)<.1,'前后跨步必须沿篮筐轴线走完真实步幅');
  assert(r.press===0 && r.step>r.pump && r.land>r.step);
  assert(r.release>r.land || r.pass>r.land,'收稳后才投传');
}
for(const side of [-1,1]){
  const r=trial({...site,onPump:P=>place(P,3,side*.6,.8)});
  assert.equal(r.variant,'uuForward');
  assert(r.dx*side<-.6 && r.dy>Math.abs(r.dx) && Math.abs(r.span-r.stride)<.1,'斜前过肩，镜像换侧且不增加步幅');
  assert(r.release>r.land || r.pass>r.land);
}
const bump=trial({...site,onPump:P=>place(P,3,1.20,.50),onLand:h=>{h.stun=.18}});
assert(bump.recovered>bump.land && (bump.release>bump.recovered || bump.pass>bump.recovered),
  '硬直结束后重新读投传，不能恢复运球');
const cutOff=trial({...site,onPump:P=>{place(P,3,1.2,.5);place(P,4,0,2.25)}});
assert.notEqual(cutOff.variant,'uuForward','向筐落点有补位，不得穿人');
for(const arch of ['curry','gobert']){
  const r=trial({...site,arch});
  assert.notEqual(r.first,'fake','同点位的持球打法应有差异');
}
const open=trial({...site,y:4.5});
assert(open.first==='shot' && open.release>0 && !open.pump,'真空位直接出手');
assert.notEqual(trial({...site,clock:1.4}).first,'fake','读秒不拖延');
assert.notEqual(trial({...site,trap:true}).first,'fake','被夹击不主动合球');
for(const onPump of [P=>place(P,4,-.45,1.45), P=>place(P,3,0,4.2), P=>{ P[0].stun=.18; }]){
  const r=trial({...site,onPump});
  assert(r.pump>0 && r.command===undefined,'协防、退防或动作被打断后不能照预案跨步');
}
const usage=game.K.uuCpu;
game.K.uuCpu=0;
try { assert.equal(trial(site).command,undefined,'关闭脚步后不得偷偷触发'); }
finally { game.K.uuCpu=usage; }

// 完整 auto 比赛不摆站位、不叫战术、不替换决策，无论何时都统计真实动作而非候选次数。
function autoGame(n) {
  begin(['kobe','sga','curry','kawhi','luka','jokic'],n);
  let pumps=0, commands=0, steps=0, landed=0, plays=0, changes=0;
  const br=T.brain, step=br.step;
  br.step=p=>{
    const input=step(p);
    if(!p || !p.hasBall || T.pass)return input;
    const c=br.last[p.id], cmd=input[p.id];
    if(p.action?.kind==='uu') assert(!cmd.a3&&!cmd.a1&&!cmd.a2);
    if(p.uuShot && !p.action){
      assert(!['move','handle','fake'].includes(c.kind),'跨步落地不能再变向');
      if(c.kind==='wait') assert(cmd.plannedStep && !cmd.mx && !cmd.my,'空输入收脚，防止边线纠偏替人运球');
    }
    if(c.kind==='upstep') {
      assert(A.canUpStep(p)&&p.gather&&cmd.a3&&cmd.plannedStep);
      commands++;
    }
    if(c.kind==='handle')plays++;
    return input;
  };
  for(let f=0;f<72000&&G.phase!=='over';f++){
    const prev=G.players.map(p=>p.action);
    T3.tick(1/60,{});
    for(const p of G.players){
      const a=p.action, b=prev[p.id];
      if(a===b)continue;
      if(a?.type==='fake')pumps++;
      if(a?.type==='move' && a.kind!=='uu')changes++;
      if(a?.kind==='uu'){
        assert(b?.type==='fake' && !b.postFake && b.t>=.08);
        steps++;
      }
      if(b?.kind==='uu' && b.t>=b.T && p.hasBall && p.uuShot){
        assert(p.gather,'落脚收住球，不自动下球');
        landed++;
      }
    }
  }
  assert.equal(G.phase,'over');
  assert.equal(steps,commands,'每场上下步指令都应执行，不能被其他动作覆盖');
  assert(pumps>=steps && steps>=landed && plays>0 && changes>0,'每场都应实际运招，跨步次数不能超过假投次数');
  return {n,pumps,steps,landed,plays,changes,score:G.score.slice()};
}
// 洗球后首传的空间会改变整场攻防，原来的单场未必再出现跨步机会。
// 保留原种子，加入相邻三组不同的随机序列。每个合格样本都要在同一场内完成整套动作。
const games=[606814,606816,606818,606820].map(autoGame);
assert(games.filter(g=>g.steps>0 && g.landed>0 && g.plays>0 && g.changes>0).length>=2,
  '至少两场实战中应同时保留上下步、持球落地与变向');
console.log('经理人假投与上下步通过',{dx:[left.dx,right.dx],dy:[forward.dy,back.dy],games});
