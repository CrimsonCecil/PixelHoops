// node qa/manager-flow-test.cjs  真实洗球、AI 决策、掩护、交接和技术统计。
const assert = require('node:assert/strict');
global.window=global;
let seed=83, saved;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
global.localStorage={getItem:()=>saved??null,setItem:(k,v)=>{saved=v;}};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {game,T3,manager:m}=PH, {G}=game, {T}=T3;
for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
const tick=()=>T3.tick(1/60,{});
function begin(managed=true) {
  T3.stop(); m.cancel();
  assert.ok(m.plan({core:0,attack:'pick',defense:'auto'}));
  const {config,bench}=m.begin();
  game.seed(seed=1603);
  const slots=['shaq','curry','kawhi','jokic','kyrie','lebron'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},managed?bench:null);
  for(let i=0;i<120 && !T.handoff;i++) tick();
  return T.handoff;
}
const first=begin();
assert.ok(first?.side && first.h===G.players[0] && first.to!==first.h);
const {h,to}=first;
let set=false, roll=false, crossed=false;
for(let i=0;i<240 && G.phase==='live';i++) {
  tick();
  if(T.pick?.handoff) {
    assert.equal(T.pick.h,to);
    assert.equal(T.pick.s,h);
    if(T.pick.phase==='set') {
      assert.ok(h.screen3 && to.hasBall);
      if (!set) {
        const len=game.distHoop(h), hoop=game.t5.HOOP;
        const across=first.side*(to.vx*(hoop.y-h.y)-to.vy*(hoop.x-h.x))/len;
        assert(across>1,'球到手时仍在向另一肩跑，不能停在交球点等传球');
      }
      set=true;
    }
    if(T.pick.phase==='roll') {
      assert.ok(set && !h.screen3);
      roll=true;
    }
  }
  if(T.pass?.from===to && T.pass.to===h) {
    assert.ok(roll,'交接后先拆开，再传回顺下球员');
    crossed=true;
  }
}
assert.ok(set && roll && crossed);
assert.equal(G.stats[to.id].ast,1);
assert.equal(G.stats[h.id].alleyDunk,1);
for(const mode of ['deny','clock','clear','stalled','possession']) {
  const initial=begin();
  assert.ok(initial?.side);
  if(mode==='deny') Object.assign(G.players[4],initial.spot,{vx:0,vy:0});
  if(mode==='clock') G.shotClock=1.2;
  if(mode==='clear') G.needClear=true;
  if(mode==='stalled') initial.at=G.time-0.6;
  if(mode==='possession') G.h5.turnover(3,'换边',initial.h);
  tick();
  assert.notEqual(T.handoff,initial,mode+' 应取消交接');
  assert.ok(!T.pass?.route?.handoff);
  if(mode==='possession') assert.equal(T.lastExchange,null);
}
assert.ok(!begin(false)?.side);
assert.equal(T.manager,null);
console.log('PASS 高位交接、站定、顺下、回传空接和真实助攻，封线、停滞、读秒、清球、换边中止，普通模式隔离。');
