// node qa/manager-attack-policy.cjs [调参快照]
// 开场分工由真实洗球、暂停和接球触发。末尾的弱侧接应测试从还原的受困站位开始。
const assert=require('node:assert/strict');
global.window=global;
let seed=83;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {game,T3,manager:m}=PH,{G,t5:A}=game,{T}=T3;
if(process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
for(let i=0;i<3;i++) assert(m.choose(m.get().pack[0]));
const rival=['giddey','cwilson','jalensmith'];
const start=(team,plan,managed=true)=>{
  T3.stop();m.cancel();assert(m.plan(plan));
  const {config,bench}=m.begin();
  game.seed(++seed);
  T3.start({...config,slots:team.concat(rival).map(arch=>({arch,role:'cpu'})),replay:false},managed?bench:null);
  return bench;
};
const seal=()=>G.players.filter(q=>q.tm===0 && q.m3?.m==='seal').map(q=>q.id);
const home=['holiday','strus','robwilliams'];
const paint={core:0,attack:'paint',defense:'auto'};
for(const [team,expected] of [[home,2], [['holiday','shaq','strus'],1], [['holiday','robwilliams','jgreen'],1]]) {
  assert.equal(m.paintTarget(team,0),expected);
  for(let i=0;i<12;i++) {
    const b=start(team,{...paint,attack:'auto'});
    assert.equal(b.target(0),expected);
    // 底层尚在洗球，可以改打法，不能让同一回合重新计一次开球。
    const starts=b.starts;
    assert(m.plan(paint));
    assert.deepEqual(seal(),[expected]);
    assert.equal(G.players[expected].m3.P.seal,1);
    assert.equal(b.starts,starts);
    const modes=G.players.map(p=>p.m3);
    assert(m.plan({...paint,defense:'rim'}));
    G.players.forEach((p,j)=>assert.equal(p.m3,modes[j],'改防守不重抽进攻'));
    assert(m.plan({...paint,core:expected}));
    assert.notEqual(b.target(0),expected,'明确发起人不同时当接应人');
    assert.deepEqual(seal(),b.target(0)===0?[]:[b.target(0)]);
    assert(m.plan(paint));
    assert.deepEqual(seal(),[expected]);
  }
}
// 同一阵容，发起人优先拿球，拉开单打才额外偏向自己终结。两队按队内位置对称。
const b=start(home,paint);
for(const [bench,id] of [[b,0],[b.foe,3]]) {
  bench.plan={...paint};
  const c={kind:'shot',value:1};
  bench.weigh(G.players[id],c);
  assert.equal(c.value,1);
  bench.plan={...paint,attack:'iso'};
  bench.weigh(G.players[id],c);
  assert(c.value>1);
}
// 打真实回合，检查动作归属、暂停与在途战术切换。只观察手里确实有球的帧。
let touches=0,passes=0,shots=0;
const old=A.aiInput;
A.aiInput=(p,...args)=>{
  assert(!(p.hasBall && !p.action && G.phase==='live' && G.ball.state==='held'),
    '空闲持球人不得交回单打 AI 进行第二次决策');
  return old(p,...args);
};
try {
  for(const managed of [true,false]) {
    start(home,{...paint,attack:'auto'},managed);
    let changed=false, flying=false, received=false;
    for(let i=0;i<60*100 && G.phase!=='over';i++) {
      T3.tick(1/60,{});
      const h=T3.holder();
      if(G.phase!=='live') continue;
      if(managed && !flying && T.pass?.from?.tm===0 && T.pass.to) {
        flying=true;
        assert(m.plan(paint));
      }
      if(!h || G.needClear) continue;
      if(managed && h.tm===0 && !changed && h.ai.ballRead?.attack) {
        const state=h.ai.ballRead.attack;
        assert(m.plan({...paint,attack:'cut'}));
        assert.equal(h.ai.ballRead.attack,state,'换战术不延长原持球人的试探时间');
        changed=true;
      }
      if(managed && flying && h.tm===0 && T.lastPass?.to===h) {
        assert.deepEqual(seal(),h.id===2?[]:[2]);
        received=true;
      }
      if(h.ai.ballRead?.attack) touches++;
      if(received && i>1200) break;
    }
    if(managed) assert(changed && flying && received,'真实传球途中改打法，接球后重新分配另一人任务');
    shots+=G.stats.reduce((n,x)=>n+x.fga,0);
    passes+=Number(!!received);
  }
} finally { A.aiInput=old;T3.stop();m.cancel(); }
assert(touches>300 && passes && shots);
console.log('PASS 36 次真实分工、洗球/活球/传球中调整、两队发起和出手权重、普通与经理人持球决策归属',touches,shots);

// 18 比 19，强侧受阻、弱侧队友距持球人超过 10 米。用真实接球检查上提是否形成出口。
function weakSide(gameSeed=6321683){
 const keys=['morant','gobert','nurkic','holiday','giannis','wemby'];
 const at=[[-6.992,11.883],[5.94,7.281],[3.394,9.122],[-4.601,11.976],[4.94,7.781],[5.54,8.481]];
 T3.stop();m.cancel();game.seed(gameSeed);m.plan({core:0,attack:'paint',defense:'auto'});const {config,bench}=m.begin();
 T3.start({...config,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
 A.checkStep(2);Object.assign(G,{time:30,phase:'live',off:0,score:[18,19],shotClock:22.383,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
 const M=G.players,h=M[1],marks=new Map();
 M.forEach((p,j)=>{const [x,y]=at[j];Object.assign(p,{x,y,vx:0,vy:0,speed:0,stam:80,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,opp:M[(j+3)%6]});if(j>=3)marks.set(p,p.opp)});
 Object.assign(M[3],{vx:-1.543,vy:-1.17,speed:Math.hypot(1.543,1.17)});
 Object.assign(M[2],{vx:.697,vy:3.544,speed:Math.hypot(.697,3.544)});
 M.forEach((p,j)=>{p.stam=[80.464,80.692,75.004,81.18,78.115,80.892][j];p.face=[-.11351,2.5639,.70214,4.03811,-1.22856,-.67506][j]});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:25.9,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null});
 Object.assign(h,{gotT:25.9,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
 for(let j=0;j<3;j++){const on=j===1,mode=['spot','post','seal'][j]; M[j].m3={m:mode,on,at:30,leg:0,legAt:0,corner:false};M[j][on?'m3on':'m3off']=mode}
 // 从推进受阻 4.1 秒这一拍继续，队友是否上提、传球能否接稳都交给实际比赛。
 h.ai.ballRead={at:h.gotT,since:h.gotT,attack:{start:h.gotT,progress:h.gotT,depth:game.distHoop(h),moves:0}};
 let lift=0;
 for(let t=1;t<=720&&G.phase==='live';t++){
  T3.tick(1/60,{});
  if(!lift&&h.ai.ballRead?.attack?.lift)lift=t;
  if(!h.hasBall){
   const q=T.pass?.to,pos=[M[0].x,M[0].y].map(v=>+v.toFixed(2));
   for(let i=0;i<120&&T.pass&&G.phase==='live';i++)T3.tick(1/60,{});
   return {gameSeed,lift,t,pos,to:q?.id,caught:q?.hasBall};
  }
 }
 return {gameSeed,lift,t:720}
}
const reset=weakSide();
assert(reset.lift>0 && reset.lift<6 && reset.pos[1]<11.8 && reset.t<=110 && reset.to===0 && reset.caught,JSON.stringify(reset));
console.log('PASS 弱侧上提，安全接应',reset);
