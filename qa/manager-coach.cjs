// node qa/manager-coach.cjs [--play]  直接走经理人创建、死球、换人和重新开球。
const assert = require('node:assert/strict');
global.window = global;
let seed = 97, saved;
Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
global.localStorage = {getItem:()=>saved || null, setItem:(_,v)=>{saved=v;}};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3',
  'manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:M, game, T3} = PH, {G} = game;
const home = ['curry','lebron','kessler'], away = M.stages[0].keys;
const base = {core:-1,attack:'auto',defense:'auto',switchRule:'auto',matchups:null};
for (let i=0;i<3;i++) assert.ok(M.choose(M.get().pack[0]));
const {config,bench} = M.begin(), {coach,foe} = bench;
PH.managerRotation.attach(bench,['giannis']);
const saveBefore = saved;
let events;
bench.onAdjustment = (sub,change) => { if (change) events.push(change); };
function start(plan={}, rivals=away) {
  T3.stop(); game.seed(seed=97); events=[];
  bench.plan = {...base,...plan};
  const slots = home.concat(rivals).map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench);
  assert.deepEqual(foe.plan,base);
  assert.equal(foe.starts,0);
  assert.equal(events.length,0);
}
function check(score,receiver=0) {
  G.score = score;
  G.h5.turnover(receiver,'换边',G.players[receiver ? 0 : 3]);
  assert.equal(G.phase,'check');
}
function valid(e, side) {
  assert.deepEqual(Object.keys(e).sort(),['detail','key','side','title']);
  assert.equal(e.side,side);
  assert.match(e.title,/^[\p{Script=Han}]{4,6}$/u);
  assert.ok(e.detail && !/undefined|null/.test(e.detail));
  assert.ok(G.players.some(p=>p.tm===side && p.arch.key===e.key));
}

start();
for (const side of [0,1]) {
  const manual = {...base,matchups:[0,2,1]};
  assert.equal(coach.event(side,base,{core:-1,attack:'auto',defense:'auto'}),null);
  assert.equal(coach.event(side,manual,M.copyPlan(manual)),null);
  for (const change of [{core:0},{core:2},{attack:'pick'},{attack:'iso'},{attack:'paint'},{attack:'cut'},
    {defense:'arc'},{defense:'rim'},{switchRule:'stay'},{switchRule:'switch'},manual]) {
    const plan = {...base,...change};
    valid(coach.event(side,base,plan),side);
    valid(coach.event(side,plan,base),side);
  }
  const multi = coach.event(side,base,{core:1,attack:'pick',defense:'rim',switchRule:'switch',matchups:[2,0,1]});
  valid(multi,side);
  assert.equal(multi.key,G.players[3*side+1].arch.key);
  assert.match(multi.detail,/挡拆.*护筐.*换防.*盯人/);
}
assert.equal(coach.event(0,base,{...base,matchups:[0,2,1]}).key,'lebron');

// 上场球员没投三分，刚下场的库里投进两记。换人的同一死球仍应紧盯外线。
start({attack:'pick'});
check([3,0]); check([6,0]);
assert.equal(events.length,0);
Object.assign(G.stats[0],{pts:6,fg:2,fga:2,tp:2,tpa:2});
assert.ok(bench.rotation.request(0,'giannis'));
check([6,2]);
assert.equal(G.players[0].arch.key,'giannis');
assert.equal(coach.event(0,base,{...base,core:0}).key,'giannis');
assert.equal(events.length,1);
assert.equal(foe.plan.defense,'arc');
assert.equal(foe.plan.switchRule,'stay');
assert.equal(T3.T.switchRule,'stay');
assert.equal(coach.respond(base,{...base,attack:'paint'}),null,'刚调整过，暂停不连发');
// 已补过防守，第二次调整让最近连进三球的内线发起。
Object.assign(G.stats[5],{pts:6,fg:3,fga:3,ina:3,inm:3});
check([8,4]); check([10,6]); assert.equal(events.length,1);
check([12,6],3);
assert.equal(foe.plan.attack,'paint');
assert.equal(foe.plan.core,2);
assert.equal(G.chk.o,5);
assert.ok(game.t5.checkStep(2));
assert.equal(G.ball.holder,5,'本次洗球已按对手新核心开球');
// 刚下场的三分不能被重复计算，新的篮下命中应改变防守。
Object.assign(G.stats[0],{pts:4,fg:2,fga:2,ina:2,inm:2});
check([14,6]); check([14,8]); check([16,8]);
assert.equal(foe.plan.defense,'rim');
assert.equal(events.length,3);
events.forEach(e=>valid(e,1));
assert.equal(coach.respond(base,{...base,attack:'iso'}),null);
assert.deepEqual(bench.plan,{...base,attack:'pick'});

// 暂停只允许一次有效回应，且占用同一场比赛的三次额度。
start();
assert.equal(coach.respond(base,{...base}),null);
assert.equal(coach.respond(base,{...base,core:1}),null);
bench.plan = {...base,attack:'iso',core:0};
const reply = coach.respond(base,bench.plan);
valid(reply,1);
assert.equal(foe.plan.defense,'arc');
assert.equal(coach.respond(bench.plan,{...base,attack:'paint'}),null);
check([4,2]); check([6,2]); check([9,2]);
assert.equal(events.length,0);
check([11,2]); assert.notEqual(foe.plan.attack,'auto');
Object.assign(G.stats[1],{ina:3,inm:3});
check([13,2]); check([15,2]); check([17,2]);
assert.equal(foe.plan.defense,'rim');
assert.equal(events.length,2);
Object.assign(G.stats[0],{tp:3,tpa:3});
for (let n=0;n<6;n++) check([20,19]);
assert.equal(events.length,2);
assert.equal(coach.respond(bench.plan,{...base,defense:'arc'}),null);

start();
valid(coach.respond(base,{...base,defense:'arc'}),1);
assert.equal(foe.plan.attack,'paint');
assert.ok([0,1,2].includes(foe.plan.core));
start({},M.stages[4].keys);
valid(coach.respond(base,{...base,attack:'pick'}),1);
assert.equal(foe.plan.switchRule,'switch','灵活的锋线可以逢挡换防');
start({},M.stages[3].keys);
check([0,2]); check([0,4]); check([0,6]);
assert.equal(foe.plan.attack,'cut','传球倾向高的持球手组织传切');
assert.equal(foe.plan.core,0);
assert.equal(events.length,1);
G.winner=1;
assert.equal(coach.respond(base,{...base,attack:'pick'}),null);
for (let i=0;i<5;i++) assert.equal(coach.counter(),null);
assert.equal(saved,saveBefore,'AI 不写入经理人存档');
console.log('PASS 双方招式、换人统计、洗球调整、即时回应、换防、核心、场次上限和重开隔离');

if (process.argv.includes('--play')) {
  const rivals = M.stages.concat(M.opponent({wins:Array(5)}));
  let count=0;
  rivals.forEach((r,i)=>{
    start({attack:['auto','paint','pick','cut','iso','auto'][i],defense:['auto','arc','rim'][i%3]},r.keys);
    game.seed(seed=429+i);
    for (let n=0;n<60*900 && G.phase!=='over';n++) T3.tick(1/60,{});
    assert.equal(G.phase,'over');
    assert.ok(events.length<=3);
    events.forEach(e=>valid(e,1));
    count+=events.length;
    console.log(r.name,G.score.join('-'),events.map(e=>e.detail).join(' / '));
  });
  assert.ok(count>=2*rivals.length,'正常实战平均每局至少两次调整');
}
T3.stop(); M.cancel();
