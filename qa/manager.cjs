// node qa/manager.cjs [--play]  模型与实战相互独立，无浏览器或线上写入。
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const store = new Map([['ph_street_circuit_v1','unchanged']]);
function load(seed) {
  const ctx = vm.createContext({ performance:{ now:()=>0 }, setTimeout(){}, localStorage:{
    getItem:k => store.get(k) || null, setItem:(k,v) => store.set(k,v)
  } });
  ctx.window = ctx;
  vm.runInContext('let seed = '+seed+'; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)',ctx);
  for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'),ctx,{filename:n});
  }
  ctx.PH.game.seed(seed);
  return ctx.PH;
}
const pick = (m,i) => assert.ok(m.choose(m.get().pack[i]));
function draft(m) {
  m.sync();
  for (const i of [1,0,2]) pick(m,i);
}
const { manager:m, game, T3 } = load(17), G = game.G;
draft(m);
assert.equal(m.get().team.length,3);
const roster=[...m.get().team];
const oldSave=JSON.parse(store.get(m.key));
delete oldSave.reserves;
delete oldSave.lives;
oldSave.losses=9;
delete oldSave.plan.matchups;
delete oldSave.plan.switchRule;
store.set(m.key,JSON.stringify(oldSave));
assert.ok(m.sync());
assert.deepEqual([...m.get().team],roster);
assert.equal(m.get().reserves.length,0);
assert.equal(m.get().losses,9);
assert.equal(m.get().lives,3,'旧战绩不追扣');
assert.equal(m.get().plan.matchups,null);
assert.equal(m.get().plan.switchRule,'auto');
for(const matchups of [[-1,0,2],[0,0,2],[2,1],['0',1,2],[2,1,0,3],{},Array(3)])
  assert.ok(!m.plan({...m.get().plan,matchups}));
