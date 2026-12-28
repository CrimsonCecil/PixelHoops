// node qa/early-screen.cjs [--profile C1.json]
// 固定来向和领防位置。逐帧检查真实偏移、接球、原对位和防守人是否确实一同追球。
'use strict';
const assert = require('node:assert/strict');
const { stage } = require('./brain-teamwork.cjs');
const { load } = require('./replay-record.cjs');
const profile = process.argv.indexOf('--profile');
const tune = profile >= 0 && JSON.parse(require('node:fs').readFileSync(process.argv[profile+1], 'utf8'));
const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const dt = 1/60;
function run3(side, big, loc, guard, manual, swapped = false, attack='pick', seed0=6051) {
  const {T3, game} = PH, {G,t5:A} = game, {T} = T3;
  const keys = ['haliburton','klay',big,'kgeorge','strus','nurkic'];
  const at = [[0,6.1],[-6.8,9],loc,[0,7.6],[-6.1,10.9],guard];
  return stage({ keys, at, side, attack, seed0, run() {
    const [h,w,s,d,a,b] = G.players, r = {room:0};
    if (manual) h.ctrl = 'p1';
    if (swapped) { T.screenMarks.set(b,w); T.screenMarks.set(a,s); }
    let first;
    for (let f=0; f<165; f++) {
      const key = { ...A.zeroInp(), k3:{LB:f===0 || f===12}, sprint:f===12 && manual==='pop' };
      T3.tick(dt, manual ? {0:key} : {});
      const c = T.brain.last?.[2], p = T.pick;
      if (p?.hit) r.hit ??= f;
      if (T.show?.early && T.show.h === h) {
        r.show ??= f;
        assert(!T.cover && !T.dbl);
        if (swapped) assert(T.show.d !== b, '换防后不追旧对位');
      }
      if (!first && h.hasBall && (manual ? p?.early : c?.early)) {
        first = {x:s.x,y:s.y};
        r.early = f;
        r.second = dist(h,b);
        r.route = manual ? (p.pop ? 'pop' : 'roll') : c.route;
        r.start = dist(s,A.HOOP);
        assert(!p?.contact && !p?.planted && !s.screen3 && r.hit == null);
      }
      if (first && h.hasBall && dist(b,h)<2.2 && dist(d,h)<2.2)
        r.room = Math.max(r.room, Math.min(...G.players.slice(3).map(q=>dist(s,q))));
      if (f === r.early+24) { r.move = dist(first,s); r.rim = dist(s,A.HOOP); }
      if (s.hasBall) {
        r.caught ??= f;
        assert(T.show?.h !== h, '出球后不能继续延误原持球人');
      }
      if (s.action && ['dunk','layup','shot'].includes(s.action.type)) {
        r.finish = s.action.type;
        r.arc = dist(s,A.HOOP)>6.75;
        break;
      }
      if (s.hasBall && f > r.caught+25 || !h.hasBall && !s.hasBall && !T.pass) break;
    }
    return r;
  }});
}

