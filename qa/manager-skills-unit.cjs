// 经理人专属与实战引擎共用一份球员库，回归不接触实际档案。
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const store=new Map(),ctx=vm.createContext({performance:{now:()=>0},setTimeout(){},localStorage:{
  getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
}});
ctx.window=ctx;
vm.runInContext('let seed=17;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)',ctx);
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','tape','team3','managerskills','manager','managercoach','managerrotation'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'),ctx,{filename:n});
const {manager:m,managerSkills:S,T3:t,game}=ctx.PH,{G,ARCH,ROSTER}=game;
game.seed(7);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y);
const restore=r=>{store.set(m.key,JSON.stringify(r));m.sync()};
assert.equal(S.staff.length,24);
for(const field of ['name','skill']) assert.equal(new Set(S.staff.map(d=>d[field])).size,24);
const keys=new Set(S.staff.flatMap(d=>Object.keys(d.boost||{}).concat(d.key||[])));
// 进场时 ptype.js、game.js 会缓存打法和徽章档位，只排除这两个非属性字段。
const snapshot=()=>JSON.stringify(ARCH,(k,v)=>k==='ptype'||k==='_bt'?undefined:v);
const original=snapshot();
for(const k of ROSTER) for(const key of keys) assert.ok(Number.isFinite(ARCH[k][key]),k+' '+key);
const seen=new Set();
for(let i=0;i<1000;i++){
  const team=[0,1,2].map(j=>ROSTER[(i*7+j*17)%ROSTER.length]);
  const pack=S.draw(team).map(S.get);
  assert.equal(new Set(pack).size,3);
  const suitable=S.staff.filter(d=>d.key).map(d=>S.fit(d,team).value).sort((a,b)=>b-a)[3];
  assert.ok(S.fit(pack[0],team).value>=suitable);
  assert.ok(pack[1].ovr>=80 && !pack[0].flavor && !pack[1].flavor);
  for(const d of pack) seen.add(d.id);
}
assert.equal(seen.size,24);
for(let i=0;i<3;i++){
  assert.ok(!m.get().coachPack);
  assert.ok(m.choose(m.get().pack[0]));
}
const first=m.get().coachPack;
assert.equal(first.length,3);assert.equal(m.begin(),null);
assert.ok(!m.hire(S.staff.find(d=>!first.includes(d.id)).id));
assert.ok(!m.plan(m.get().plan));assert.ok(!m.arrange(m.get().team,m.get().plan));
store.set(m.key,JSON.stringify({...m.get(),coachId:first[1],coachPack:undefined}));
assert.ok(!m.hire(first[0]));assert.equal(m.get().coachId,first[1]);
assert.ok(m.reset());
const base={...m.get(),team:['curry','giannis','sengun'],reserves:['naw','yao'],pack:null,losses:3};
// 旧档还在领取奖励时不抢先遮住补强页，确认领取后再补签。
const reward=m.get().pack.filter(k=>!base.team.includes(k)&&!base.reserves.includes(k));
for(const k of ROSTER){
  if(reward.length===3) break;
  if(!base.team.includes(k)&&!base.reserves.includes(k)&&!reward.includes(k)) reward.push(k);
}
restore({...base,pack:reward,wins:[{team:base.team,score:[21,14]}]});
assert.equal(m.get().coachPack,undefined);
assert.ok(m.choose(reward[0],0));assert.equal(m.get().team[0],reward[0]);
assert.equal(m.get().coachPack.length,3);assert.equal(m.get().wins.length,1);
restore({...base,coachPack:[3,3,-1]});
assert.equal(new Set(m.get().coachPack).size,3);
assert.ok(m.hire(m.get().coachPack[1]));assert.equal(m.get().losses,3);
const triggers={
  miss:()=>{G.stats[1].fga=1},assist:()=>{G.stats[1].ast=2},triple:()=>{G.stats[1].tp=1},steal:()=>{G.stats[1].stl=1},
  behind:()=>{G.score[1]=3},half:()=>{G.score[0]=10},score:()=>{G.score[0]=2},final:()=>{G.score[1]=15}
};
let normalDrain;
for(const d of S.staff){
  restore({...base,coachId:d.id,coachPack:[0,1,2]});
  const {bench,config}=m.begin(),r=bench.rotation,s=bench.signature;
  assert.equal(s.info,d);
  let messages=0;s.notify=()=>messages++;
  t.start({...config,replay:false,local:0},bench);
  assert.equal(s.active,!d.condition);
  const trip={total:2},tryFoul=(tm,roll)=>s.onTrip({tm},trip,()=>roll);
  tryFoul(0,0);tryFoul(1,.25);
  assert.equal(trip.total,2);
  tryFoul(1,.24);tryFoul(1,0);
  assert.equal(trip.total,d.technical?3:2);
  assert.equal(s.technical,!!d.technical);
  if(d.technical) {
    t.start({...config,replay:false,local:0},bench);
    assert.equal(s.technical,false);
  }
  const [p,,,rival]=G.players;
  p.sk.cd=rival.sk.cd=3;
  G.phase='live';G.ball.state='held';r.tick(1);
  assert.equal(s.active,!d.condition);
  if(!d.id) normalDrain=100-r.energy(p);
  close(100-r.energy(p),normalDrain*(1-(d.saving||0)));
  close(p.sk.cd,3-(d.cooldown||0));close(rival.sk.cd,3);
  if(d.condition==='miss'){
    G.ball.state='shot';G.stats[1].fga=1;r.tick(.1);assert.ok(!s.active);
    G.ball.state='held';G.stats[1].fg=1;r.tick(.1);assert.ok(!s.active);
    G.stats[1].fg=0;
  }
  if(d.condition==='assist'){
    G.stats[0].ast=1;r.tick(.1);assert.ok(!s.active);
    assert.ok(r.request(0,'naw'));r.check();
    G.stats[1].ast=1;
  } else if(d.condition) triggers[d.condition]();
  if(d.condition==='triple'){p.rBase=p.r;p.r={...p.r}}
  p.stam=10;
  G.phase='check';r.tick(.01);assert.equal(s.active,!d.condition);
  G.phase='live';r.tick(.01);r.tick(.01);
  assert.ok(s.active,d.name);assert.equal(messages,d.redraw?0:1);
  if(d.refill){
    assert.ok(r.energy(p)>99.98 && p.stam>99.98 && r.energy(rival)<99.98);
    p.stam=10;r.tick(.01);assert.equal(p.stam,10);
  }
  function ratings(){
    for(const q of G.players) for(const key of keys) {
      const n=q.arch[key],v=q.tm===0&&d.boost?.[key];
      close(q.r[key],v?Math.max(n,Math.min(.99,n+v/99)):n);
    }
  }
  ratings();
  if(d.condition==='triple'){
    close(p.r.three,p.rBase.three);close(p.r.spdB,p.rBase.spdB);
    p.r=p.rBase;p.rBase=null;
  }
  if(d.condition==='assist'){assert.ok(r.request(0,'curry'));r.check();ratings()}
  assert.ok(r.request(0,'naw'));r.check();ratings();r.tick(.01);
  assert.ok(r.request(0,'curry'));r.check();ratings();
  assert.equal(messages,d.redraw?0:1);
  t.stop();
  t.start({...config,replay:false,local:0});
  assert.equal(t.T.manager,null);
  for(const q of G.players) for(const key of keys) close(q.r[key],q.arch[key]);
  t.stop();
  assert.ok(m.finish(1,[15,21]));
  assert.equal(m.get().lives,2);
  assert.equal(m.get().pack.length,3);
  assert.equal(m.redraw(),!!d.redraw);
  assert.equal(m.redraw(),false);
  assert.ok(m.choose(null));
  assert.equal(m.get().coachId,d.id);assert.ok(!m.get().coachPack);
  assert.ok(m.begin());m.finish(0,[21,18]);
  for(let j=0;j<(d.redraw?5:1);j++){
    const before=m.get().pack;
    assert.equal(m.redraw(),!!d.redraw);
    if(d.redraw) assert.ok(m.get().pack.every(k=>!before.includes(k)&&ROSTER.includes(k)));
    assert.equal(m.redraw(),false);
    assert.ok(m.choose(null));assert.equal(m.get().coachId,d.id);
    assert.ok(m.begin(j===4));m.finish(0,[21,18]);
  }
  assert.ok(m.reset());assert.ok(!m.get().coachPack&&m.get().coachId===undefined);
}
assert.ok(snapshot()===original,'球员库受到跨局修改');
console.log('通过 1000 次阵容抽签、24 人逐项触发、替补、重赛、重抽、旧档和模式隔离');
