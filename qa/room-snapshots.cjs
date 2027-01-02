const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
const main = source('main');
const plain = value => JSON.parse(JSON.stringify(value));
function client(mode, role, cpuSlot = -1) {
  let now = 0;
  const ctx = vm.createContext({ performance: { now: () => now }, setTimeout() {} });
  ctx.window = ctx;
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) vm.runInContext(source(name), ctx);
  const { game, T3 } = ctx.PH;
  if (mode === 't3') T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === cpuSlot ? 'cpu' : 'human' })), local: role === 'host' ? 0 : 2 });
  else game.newGame({ mode: '2p', arch0: 'curry', arch1: 'lebron' });
  Object.assign(ctx, { GM: game, G: game.G, localSlot: role === 'host' ? 0 : mode === 't3' ? 2 : 1, room: { role, active: true, links: new Map([[2, {}]]) } });
  vm.runInContext(main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomAction')), ctx);
  return {
    PH: ctx.PH, game, T3, G: game.G,
    ask: () => plain(T3.pickAskFor(game.G)),
    call: () => plain(T3.teamAskFor(game.G, ctx.localSlot)),
    defense: () => plain(T3.defCallFor(game.G, ctx.localSlot)),
    talk: () => plain(game.t5.courtTalkFor(game.G, ctx.localSlot)),
    snapshot: () => plain(vm.runInContext('roomSnapshot()', ctx)),
    settle: () => vm.runInContext('applyGuestInterp(1000)', ctx),
    draw: at => { now=at; vm.runInContext('applyGuestInterp(performance.now())', ctx); },
    receive: (state, at=0) => { now=at; ctx.packet = plain(state); vm.runInContext('roomState(packet)', ctx); }
  };
}

{
  const host=client('t3','host'), guest=client('t3','guest'), {stage,offer}=require('./t3-alley-outlet.cjs');
  const opt={look:2,seed:6,policy:'manual'}, S=stage(host.PH,opt); stage(guest.PH,opt);
  const P=offer(S); assert(P?.oop);
  let tapped=false;
  for(let i=0;i<100 && S.T3.T.pass===P;i++){
    const p=S.p,x=P.tx-p.x,y=P.ty-p.y,d=Math.hypot(x,y),tap=!tapped && P.duration-P.t<=P.oop.lead;
    S.T3.tick(1/60,{2:{...S.A.zeroInp(),mx:d>.16?x/d:0,my:d>.16?y/d:0,sprint:d>1,k3:{X:tap}}});tapped ||= tap;
  }
  assert(S.p.grip?.oop,'actual airborne catch');const first=host.snapshot();
  for(let i=0;i<3;i++)S.T3.tick(1/60,{});const second=host.snapshot();
  guest.receive(first);guest.receive(second,30);guest.draw(45);
  const p=guest.G.players[2], b=guest.G.ball, rig=guest.PH.dishRig(p);
  assert(p.grip.oop.mix>first.players[2].grip.oop.mix && p.grip.oop.mix<second.players[2].grip.oop.mix,'use the displayed catch frame between packets');
  assert(Math.min(...[rig.handL,rig.handR].map(h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)))<=guest.PH.render.BALL_R+.002,'guest hand and ball stay on the same frame');
}