assert.ok(!m.plan({...m.get().plan,switchRule:'bad'}));
assert.ok(!m.arrange([roster[0],roster[0],roster[1]],m.get().plan));
assert.ok(!m.arrange(roster,m.get().plan,['lebron']));
const marks=[2,0,1];
assert.ok(m.arrange(roster,{...m.get().plan,matchups:marks,switchRule:'stay'}));
marks.reverse();
assert.deepEqual([...m.get().plan.matchups],[2,0,1]);
assert.ok(m.plan({core:2,attack:'pick',defense:'arc'}));
const game1 = m.begin();
assert.ok(!m.begin());
assert.ok(!m.arrange([...roster].reverse(),m.get().plan));
T3.start(game1.config,game1.bench);
const settle=()=>{for(let i=0;i<150&&G.phase==='check';i++)T3.tick(1/60,{});};
settle();
assert.equal(G.ball.holder,2);
assert.ok(G.players.every(p=>p.ctrl==='cpu' && !p.ring));
const h=G.players[2], boosted=h.m3.P.pnr;
assert.ok(m.plan({core:2,attack:'auto',defense:'rim'}));
T3._qa.setMode(h,true);
assert.ok(boosted>h.m3.P.pnr);
assert.equal(T3.T.manager.plan.defense,'rim');
T3.stop();
assert.equal(T3.T.manager,null);
T3.start({...game1.config,manager:game1.bench,local:1,slots:game1.config.slots.map((s,i)=>({...s,role:i===1?'human':'cpu'}))});
assert.ok(!T3.T.manager);
assert.equal(G.players[1].ctrl,'p1');
settle();
assert.equal(G.ball.holder,1);
T3.stop();
assert.equal(m.finish(1,[15,21]).win,false);
assert.equal(m.get().wins.length,0);
assert.equal(m.get().lives,2);
assert.equal(m.get().losses,10);
const firstLoss=m.get().pack;
assert.equal(new Set([...firstLoss,...roster]).size,6);
assert.ok(firstLoss.every((k,i)=>[/后卫/,/前锋|得分后卫/,/中锋|大前锋/][i].test(game.ARCH[k].pos)));
assert.ok(!m.begin() && !m.finish(1,[15,21]));
assert.deepEqual([...load(7).manager.get().pack],[...firstLoss]);
assert.ok(m.choose(null));
let last=0;
for(let i=0;i<5;i++){
  const match=m.begin(), overall=m.average(match.other.keys);
  assert.ok(overall>last); last=overall;
  const r=m.finish(0,[21,15]);
  assert.equal(r.i,i); assert.equal(!!r.champion,i===4);
  assert.equal(m.get().lives,2);
  assert.ok(!m.finish(0,[21,15]));
  assert.ok(!m.begin());
  const {team,pack}=m.get(), before=[...team];
  assert.equal(new Set([...team,...pack]).size,6);
  assert.ok(pack.some(k=>game.ARCH[k].ovr>Math.min(...team.map(x=>game.ARCH[x].ovr))));
  if(i===0) assert.deepEqual([...load(45).manager.get().pack],[...pack]);
  assert.ok(!m.choose(pack[0],5));
  if (m.get().reserves.length<2) assert.ok(!m.choose(pack[0],4));
  else assert.ok(!m.choose(pack[0],'reserve'));
  assert.ok(!pack.some(k=>m.get().reserves.includes(k)));
  assert.ok(m.choose(i===1?null:pack[0],2));
  assert.equal(m.get().plan.core,-1);
  assert.equal(team.filter((k,j)=>k!==before[j]).length,i===1?0:1);
  assert.equal(m.get().reserves.length,i<2?1:2);
  if (i===0) {
    const backup=m.get().reserves[0], rotated=[...team];
    rotated[0]=backup;
    assert.ok(!m.arrange(rotated,m.get().plan,[backup]));
    assert.ok(m.arrange(rotated,m.get().plan,[team[0]]));
    assert.ok(m.arrange(team,m.get().plan,[backup]));
  }
  assert.ok(!m.choose(pack[1],0));
}
assert.ok(!m.begin()); assert.ok(m.begin(true));assert.ok(m.finish(0,[25,23]).exhibition);
assert.ok(!m.begin(true) && !load(32).manager.begin(true));
assert.equal(m.get().lives,2);
assert.equal(m.get().losses,10);
assert.equal(m.get().pack,null);
assert.equal(m.get().wins.length,5);
assert.ok(m.reset());assert.equal(m.get().draftBoost,0);draft(m);assert.ok(!m.begin(true));assert.ok(m.begin());assert.ok(load(32).manager.get());
const other=load(31).manager;
other.get();other.reset();
assert.ok(m.finish(0,[21,0]).conflict);
assert.equal(m.get().wins.length,0);
assert.equal(store.get('ph_street_circuit_v1'),'unchanged');
// 弃赛、过关、正常输球、第三败。每次只结算一次，刷新也不能绕过淘汰。
draft(m);
assert.ok(m.begin());assert.ok(m.finish(1,[8,2],true).forfeit);
assert.ok(m.choose(m.get().pack[0],'reserve'));assert.equal(m.get().lives,2);
assert.ok(m.begin());m.finish(0,[21,15]);assert.ok(m.choose(m.get().pack[1],'reserve'));
assert.equal(m.get().lives,2);assert.equal(m.get().wins.length,1);
assert.equal(m.begin().other.name,m.stages[1].name);
assert.equal(m.finish(1,[15,21]).lives,1);
assert.ok(m.choose(null));assert.equal(m.begin().other.name,m.stages[1].name);
assert.equal(m.finish(1,[1,2],true).lives,0);
assert.equal(m.get().losses,3);assert.equal(m.get().pack,null);
assert.ok(!m.begin() && !m.finish(1,[2,3]) && !load(10).manager.begin());
assert.ok(m.reset());assert.equal(m.get().lives,3);assert.equal(m.get().losses,0);
assert.equal(m.get().draftBoost,1);
assert.ok(m.reset());assert.equal(m.get().draftBoost,1);
for (let season=1;season<=3;season++) {
  const check=(target,range)=>assert.ok(m.get().pack.every(k=>Math.abs(game.ARCH[k].ovr-target)<=range));
  check(78+Math.min(2,season),2);
  draft(m);
  for (let loss=1;loss<=3;loss++) {
    assert.ok(m.begin()); m.finish(1,[14,21]);
    if (loss<3) { check(82+loss,1); assert.ok(m.choose(null)); }
  }
  assert.ok(m.reset());assert.equal(m.get().draftBoost,2);
}
console.log('PASS manager draft, isolation, tactics, loss, 5 persistent packs, replace/skip, championship, stale save');
if (process.argv.includes('--play')) {
  const {manager:M,game:g,T3:t}=load(+process.argv[3] || 76), state=g.G;
  draft(M);
  M.plan({core:0,attack:'pick',defense:'arc'});
  for(let n=0;n<40 && M.get().wins.length<5;n++) {
    const {config,bench,other}=M.begin();
    t.start({...config,replay:false,local:0},bench);
    for(let f=0;f<60*900 && state.phase!=='over';f++)t.tick(1/60,{});
    assert.equal(state.phase,'over');
    const result=M.finish(state.winner,state.score);
    console.log(other.name,M.average(result.team),M.average(other.keys),state.score.join('-'),result.team.join('/'),Math.round(state.time));
    t.stop();
    if (!M.get().lives) break;
    if(M.get().pack) {
      const {team,pack}=M.get();
      const worst=team.map(k=>g.ARCH[k].ovr).indexOf(Math.min(...team.map(k=>g.ARCH[k].ovr)));
      assert.ok(M.choose(pack[worst],worst));
    }
  }
  assert.ok(M.get().wins.length===5 || M.get().losses===3 && !M.get().lives);
}