// 真人持球不叫挡，两人同时上来时下一拍必须分开。对调球员编号再跑一次。
function simultaneous(side, swap) {
  const keys = ['haliburton','gobert','robwilliams','kgeorge','strus','nurkic'];
  const at = [[0,5.9],[3.1,6.3,-2,0],[-3.1,6.3,2,0],[0,7.6],[4.3,7.1],[-4.3,7.1]];
  if (swap) {
    [at[1],at[2]] = [at[2],at[1]];
    [at[4],at[5]] = [at[5],at[4]];
    [keys[1],keys[2]] = [keys[2],keys[1]];
  }
  return stage({keys,at,side,seed0:6051,run() {
    const {T3,game} = PH;
    game.G.players[0].ctrl = 'p1';
    let chosen;
    for (let f=0; f<24; f++) {
      T3.tick(dt,{0:game.t5.zeroInp()});
      const c = T3.T.brain.last;
      const n = [1,2].filter(i=>c[i]?.route==='ballScreen' || c[i]?.early).length;
      if (!f) assert.equal(n,2);
      else assert(n<=1,'两人不能持续抢同一个掩护');
      for (const i of [1,2]) if (c[i]?.early) chosen = keys[i];
    }
    assert(chosen,'真人持球也可由电脑主动假挡');
    return chosen;
  }});
}
function check3(side) {
  assert.equal(simultaneous(side,false),simultaneous(side,true));
  // 同站位、普通后卫掩护。第二人尚离球三米多就能拆开，另一次选择实挡。
  const auto = seed => run3(side,'jgreen',[4.2,7.5],[4.4,8.7],null,false,'auto',seed);
  const slip = auto(77), solid = auto(6051);
  assert(slip.early && slip.second>3 && !slip.show && slip.route==='roll' &&
    slip.start-slip.rim>2 && !slip.hit,JSON.stringify(slip));
  assert(solid.hit && !solid.early,JSON.stringify(solid));
  const roll = run3(side,'gobert',[4.4,8.5],[4.2,7.3]);
  assert(roll.show < roll.early && roll.route === 'roll' && roll.rim < roll.start-1 &&
    roll.room > 1.25 && roll.caught > roll.early && roll.finish === 'dunk', JSON.stringify(roll));
  const deep = run3(side,'gobert',[4.4,8.5],[4.2,10.3]);
  assert(deep.show == null && deep.early == null, JSON.stringify(deep));
  const pop = run3(side,'markkanen',[3.6,8.6],[3.9,7.1]);
  assert(pop.show < pop.early && pop.route === 'pop' && pop.move > .8 && pop.rim > pop.start, JSON.stringify(pop));
  run3(side,'gobert',[4.4,8.5],[4.2,7.3],null,true);
  for (const [big,mode] of [['gobert','roll'],['markkanen','pop']]) {
    const result = run3(side,big,[4.4,8.5],[3.5,8.8],mode);
    assert(result.early === 12 && result.route === mode && result.move > .75, JSON.stringify(result));
    assert(mode === 'roll' ? result.rim < result.start-1 : result.rim > result.start+.4);
  }
  if (tune) {
    const same = key => run3(side,key,[4.5,6.3],[3.8,5.4]);
    const inside = same('gobert'), outside = same('porzingis');
    assert(inside.route === 'roll' && inside.caught && inside.finish === 'dunk', JSON.stringify(inside));
    assert(outside.route === 'pop' && outside.caught && outside.room > 2 &&
      outside.finish === 'shot' && outside.arc, JSON.stringify(outside));
    console.log('C1 同站位', side, inside, outside);
  }
  console.log('3V3',side,roll,pop,slip,solid);
}