for (const mode of ['duel', 't3']) {
  const host = client(mode, 'host'), guest = client(mode, 'guest');
  const identities = guest.G.players.map(p => ({ id: p.id, tm: p.tm, tendency: p.tendency, arch: p.arch, team: p.team, col: p.col }));
  for (const z of host.game.HZ) for (const l of [-1, 1, 2]) {
    const cells = host.game.hzCells(z);
    host.G.hzV = { z, l, cells };
    const state = host.snapshot();
    assert.deepEqual(state.hzV, { z, l });
    assert.equal(host.G.hzV.cells, cells, 'snapshot must not replace host geometry');
    guest.receive(state);
    assert.equal(guest.G.hzV.cells, guest.game.hzCells(z), 'guest reuses cached geometry');
    assert.deepEqual(plain(guest.G.hzV), plain(host.G.hzV), 'all hot/cold levels and zones reconstruct identically');
    const legacy = { ...state, hzV: { ...state.hzV, cells: plain(cells) } };
    assert(JSON.stringify(state).length < JSON.stringify(legacy).length);
  }
  const p = host.G.players[0];
  Object.assign(p, { x: 1.234, stam: 45, ctrl: 'cpu', tk: 2, action: { type: 'shot', t: 0.5 } });
  p.pose.tilt = 0.125;
  host.G.hzV = null;
  const state = host.snapshot();
  for (const player of state.players) for (const key of ['id', 'tm', 'tendency', 'ring', 'arch', 'team', 'col', 'ai', 'prev', 'b5in']) assert(!Object.hasOwn(player, key), key + ' should not repeat on the wire');
  guest.receive(state);
  guest.settle();
  assert.equal(guest.G.hzV, null, 'inactive hot zone clears previous geometry');
  for (const [i, player] of guest.G.players.entries()) {
    for (const [key, value] of Object.entries(identities[i])) assert.equal(player[key], value, 'match initialization preserves ' + key);
    for (const [key, value] of Object.entries(state.players[i])) if (key !== 'oppId') assert.deepEqual(plain(player[key]), value, 'dynamic ' + key + ' remains authoritative');
    assert.equal(player.ring, mode === 't3' && i === 2, 'selection ring stays guest-local');
    assert.equal(player.opp, guest.G.players[state.players[i].oppId] || null);
  }
  for (const hzV of [null, { z: 'invalid', l: 1 }, { z: host.game.HZ[0], l: 'hot' }, {}]) {
    guest.receive({ ...state, hzV });
    assert.equal(guest.G.hzV, null, 'empty or invalid hot-zone descriptors are safe');
  }
  if (mode === 't3') {
    Object.assign(host.G, { time: 10.2, phase: 'live', off: 0, needClear: false, pickAsk: { from: 1, to: 2, at: 10, kind: 'pop' },
      teamAsk: { from: 1, to: 2, at: 10, kind: 'pop' } });
    Object.assign(host.G.ball, { state: 'held', holder: 2 });
    Object.assign(host.G.players[1], { callT: 10, hasBall: false, stun: 0 });
    guest.receive(host.snapshot()); guest.settle();
    assert.equal(host.ask(), null, '场上的其他真人不收到这句战术提示');
    assert.deepEqual(guest.ask(), host.G.pickAsk, '持球访客能消费房主的接应提示');
    assert.deepEqual(guest.call(), host.G.teamAsk, '访客快照保留独立的语音事件');
    host.G.time += .13; host.G.ball.state = 'pass'; host.G.ball.holder = -1;
    const passer = host.G.players[0], listener = host.G.players[2];
    host.G.ball.lastTouch = passer.id;
    assert(host.game.t5.courtTalk('passReply', passer, listener));
    guest.receive(host.snapshot()); guest.settle();
    assert.equal(guest.ask(), null, '球传走后访客提示也会消失');
    assert.equal(guest.call(), null, '晚到的语音事件不在下次拿球时补播');
    assert.deepEqual(guest.talk(), plain(host.G.courtTalk[0]), '访客从球队快照收到独立的回话');
    const [a, , b, h, o] = host.G.players;
    Object.assign(host.G, { off: 1, teamAsk: null, pickAsk: null, defCall: { kind: 'switch', from: a.id, to: b.id, marks: [h.id, o.id], at: host.G.time } });
    Object.assign(host.G.ball, { state: 'held', holder: h.id });
    a.opp = h; b.opp = o;
    guest.receive(host.snapshot()); guest.settle();
    assert.deepEqual(guest.defense(), host.G.defCall, '防守方访客在自己的快照上听到已完成的交接');
    assert.equal(guest.talk(), null, '旧进攻球权的回话不会混到防守');
    assert.equal(guest.call(), null, '换防不会出现进攻要球图标');
    host.G.off = 0; host.G.defCall = null; guest.receive(host.snapshot()); guest.settle();
    assert.equal(guest.defense(), null);
  }
  guest.receive(null); guest.receive({ players: [] });
  host.G.hzV = { z: host.game.HZ[0], l: 1, get cells() { throw Error('geometry traversed'); } };
  assert.doesNotThrow(host.snapshot, 'snapshot never traverses cached geometry');
  console.log('PASS: ' + mode + ' compact snapshots rebuild every hot zone, retain cached identities and dynamic visuals, and handle empty/invalid state.');
}

