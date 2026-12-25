// 相同阵容与种子，比较战术产生的真实行为。不以某一场比分判断策略强弱。
// node qa/manager-gameplans.cjs [每套战术的比赛场数]
const assert = require('node:assert/strict');
global.window = global;
let seed=83;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
global.localStorage={getItem(){return global.saved||null;},setItem(k,v){global.saved=v;}};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {manager:m,game, T3:t}=PH, g=game.G;
m.get();
const team=['reggiemiller','jdub','mutombo'], rivals=m.stages[4].keys;
for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
const n=Number(process.argv[2]||6);
function sample(core,attack,defense) {
  const s={core,attack,defense,won:0,scored:0,allowed:0,screens:0,passes:0,shots:[0,0,0],receipts:[0,0,0]};
  for(let i=0;i<n;i++) {
    assert.ok(m.plan({core,attack,defense}));
    const {config,bench}=m.begin();
    seed=i+101;
    game.seed(seed);
    t.start({...config,replay:false,slots:team.concat(rivals).map(arch=>({arch,role:'cpu'}))},bench);
    let pick,pass,who;
    for(let f=0;f<60*900&&g.phase!=='over';f++) {
      t.tick(1/60,{});
      if(t.T.pick && pick!==t.T.pick && t.T.pick.s.tm===0) s.screens++;
      if(t.T.pass && pass!==t.T.pass && t.T.pass.from.tm===0) s.passes++;
      const h=t.holder();
      if (h && h!==who && h.tm===0) s.receipts[h.id]++;
      who=h;pick=t.T.pick;pass=t.T.pass;
    }
    assert.equal(g.phase,'over');
    s.won+=Number(g.winner===0);s.scored+=g.score[0];s.allowed+=g.score[1];
    s.shots.forEach((v,j)=>s.shots[j]+=g.stats[j].fga||0);
    t.stop();m.cancel();
  }
  console.log(JSON.stringify(s));
  return s;
}
const pick=sample(0,'pick','arc');
const iso=sample(0,'iso','arc');
const wing=sample(1,'iso','arc');
const cut=sample(1,'cut','rim');
if(n===6) {
  assert.ok(pick.screens>iso.screens);
  assert.ok(wing.receipts[1]>iso.receipts[1]);
  assert.ok(cut.passes>iso.passes);
}
