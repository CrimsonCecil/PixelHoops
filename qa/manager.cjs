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
  for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager']) {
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
assert.ok(m.plan({core:2,attack:'pick',defense:'arc'}));
const game1 = m.begin();
assert.ok(!m.begin());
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
assert.equal(m.get().pack,null);
assert.equal(m.get().wins.length,0);
let last=0;
for(let i=0;i<5;i++){
  const match=m.begin(), overall=m.average(match.other.keys);
  assert.ok(overall>last); last=overall;
  const r=m.finish(0,[21,15]);
  assert.equal(r.i,i);
  assert.ok(!m.finish(0,[21,15]));
  assert.ok(!m.begin());
  const {team,pack}=m.get(), before=[...team];
  assert.equal(new Set([...team,...pack]).size,6);
  assert.ok(pack.some(k=>game.ARCH[k].ovr>Math.min(...team.map(x=>game.ARCH[x].ovr))));
  if(i===0) assert.deepEqual([...load(45).manager.get().pack],[...pack]);
  assert.ok(!m.choose(pack[0],4));
  assert.ok(m.choose(i===1?null:pack[0],2));
  assert.equal(m.get().plan.core,-1);
  assert.equal(team.filter((k,j)=>k!==before[j]).length,i===1?0:1);
  assert.ok(!m.choose(pack[1],0));
}
assert.ok(m.begin());assert.ok(m.finish(0,[25,23]).exhibition);
assert.equal(m.get().pack,null);
assert.equal(m.get().wins.length,5);
assert.ok(m.begin());assert.ok(load(32).manager.get());
const other=load(31).manager;
other.get();other.reset();
assert.ok(m.finish(0,[21,0]).conflict);
assert.equal(m.get().wins.length,0);
assert.equal(store.get('ph_street_circuit_v1'),'unchanged');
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
    if(result.win) {
      const {team,pack}=M.get();
      const worst=team.map(k=>g.ARCH[k].ovr).indexOf(Math.min(...team.map(k=>g.ARCH[k].ovr)));
      assert.ok(M.choose(pack[worst],worst));
    }
  }
  assert.equal(M.get().wins.length,5);
}
