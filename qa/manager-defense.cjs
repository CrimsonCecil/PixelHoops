// node qa/manager-defense.cjs [--play] — 固定阵容和掩护站位，实跑洗球、接触、轮转及暂停后的首帧。
const assert = require('node:assert/strict');
global.window = global;
let seed = 23, saved;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
global.localStorage = { getItem: () => saved || null, setItem: (_, v) => { saved = v; } };
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager']) require('../js/'+name+'.js');
const { manager:M, game, T3 } = PH, { G, t5:A } = game, T = T3.T;
const home = ['white','lebron','kessler'], away = ['booker','hauser','bwallace'];
const base = { core:-1, attack:'auto', defense:'auto' }, identity = [0,1,2], cross = [2,0,1];
const tick = () => T3.tick(1/60, {});
const marks = () => Array.from(T.marks.keys(), p => p.opp.id);
const coords = () => G.players.map(p => [p.x,p.y,p.z,p.vx,p.vy]);
const put = (p,x,y,vx=0,vy=0) => Object.assign(p, { x,y,vx,vy,speed:Math.hypot(vx,vy) });
for (let i=0; i<3; i++) assert.ok(M.choose(M.get().pack[0]));
function start(plan={}, managed=true, team=home) {
  T3.stop(); M.cancel(); game.seed(seed=23);
  assert.ok(M.plan({...base,...plan}));
  const { config, bench } = M.begin();
  const slots = team.concat(away).map(arch => ({arch,role:'cpu'}));
  T3.start({...config, slots, replay:false, manager:bench}, managed ? bench : null);
  assert.deepEqual(marks(), T3.autoMatchups(away,team), '对方防守使用原版对位');
  assert.equal(T.switchRule,'auto');
  assert.equal(T3.refreshManagerDefense(),false);
  G.h5.turnover(3, '换边', G.players[0]);
  assert.equal(G.phase, 'check');
  return G.players;
}
function live() {
  assert.ok(A.checkStep(2));
  Object.assign(G, { phase:'live', time:10, intro:null, shotClock:20 });
  Object.assign(T, { acquired:9, nextPick:12, nextPass:12 });
  assert.equal(T3.holder().id,3);
}

const shuffled = [home[2], home[0], home[1]];
assert.deepEqual(T3.autoMatchups(shuffled,away), cross);
start({},true,shuffled);
assert.deepEqual(marks(),[5,3,4]);
for (const order of [identity,[0,2,1],[1,0,2],[1,2,0],cross,[2,1,0]]) {
  start({matchups:order});
  assert.deepEqual(marks(),order.map(i=>3+i));
  assert.equal(G.chk.d,order.indexOf(0));
  assert.equal(T3.matchup(G.players[3]).id,G.chk.d);
}
// 换人防守时洗球动作保持，重新接球后按新目标移动。
start({matchups:cross, switchRule:'stay'});
const before = coords(), check = G.chk;
assert.ok(M.plan({...base, matchups:identity, switchRule:'stay'}));
T3.refreshManagerDefense();
assert.deepEqual(coords(),before);
assert.equal(G.chk,check);
assert.deepEqual(marks(),[3,4,5]);
live(); tick();
assert.deepEqual(marks(),[3,4,5]);
T.manager.plan.matchups.splice(0,3,...cross);
tick();
assert.deepEqual(marks(),[5,3,4], '无需外部刷新也能识别原地调整');
T.manager.plan.matchups = [0,0,2];
tick();
assert.equal(T.managerOrder,null);
assert.equal(new Set(marks()).size,3);

// 借挡转弯尚未撞实，或原防守人正撞上站定的掩护人。接触由 screenHit 在正常帧内判定。
function screen(rule, contact, managed=true, offball=false) {
  const [d, wing, big, h, w, s] = start({matchups:identity,switchRule:rule},managed);
  live();
  const target = offball ? w : h, guard = offball ? wing : d;
  put(offball ? h : w,-6,6); put(offball ? d : wing,-5.8,7.5);
  put(target,1.5,6.6,contact ? 0 : 3.9,contact ? 0 : 2);
  put(guard,0,6.8,contact ? 2 : 0); put(s,.8,6.8); put(big,1.35,8.2);
  Object.assign(G.ball,{x:h.x,y:h.y});
  s.screen3 = true;
  const pick = T.pick = { h:target, s, d:guard, offball, side:1, phase:'set', at:contact?9.7:9.92, planted:{x:s.x,y:s.y} };
  tick();
  assert.equal(!!pick.contact,contact);
  assert.equal(T.marks.get(guard).id,target.id);
  return pick;
}
for (const rule of [undefined,'auto','switch','stay']) {
  for (const hit of [false,true]) {
    const pick = screen(rule,hit);
    const swap = rule==='switch' || hit && rule!=='stay';
    assert.equal(T.show?.swap,swap);
    assert.equal(!!pick.switched,swap);
    assert.deepEqual(marks(),swap ? [5,4,3] : [3,4,5]);
  }
  screen(rule,true,true,true);
  assert.deepEqual(marks(),rule==='switch' ? [3,5,4] : [3,4,5]);
}

