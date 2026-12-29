// node qa/manager-check-rotation.cjs [--profile C1.json] [--root dir]
// 只在接稳之后制造出界。开球人、击地、接球和活球转换均由 3V3 逐帧执行。
'use strict';
const assert = require('node:assert/strict');
require('./brain-patience.cjs');
const { manager:m, game, T3 } = PH, { G } = game, { T } = T3;
const lineup = ['harden','gafford','klay','cardwell','lavine','kmurray'];
const plan = {core:-1, attack:'auto', defense:'auto', switchRule:'auto', matchups:null};
function start({brain=true, keys=lineup, core=-1, manager=true, matchups=null}={}) {
  T3.stop(); m.cancel(); game.seed(721);
  assert(m.plan({...plan,core,matchups}));
  const {config,bench} = m.begin();
  PH.managerRotation.attach(bench,['demin','jokic']);
  const slots = keys.map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain,replay:false}, manager ? bench : null);
  if (G.intro) game.introEnd();
  assert.equal(!!T.manager,manager);
  assert.equal(!!T.brain,brain);
  assert.deepEqual(G.players.map(p=>p.arch.key), keys);
  return bench;
}
const tick = () => T3.tick(1/60,{});
let checks = 0;
function exchange(side, receiver, duringFlight) {
  if (G.phase==='live') {
    G.ball.passTip = side===G.off;
    G.h5.oob((1-side)*3);
  }
  assert.equal(G.phase,'check');
  const {o,d}=G.chk, O=G.players[o], D=G.players[d];
  assert.equal(G.off,side);
  assert.equal(o,receiver);
  assert.equal(D.tm,1-side);
  assert.equal(T.marks.get(D),O);
  assert.equal(G.ball.lastTouch,d);
  assert(D.pose.passHands && !O.hasBall && !D.hasBall);
  assert.equal(O.x,0);
  assert.equal(D.x,0);
  assert(D.y>O.y && game.distHoop(O)>6.75 && game.distHoop(D)<6.75);
  let released=false, bounced=false;
  for (let frame=0;frame<90 && G.phase==='check';frame++) {
    assert.equal(G.chk.d,d);
    assert.equal(G.chk.o,o);
    assert.equal(G.ball.holder,-1);
    assert.equal(G.ball.state,'pass');
    if (G.chk.released && !released) {
      released=true;
      assert(!G.chk.bnc);
      duringFlight?.();
    }
    if (G.chk.bnc) { assert(released); bounced=true; }
    tick();
  }
  assert(bounced && !G.chk);
  assert.equal(G.phase,'live');
  assert.equal(G.ball.state,'held');
  assert(O.hasBall && G.ball.holder===o && T3.holder()===O);
  checks++;
  return d;
}
for (const brain of [true,false]) {
  // 两次同侧出界与换边交错，各队的轮次独立。对面也有一名低控球内线。
  start({brain});
  const servers=[[],[]];
  for (const side of [0,0,1,0,1,1,0,1,0,0,1,1]) {
    const next=servers[side].length%3;
    servers[side].push(exchange(side,side*3+next));
  }
  assert.deepEqual(servers,[[5,3,4,5,3,4],[1,2,0,1,2,0]]);
  // 同槽换控卫或组织中锋，或只替换防守人，发球跟随本轮实际对位。
  for (const [slot,arch] of [[1,'demin'],[1,'jokic'],[3,'kessler']]) {
    const keys=lineup.slice(); keys[slot]=arch;
    start({brain,keys});
    const order=T3.autoMatchups(keys.slice(3),keys.slice(0,3));
    for (const o of [0,1,2]) assert.equal(exchange(0,o),3+order.indexOf(o));
  }
  // 当前传球不受暂停改盯人影响，下一次洗球按新对位。换人和换回都继承场上槽位。
  const {rotation:r}=start({brain,matchups:[2,0,1]});
  exchange(0,0);
  assert.equal(exchange(1,3,()=>assert(m.plan({...plan,matchups:[1,2,0]}))),1);
  assert.equal(exchange(1,4),0);
  assert.equal(exchange(1,5),1);
  assert(r.request(1,'demin') && r.request(2,'jokic'));
  exchange(0,1);
  assert.equal(T3.holder().arch.key,'demin');
  assert(r.request(1,'gafford') && r.request(2,'klay'));
  exchange(0,2);
  assert.equal(T3.holder().arch.key,'klay');
  exchange(0,0);
  exchange(0,1);
  assert.equal(T3.holder().arch.key,'gafford');
  // 点名保留两次，两个队友各接一次第三球。切回均衡时从上一个接球人的下一槽继续。
  start({brain,core:0});
  for (const o of [0,0,1,0,0,2,0]) exchange(0,o);
  assert(m.plan(plan));
  exchange(0,1);
  start({brain});
  exchange(0,0);
}
// 非经理人保留原来的电脑代接和下一轮顺序。
start({manager:false});
for (const o of [0,0,2,0,0,2]) exchange(0,o);
start({manager:false,keys:['gafford','demin','kyshawn',...lineup.slice(3)]});
exchange(0,1);
console.log('PASS',checks,'次弧顶发接，双方轮转、两套 AI、换人换防、点名与普通 3V3 隔离');
