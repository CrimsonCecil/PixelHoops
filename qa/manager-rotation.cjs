// node qa/manager-rotation.cjs — 实际 3V3 引擎，内存档；不连接线上。
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const dt = 1 / 60;
const args = process.argv.slice(2), profile = args.indexOf('--profile');
const tune = profile < 0 ? null : JSON.parse(fs.readFileSync(args.splice(profile,2)[1], 'utf8'));
function match(seed, count) {
  const store = new Map();
  const ctx = vm.createContext({performance:{now:()=>0}, setTimeout(){}, localStorage:{
    getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v)
  }});
  ctx.window = ctx;
  vm.runInContext('let seed = '+seed+'; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)', ctx);
  for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game',
    'b5','tape','team3','managerrotation','managercoach','manager']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'),ctx,{filename:n});
  }
  const {game, T3:t, manager:m} = ctx.PH;
  if (tune) ctx.PH.TUNE.load(tune);
  game.seed(seed);
  m.sync();
  for (const i of [1,0,2]) assert.ok(m.choose(m.get().pack[i]));
  for (let i=0;i<count;i++) {
    assert.ok(m.begin());
    assert.ok(m.finish(0,[21,13]).win);
    assert.ok(m.choose(m.get().pack[i],'reserve'));
  }
  assert.ok(m.plan({core:0,attack:'pick',defense:'arc'}));
  const {config,bench} = m.begin(), r = bench.rotation;
  assert.equal(r.reserves.length,count);
  const start = () => t.start({...config,replay:count===2,local:0},bench);
  start();
  return {game,G:game.G,t,m,config,bench,r,start};
}
function checkLineup(game,t) {
  const {G} = game;
  assert.equal(G.players.length,6);
  assert.equal(new Set(G.players).size,6);
  assert.equal(new Set(G.stats).size,6);
  for (const [i,p] of G.players.entries()) {
    assert.equal(p.id,i);
    assert.equal(p.tm,Math.floor(i/3));
    assert.equal(p.ctrl,'cpu');
    assert.equal(p.ring,false);
    assert.equal(p.h,game.ARCH[p.arch.key].h);
    assert.equal(p.col.jerseyNo,p.arch.num == null ? null : String(p.arch.num));
    assert.ok(p.tendency && Number.isFinite(p.x+p.y+p.z+p.stam));
    assert.ok(G.players.includes(p.opp) && p.opp.tm!==p.tm);
  }
  assert.equal(G.players.filter(p=>p.hasBall).length,0);
  assert.equal(G.ball.holder,-1);
  assert.equal(G.players[G.chk.o].tm,G.off);
  assert.equal(G.players[G.chk.d].tm,1-G.off);
  for (const [d,o] of t.T.marks) assert.ok(G.players.includes(d) && G.players.includes(o));
}
function scenarios() {
  const {game,G,t,r,config,start} = match(175,2), [a,b] = r.reserves;
  const first = G.players[0], key = first.arch.key, stats = G.stats[0], jersey = first.col;
  assert.ok(!r.request(3,a) && !r.request(-1,a) && !r.request(1.5,a) && !r.request(0,key));
  assert.ok(r.request(1,b));
  assert.ok(!r.request(1,a) && !r.request(0,b));
  assert.ok(r.request(0,a) && r.request(0,null));
  assert.deepEqual(Array.from(r.pending,s=>[s.slot,s.key]),[[1,b]]);
  assert.ok(r.request(2,a) && r.request(null,null));
  assert.equal(r.pending,null);
  r.tick(5);
  assert.equal(r.energy(key),100);
  G.phase='live';
  r.tick(35);
  assert.ok(G.players.every(p=>r.energy(p)<100 && p.stam===r.cap(p)));
  const before = r.energy(key);
  Object.assign(stats,{pts:8,fg:3,reb:2,ast:3});
  G.streak[0] = 3; G.hz[0].z = 2; G.learn[0] = {fake:1}; G.scout[0].n = 2; first.attackTrend = -.72;
  G.spops.push({pid:0},{pid:4}); G.bpops.push({pid:0}); G.floats.push({pid:0});
  G.fx.actionZoom = [{id:0},{id:1}]; G.lastShot = {who:0};
  first.stam = 4; first.ghosts = [{t:0}]; first.anim = 'dunk'; first.sq = 1.4;
  assert.ok(r.request(0,a));
  assert.equal(G.players[0],first);
  G.h5.oob(0);
  assert.equal(G.phase,'check');
  checkLineup(game,t);
  assert.equal(G.players[0].arch.key,a);
  assert.equal(r.extras()[0].stats,stats);
  assert.equal(r.extras()[0].arch,key);
  assert.equal(r.extras()[0].stats.tov,1);
  assert.equal(G.stats[0].reb,0);
  assert.equal(G.streak[0],0);
  assert.equal(G.learn[0],undefined);
  assert.equal(G.players[0].attackTrend, undefined, "上场者不继承前一位的投突倾向");
  assert.equal(G.hz[0].z,undefined);
  assert.equal(G.scout[0].n,undefined);
  assert.equal(G.spops.length,1);
  assert.equal(G.spops[0].pid,4);
  assert.equal(G.bpops.length+G.floats.length,0);
  assert.equal(G.lastShot,null);
  assert.equal(G.fx.actionZoom[0].id,1);
  assert.equal(r.energy(key),before);
  G.phase='live'; r.tick(5);
  assert.ok(r.energy(key)>before && r.energy(key)<100);
  assert.ok(first.stam>4 && first.stam<=r.cap(first));
  assert.ok(r.request(2,key));
  G.h5.oob(4);
  checkLineup(game,t);
  assert.equal(G.players[2],first);
  assert.notEqual(first.col,jersey);
  assert.equal(first.ghosts.length,0);
  assert.equal(first.anim,'idle');
  assert.equal(first.sq,1);
  assert.equal(G.stats[2],stats);
  assert.equal(G.stats[2].pts,8);
  assert.equal(G.stats[2].reb,2);
  assert.equal(G.stats[2].ast,3);
  assert.equal(G.streak[2],3);
  assert.equal(G.hz[2].z,2);
  assert.equal(G.learn[2].fake,1);
  assert.equal(G.players[2].attackTrend, -.72, "换位置回场仍保留本人被观察到的打法");
  assert.equal(G.scout[2].n,2);
  assert.ok(r.request(0,b));
  G.phase='live';
  for (let sec=0;sec<660;sec++) r.tick(1);
  assert.ok(G.players.every(p=>r.energy(p)>0 && r.energy(p)<30));
  r.tick(1000);
  assert.ok(G.players.every(p=>r.energy(p)===0 && r.cap(p)>=45));
  start();
  assert.deepEqual([...r.reserves],[a,b]);
  assert.ok(G.players.every(p=>p.attackTrend==null), "下一场不沿用上场的判断");
  assert.equal(r.pending,null);
  assert.equal(r.extras().length,0);
  assert.ok(G.players.every((p,i)=>r.energy(p)===100 && p.stam===100 && p.arch.key===config.slots[i].arch && !G.stats[i].pts));
  config.slots[3].arch = key;
  start();
  G.phase='live';
  G.players[3].speed=7;
  r.tick(20);
  assert.equal(r.energy(key),r.energy(G.players[0]));
  assert.ok(r.energy(G.players[3])<r.energy(key));
  t.stop();
  t.start(config);
  assert.ok(!r.request(1,a));
  assert.equal(t.T.manager,null);
  t.stop();
}
function doubleChange() {
  const {game,G,t,r,bench}=match(175,2), [a,b]=r.reserves;
  const [left,mid,right]=G.players, [s0,,s2]=G.stats, events=[];
  bench.onAdjustment = subs => { if (subs) events.push(Array.from(subs,s=>[s.slot,s.key,s.out])); };
  G.phase='live'; r.tick(30);
  const before=r.energy(left);
  s0.pts=6; s2.ast=3;
  const l=left.arch.key, h=right.arch.key;
  assert.ok(r.request(0,b) && r.request(2,a));
  assert.equal(G.players[0],left);
  assert.equal(G.players[2],right);
  G.h5.oob(0);
  checkLineup(game,t);
  assert.deepEqual(events,[[[0,b,l],[2,a,h]]]);
  assert.equal(r.pending,null);
  assert.deepEqual(Array.from(G.players.slice(0,3),p=>p.arch.key),[b,mid.arch.key,a]);
  assert.deepEqual([...r.reserves],[h,l]);
  assert.equal(r.extras().find(row=>row.arch===l).stats,s0);
  assert.equal(r.extras().find(row=>row.arch===h).stats,s2);
  G.phase='live'; r.tick(5);
  assert.ok(r.energy(l)>before && r.energy(h)>before);
  assert.ok(r.request(0,h) && r.request(2,l));
  G.h5.oob(4);
  checkLineup(game,t);
  assert.equal(events.length,2);
  assert.equal(G.players[0],right);
  assert.equal(G.players[1],mid);
  assert.equal(G.players[2],left);
  assert.equal(G.stats[0],s2);
  assert.equal(G.stats[2],s0);
  assert.equal(s0.pts,6);
  assert.equal(s2.ast,3);
  t.stop();
}
function play(seed,count) {
  const {G,t,game,m,r,bench} = match(seed,count);
  const original = [...m.get().team,...m.get().reserves];
  const tracked = new Map(), swaps = [];
  bench.onAdjustment = sub => { if (sub) swaps.push(...sub); };
  let checks = 0, maxReplay = 0;
  for (let frame=0;frame<60*900 && G.phase!=='over';frame++) {
    if (G.phase==='live' && !G.replay && count && !r.pending && swaps.length<8) {
      const i = swaps.length;
      assert.ok(r.request(i%3,r.reserves[i%count]));
    }
    const n = swaps.length;
    t.tick(dt,{});
    maxReplay = Math.max(maxReplay,G.replay?.fr?.length || 0);
    if (n!==swaps.length) {
      assert.equal(G.phase,'check');
      checkLineup(game,t);
      assert.equal(G.players[swaps[n].slot].arch.key,swaps[n].key);
      assert.ok(r.reserves.includes(swaps[n].out));
      checks++;
    }
    if (frame%30===0 || n!==swaps.length || G.phase==='over') {
      const roster = [...G.players.slice(0,3).map(p=>p.arch.key), ...r.reserves];
      assert.deepEqual(roster.sort(),original.slice().sort());
      const home = G.players.slice(0,3).map(p=>({arch:p.arch.key,stats:G.stats[p.id]})).concat(r.extras());
      assert.equal(new Set(home.map(row=>row.arch)).size,home.length);
      for (const {arch,stats} of home) {
        if (tracked.has(arch)) assert.equal(tracked.get(arch),stats);
        tracked.set(arch,stats);
      }
      for (const p of G.players) {
        assert.ok(p.stam<=r.cap(p)+1e-6 && r.energy(p)>=0 && r.energy(p)<=100,
          [frame,G.phase,G.replay?.i,p.arch.key,p.stam,r.cap(p),r.energy(p)].join('/'));
        assert.ok(Number.isFinite(p.x+p.y+p.z));
      }
      if (G.phase==='over') {
        const points = rows=>rows.reduce((n,s)=>n+(s.pts||0),0);
        assert.equal(points(home.map(h=>h.stats)),G.score[0]);
        assert.equal(points(G.stats.slice(3)),G.score[1]);
      }
    }
  }
  assert.equal(G.phase,'over');
  assert.equal(checks,count ? 8 : 0);
  assert.equal(tracked.size,3+count);
  assert.ok(!r.request(0,r.reserves[0]));
  assert.ok(G.players.every(p=>r.energy(p)<100));
  const recorded = new Set(G.tape.frames.flatMap(f=>f.p.slice(0,3).map(p=>p.key)));
  assert.deepEqual([...recorded].sort(),original.slice().sort());
  console.log('PASS', {seed,count,checks,score:G.score.join('-'),sec:Math.round(G.time),
    energy:G.players.map(p=>Math.round(r.energy(p))),maxReplay});
  t.stop();
}
scenarios();
doubleChange();
if (args.length) play(+args[0],Number(args[1] ?? 2));
else for (const [seed,count] of [[72,0],[18,1],[196,2]]) play(seed,count);