const wall = screen('stay',true);
assert.ok(M.plan({...base,matchups:identity,switchRule:'switch'}));
tick();
assert.ok(wall.switched,'临场可以把尚未结束的延误改为换防');
assert.ok(M.plan({...base, matchups:[...identity], switchRule:'switch', attack:'cut', defense:'rim'}));
tick();
assert.deepEqual(marks(),[5,4,3], '等值对位和其他战术调整保留已换防的人');
const paused = coords();
assert.ok(M.plan({...base,matchups:identity,switchRule:'stay'}));
assert.deepEqual(coords(),paused);
tick();
assert.deepEqual(marks(),[3,4,5]);
assert.equal(T.screenMarks.size,0);
assert.ok(!T.show && !T.swap && !G.defCall);
assert.ok(M.plan({...base,matchups:cross,switchRule:'stay'}));
const prev = coords();
tick();
assert.deepEqual(marks(),[5,3,4]);
G.players.forEach((p,i)=>assert.ok(Math.hypot(p.x-prev[i][0],p.y-prev[i][1])<.25,'调整后没有瞬移'));
T3.holder().hasBall=false; A.pickup(G.players[0]);
assert.equal(T.switchRule,'auto');
T3.holder().hasBall=false; A.pickup(G.players[4]);
assert.deepEqual(marks(),[5,3,4], '活球换边按指定对位重新开始');

for (const rule of ['auto','stay']) {
  const [d,wing,big,h,w,s] = start({switchRule:rule, matchups:identity});
  live();
  put(h,0,5.2); put(w,6.9,12); put(s,-5.9,7.2);
  put(d,0,7); put(wing,-4.5,10); put(big,5.2,10.4);
  T.passQueue = {p:h,to:w,inp:{passKind:'chest'},until:11};
  for (let i=0;i<30 && !(T.pass?.t>0);i++) tick();
  assert.equal(T.pass?.to.id,4);
  tick();
  assert.deepEqual(marks(),rule==='stay' ? [3,4,5] : [3,5,4], '分球时坚持盯人不触发就近换防');
}
{
  const [d,wing,big,h] = start({switchRule:'stay'});
  live();
  put(h,0,10.7); put(d,0,8); put(wing,-5,8); put(big,1,11.6);
  tick();
  assert.equal(T.cover?.helper.id,2);
  assert.equal(new Set(marks()).size,3);
  put(h,0,5); put(d,0,6.5);
  tick();
  assert.equal(T.cover,null);
  assert.deepEqual(marks(),[3,4,5]);
}
start({matchups:cross,switchRule:'stay'},false);
assert.equal(T.manager,null);
assert.deepEqual(marks(),[3,4,5]);
assert.ok(screen('stay',true,false).switched,'普通 3V3 仍按自动规则换防');
assert.ok(!screen('switch',false,false).switched);
T3.stop(); M.cancel();
console.log('PASS 经理人对位、洗球和活球、三种换防、无球掩护、暂停、分球扑防、补防回位及普通 3V3 隔离');

// 可选整场校验。不假设同一种子下各场会出现同样次数的挡拆，也不按比分判断策略优劣。
if (process.argv.includes('--play')) {
  const slots = home.concat('trae','hauser','bwallace').map(arch=>({arch, role:'cpu'}));
  for (const switchRule of ['auto','switch','stay']) {
    const plan = {...base,core:0,attack:'pick',switchRule,matchups:[1,2,0]};
    assert.ok(M.plan(plan));
    const {config,bench} = M.begin();
    game.seed(seed=31);
    T3.start({...config,slots,replay:false},bench);
    const switched = new Set();
    let frames=0, help=0;
    for (let f=0;f<60*900 && G.phase!=='over';f++) {
      tick();
      if (G.phase!=='live' || G.off!==1) continue;
      frames++;
      assert.deepEqual(marks().sort(),[3,4,5]);
      assert.deepEqual(Array.from(T.marks.values(),p=>p.id),[4,5,3]);
      if (T.pick?.switched) switched.add(T.pick);
      if (T.cover) help++;
      if (switchRule==='stay') {
        assert.ok(!T.swap && !T.screenMarks.size);
        if (!T.cover) assert.deepEqual(marks(),[4,5,3]);
      }
      if (f%131===0) assert.ok(M.plan({...plan,matchups:[...plan.matchups]}));
    }
    assert.equal(G.phase,'over');
    assert.ok(frames>0);
    console.log('PASS',switchRule,{frames,help,switches:switched.size,score:G.score});
    T3.stop(); M.cancel();
  }
}
