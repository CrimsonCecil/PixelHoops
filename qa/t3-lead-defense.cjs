// node qa/t3-lead-defense.cjs [--profile file]
// 原版和大脑版共用持球领防。上一攻换边不应改变本攻的防守，新攻换向则必须有反应。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = global;
let random = 83;
Math.random = () => (random = (Math.imul(random,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
const profile = process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for (let i=0;i<3;i++) assert(m.choose(m.get().pack[0]));
const dt=1/60, tick=()=>T3.tick(dt,{});
const put=(p,x,y)=>Object.assign(p,{x,y,vx:0,vy:0,speed:0});
function release(h) {
  for(let i=0;i<160 && G.phase==='check';i++) tick();
  assert.equal(G.phase,'live');
  assert(h.hasBall);
  for(const [d,mark] of T.marks) {
    if(mark!==h || T.brain)
      assert.deepEqual([d.ai.hx,d.ai.hy],[mark.x,mark.y],'洗球结束时两翼和大脑领防人应看清各自对位');
  }
}
function start(brain,offense,defense,old,flight=false) {
  T3.stop();
  m.cancel();
  game.seed(random=148);
  assert(m.plan({core:1,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=['hart',offense,'porzingis','haliburton',defense,'zubac'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain,replay:false,clock:24,target:21},bench);
  assert.equal(!!T.brain,brain);
  const h=G.players[G.chk.o], d=G.players[G.chk.d];
  assert.equal(h.arch.key,offense);
  assert.equal(d.arch.key,defense);
  release(h);
  // 对应实录的底角站位。由实际防守输入形成跟踪点，不写目标或重置防守惯性。
  put(h,old*6.92,11.98);
  put(d,old*5.74,12.43);
  // 飞行时防守人也会观察自己对位。即使该球员尚未持过球，仍可能留下跟踪点。
  if(flight) {
    h.hasBall=false;
    Object.assign(G.ball,{state:'pass',holder:-1});
  }
  for(let i=0;i<(flight?18:50);i++) A.aiInput(d,dt,flight?undefined:{track:h});
  assert(d.ai.hx*old>(flight?2:6));
  return {d,h};
}
function check(brain,offense,defense,old,drive=0,flight=false) {
  const {d,h}=start(brain,offense,defense,old,flight);
  G.h5.turnover(0,'重新洗球',G.players[5]);
  assert.equal(G.chk.d,d.id);
  assert.equal(G.chk.o,h.id);
  release(h);
  game.seed(random=150);
  const rows=[], step=A.step;
  let input;
  // 两组自动实战外，另做固定左、右摇杆对照。只给持球人摇杆，领防和其他四人始终按比赛选招。
  A.step=function(o,...rest){
    if(drive) o[h.id]={...A.zeroInp(),mx:drive*.44,my:1,sprint:true};
    input=[o[d.id].mx,o[d.id].my];
    return step.call(this,o,...rest);
  };
  try {
    for(let i=0;i<(drive?13:48) && h.hasBall && G.phase==='live';i++) {
      tick();
      rows.push({x:d.x,y:d.y,hx:h.x,hy:h.y,tx:d.ai.hx,input,move:h.action?.mv||h.action?.type});
    }
  } finally { A.step=step; }
  assert(rows.length);
  assert(Math.abs(rows[0].input[0])<1e-6 && Math.abs(rows[0].tx)<1e-6,'弧顶对正，不追上一攻底角');
  return rows;
}
let trials=0;
for(const brain of [false,true]) {
  const reads=[];
  for(const [attack,mark] of [['kuminga','jalenslawson'],['jgreen','jalenslawson'],['lebron','jalenslawson'],
    ['kuminga','kawhi'],['kuminga','harden'],['kuminga','gobert']]) {
    const left=check(brain,attack,mark,-1),right=check(brain,attack,mark,1);
    assert.deepEqual(left,right,'上一攻同一对位在另一侧，本攻完整轨迹也应一致');
    const mirror=[-1,1].map(dir=>{
      const row=check(brain,attack,mark,-dir,dir).at(-1);
      assert(row.hx*dir>.2 && row.x*dir>.03 && row.tx*dir>.1,'真实横移后应追向持球侧');
      assert(Math.abs(row.x)<Math.abs(row.hx),'跟防仍有惯性');
      return row;
    });
    assert(Math.abs(mirror[0].x+mirror[1].x)<.01,'追防方向应能镜像');
    if(attack==='kuminga') reads.push(mirror[1].tx);
    trials+=4;
  }
  assert(Math.max(...reads)-Math.min(...reads)>.01,'保留防守球员反应差异');
  assert.deepEqual(check(brain,'kuminga','jalenslawson',-1,0,true),
    check(brain,'kuminga','jalenslawson',1,0,true),'洗球也须放下上次传球飞行时的旧跟踪点');
  trials+=2;
  // 非死球，同一对位时隔数秒才回到持球防守。重读站位，不重抽攻防倾向。
  for(const sign of [-1,1]) {
    const {h,d}=start(brain,'kuminga','jalenslawson',sign);
    const dm=d.ai.dm;
    G.time+=2.4;
    put(h,0,4.65);
    put(d,0,7);
    const o=A.aiInput(d,dt,{track:h});
    assert.equal(d.ai.dm,dm);
    assert(Math.abs(d.ai.hx)<1e-6 && Math.abs(o.mx)<1e-6,'隔了数秒的跟踪点不能当作当前持球位置');
    trials++;
  }
}
// 常规站位先读防。弧顶受压传到左翼时，盯人仍要留在接球侧。上一攻的位置只用真实防守输入形成，
// 不指定传球对象、进攻动作、球员倾向、回扑输入或出手结果。
function wing(receiver,defender,side,mode='neutral') {
  T3.stop(); m.cancel();
  game.seed(random=1);
  assert(m.plan({core:0,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=['hwilkele01',receiver,'duren','magicjohnson',defender,'shaq'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain:true,replay:false,clock:24,target:21},bench);
  const [h,q,,,d]=G.players;
  release(h);
  put(q,side*6.92,11.98);
  put(d,side*5.74,12.43);
  h.hasBall=false;
  Object.assign(G.ball,{state:'pass',holder:-1});
  for(let i=0;i<30;i++) A.aiInput(d,dt);
  assert(d.ai.hx*side>5);
  G.h5.turnover(0,'重新洗球',G.players[5]);
  release(h);
  assert.equal(d.opp,q);
  if(mode==='press') put(h.opp,h.x+.5,h.y+1);
  if(mode==='help') put(d,2.55,11.9); // 真正在另一侧协防，给接投留下窗口
  game.seed(random=22);
  const rows=[];
  const moves=[];
  let target,catchGap,first,shot,handlerMove=false,sent,held,lastMove;
  const until=mode==='neutral'?160:130; // 自己先运开再交球，需要跟到接应人接稳后的第一招。
  for(let i=0;i<until && G.phase==='live';i++) {
    tick();
    target??=T.pass?.to.id;
    if (T.pass?.from===h) sent??=i;
    if(target==null && h.hasBall && h.action?.type==='move'){
      handlerMove=true;
      if(h.action!==lastMove) moves.push([i,h.action.kind]);
      lastMove=h.action;
    }
    if(q.hasBall && held==null)
      held=T.lastPass?.from===h && T.lastPass?.to===q && T.lastPass.at===q.passCatchT;
    if(q.hasBall) catchGap??=Math.hypot(d.x-q.x,d.y-q.y);
    if(catchGap!=null && q.action) first??=q.action.type;
    if(G.lastShot?.who===q.id) shot??={at:i,cl:G.lastShot.cl,pts:G.lastShot.pts,made:G.lastShot.made};
    rows.push([d.x,d.y,d.vx,d.ai.hx,q.x,q.y,q.action?.type,G.ball.state,G.score[0]]);
  }
  return {target,catchGap,first,shot,handlerMove,rows,sent,held,moves};
}
for(const [receiver,defender] of [['edwards','jordan'],['kobe','jordan'],['edwards','kawhi'],['edwards','white']]) {
  const natural=wing(receiver,defender,-1);
  assert.deepEqual(natural,wing(receiver,defender,1),'原站位不受上一回合左右侧影响');
  assert(natural.sent!==0 && natural.handlerMove,'正常洗球先发起，不能直接横传给被盯防的左翼');
  if(receiver==='edwards' && defender==='jordan'){
    assert(natural.target===1 && natural.held);
    assert.equal(natural.first,'move');
  }
  const left=wing(receiver,defender,-1,'press'),right=wing(receiver,defender,1,'press');
  assert.deepEqual(left,right,'上一攻底角在左或右，不应改变本次侧翼跟人、接球和后续出手');
  assert(left.sent===0 && left.held,'主防贴身时首拍传出，左翼须实际接稳');
  assert(left.target===1 && left.catchGap<1.6,'洗球接传时防守人应守住左翼');
  trials+=4;
}
const open=wing('edwards','jordan',1,'help');
assert(open.catchGap>4 && open.first==='shot' && open.shot?.pts===3 && open.shot.cl==='空位',
  '真实协防失位仍允许接球直接投空位三分');
const regular=wing('hart','jordan',1);
assert(regular.sent!==0 && regular.moves.length>=2,'常规对位能继续运招，守方收缩后可再传');
const self=wing('hart','jordan',1,'press');
assert(self.target!==1 && self.handlerMove,'换成另一种打法，保留持球人自己运招发起的选择');
trials+=3;
console.log('3V3 洗球领防、重读、镜像与球员差异通过',{trials});