{
  const host = client('t3', 'host'), guest = client('t3', 'guest'), { G, game, T3 } = host;
  Object.assign(G, { phase: 'live', intro: null, chk: null, shotClock: 3.6 });
  game.awardFreeThrows(2, 2, false, { foulDef: 5, foulAt: G.time });
  for (let i = 0; i < 60 && G.phase !== 'ft'; i++) T3.tick(1 / 60, {});
  assert.equal(G.phase, 'ft');
  T3.tick(1 / 60, {});
  T3.tick(1 / 60, { 2: { ...game.t5.zeroInp(), a1: true } });
  const state = host.snapshot();
  guest.receive(state); guest.settle();
  assert.deepEqual(plain(guest.G.ft), state.ft);
  assert.deepEqual(plain(guest.G.players[2].action.meter), state.players[2].action.meter);
  assert(guest.G.players[2].ring && guest.G.players[2].hasBall);
  assert.equal(guest.G.stats[5].pf, 1);
  assert.equal(guest.G.shotClock, 3.6);
  console.log('PASS: the 3V3 guest receives its free-throw count, timing meter, foul credit and frozen shot clock.');
}

{
  const host = client('t3', 'host', 4), guest = client('t3', 'guest', 4), { G, game, T3 } = host;
  const shooter = G.players[4];
  Object.assign(G, { phase: 'live', intro: null, chk: null, shotClock: 3.6 });
  shooter.r.ft = 1;
  game.awardFreeThrows(4, 2, false, { foulDef: 1, foulAt: G.time });
  for (let i = 0; i < 180 && G.ball.shot?.kind !== 'ft'; i++) T3.tick(1 / 60, {});
  assert(shooter.ctrl === 'cpu' && G.ball.shot?.made, 'CPU releases the perfect free throw');
  const state = host.snapshot();
  guest.receive(state); guest.settle();
  const meter = guest.G.players[4].action.meter;
  assert(meter.done && meter.color === '#7dff8a' && Math.abs(meter.v - meter.ideal) <= meter.gw);
  assert.deepEqual(plain(meter), state.players[4].action.meter);
  console.log('PASS: both 3V3 clients see the same CPU green free-throw meter.');
}

// 盖帽的判定和出球在一包内成立。客机在相邻的两个包之间不能提前播出跟挥。
{
  const host=client('t3','host'), guest=client('t3','guest');
  const p=host.G.players[3],b=host.G.ball;
  Object.assign(host.G,{phase:'live',time:10});
  Object.assign(b,{state:'shot',holder:-1,x:0,y:10,z:2.9});
  Object.assign(p,{anim:'block',hasBall:false});
  const before=host.snapshot();
  host.G.time=10.05;
  Object.assign(b,{state:'loose',x:.1});
  p.pose.blockSweep={side:'R',kind:'spike',dir:[1,0,0],power:1,t:0,upper:[0,.2,.3],lower:[0,.2,.3],fingers:[0,.08,.1]};
  const hit=host.snapshot();
  guest.receive(before);guest.receive(hit,30);guest.draw(45);
  const d=guest.G.players[3];
  assert.equal(guest.G.ball.x,0);
  assert(!d.pose.blockSweep);
  host.G.time=10.1;p.pose.blockSweep.t=.05;b.x=.4;
  guest.receive(host.snapshot(),60);guest.draw(85);
  const s=d.pose.blockSweep;
  assert(s&&s.t>0&&s.t<.05);
  assert(Math.abs(guest.G.ball.x-(.1+6*s.t))<1e-6);
  console.log('PASS guest swat on same packet as ball release, shared interpolation');
}
