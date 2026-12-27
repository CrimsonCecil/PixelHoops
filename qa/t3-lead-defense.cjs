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
console.log('3V3 洗球领防、重读、镜像与球员差异通过',{trials});