function run5(side, home, cv, {manual, pass, edge, zone, contact} = {}) {
  const sim = load(null,()=>.42), {game,T5} = sim, {G} = game, {T} = T5;
  if (tune) sim.TUNE.load(tune);
  T5.start({home,away:'LAL',human:manual ? 0 : -1});
  const pad = {lx:0,ly:0,rx:0,ry:0};
  sim.input.read5 = () => ({...pad});
  // 从已落阵的自由挡拆开始，其余人仍由引擎控制。
  Object.assign(T,{phase:'live',phaseT:2,time:5,gclock:180,plOff:0,plUsed:true,holdT:.6,
    trans:false,off:0,uPnr:[null,cv]});
  if (zone) T.uDef = [null,'zone'];
  Object.assign(G,{phase:'live',time:5,off:0,shotClock:22});
  const O = T.tm[0].on, D = T.tm[1].on, h = O[0], s = O[4], d = D[0], b = D[4];
  const slots = [edge?[6.15,9.5]:[-.1,5.65],[-6.7,11.5],[6.7,12],[-5.5,8],edge?[6.8,7.55]:[3.1,6.6]];
  const guards = [[0,7.1],[-5.8,11],[6.1,11],[-5,8.8],[2.15,5.65]];
  O.forEach((p,i)=>{
    const q = D[i];
    for (const [who,[x,y]] of [[p,slots[i]],[q,guards[i]]])
      Object.assign(who,{x:side*x,y,vx:0,vy:0,vz:0,speed:0,z:0,stun:0,action:null,hasBall:false});
    p.opp = q; q.opp = q.mark = p;
  });
  h.hasBall = true; h.f5.dec = 10;
  Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1.1,dead:false,wasShot:false});
  if (manual) T5.setCtl(h);
  else T5.callPick(h,false);
  const r = {room:0}, hoop = {x:0,y:12.425};
  let p = T.pick, first;
  for (let f=0; f<95; f++) {
    if (manual) { pad.LB = f===0 || f===4; pad.RT = f===4 && manual==='pop'; }
    T5.tick(dt);
    p ??= T.pick;
    if (!p) continue;
    assert.equal(p.s,s);
    if (T.hedge?.early && b.opp===h && d.opp===h) {
      r.show ??= f;
      assert(!T.help && !T.dbl);
      if (contact && !r.planted) {
        // 两名防守人同时挨着掩护人，延误转实挡再换防也不能在下一帧多算一次。
        r.planted = f;
        p.ph = 'set'; p.t0 = T.time;
        for (const [q,x,y] of [[h,0,5],[s,.75,6.3],[d,0,6.3],[b,1.5,6.3]])
          Object.assign(q,{x:side*x,y,vx:0,vy:0,speed:0});
        Object.assign(G.ball,{x:h.x,y:h.y});
      }
    }
    if (contact && f >= r.planted+6) {
      assert(d.f5.scr > 5 && b.f5.scr < 5, JSON.stringify([cv,d.f5.scr,b.f5.scr]));
      break;
    }
    if (p.early && !first) {
      r.early = f;
      first = {x:s.x,y:s.y};
      r.pop = p.pop; r.target = dist(p.exit,h); r.rim = dist(s,hoop);
    }
    // 另跑一次主动传球，确认延误在离手时结束，不会跟到下一名持球人。
    if (pass && p.early && T.hedge && !r.pass && T5.doPass(h,s,'chest')) {
      r.pass = true;
      assert(!T.hedge);
    }
    if (p.early && dist(b,h)<2.2 && dist(d,h)<2.2 && h.hasBall)
      r.room = Math.max(r.room,Math.min(...D.map(q=>dist(q,s))));
    if (f === r.early+30) { r.move = dist(first,s); r.dh = dist(h,s); r.now = dist(s,hoop); }
    if (f > r.early+31 && !T.hedge && b.opp===s && b.mark===s) r.back = true;
    if (s.hasBall) r.caught = true;
    if (f > r.early+15 && dist(s,hoop)>6.75) r.arc = true;
    if (p.contact) r.hit ??= f;
    if (p.early) assert(!p.contact && !p.sw && !p.setSpot && !T.cnt.scrSw);
    if (f > r.early+48) break;
  }
  if (!manual) assert.equal(T.cnt['pnr_'+cv],1);
  return r;
}

function check5(side) {
  for (const cv of ['switch','hedge']) {
    const real = run5(side,'GSW',cv,{contact:true});
    assert(real.hit > real.show && !real.early, JSON.stringify(real));
  }
  const roll = run5(side,'MIN','hedge'), pop = run5(side,'GSW','hedge');
  assert(roll.show < roll.early && !roll.pop && roll.rim-roll.now>2 && roll.room>2.4 && roll.back, JSON.stringify(roll));
  assert(pop.show < pop.early && pop.pop && pop.move>.8 && pop.back, JSON.stringify(pop));
  if (tune) assert(pop.room>2 && pop.arc, JSON.stringify(pop));
  const drop = run5(side,'MIN','drop'), zone = run5(side,'MIN','hedge',{zone:true});
  assert(drop.hit && !drop.early && !drop.show, JSON.stringify(drop));
  assert(!zone.show && !zone.early, JSON.stringify(zone));
  const pass = run5(side,'MIN','hedge',{pass:true});
  assert(pass.pass && pass.caught && pass.back, JSON.stringify(pass));
  const plain = run5(side,'GSW','drop',{manual:'roll'});
  const edge = run5(side,'GSW','drop',{manual:'pop',edge:true});
  assert(plain.early===4 && !plain.pop && plain.rim-plain.now>2, JSON.stringify(plain));
  assert(edge.early===4 && edge.pop && edge.arc && edge.target>2.65 && edge.dh>3, JSON.stringify(edge));
  console.log('5V5',side,roll,pop);
}
for (const side of [1,-1]) { check3(side); check5(side); }
console.log('假挡顺下、外弹、沉退、换防、出球回位、二次叫挡均通过');
