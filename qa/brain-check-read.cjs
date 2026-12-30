// node qa/brain-check-read.cjs [--profile C1.json] [--form player-form.json]
// 从真实洗球开始，固定原录像的侧翼起点，只改第一拍前的防守落位。录像 30 Hz 第 28 帧，弧顶刚拿球就横传给左翼。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {game,T3,manager} = PH, {G} = game, {T} = T3;
const form = process.argv.indexOf('--form');
if (form>=0) require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const tick = () => T3.tick(1/60,{});
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

let formation;
function play({wing='pritchard',lead='butler',attack='cut',seed=83,defense='match'}={}) {
  T3.stop();
  manager.cancel();
  game.seed(seed);
  assert(manager.plan({core:1,attack,defense:'auto'}));
  const {config,bench} = manager.begin();
  const keys = [wing,lead,'cardwell','drusmith','keshadjohnson','giannis'];
  T3.start({...config,brain:true,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  assert.equal(G.phase,'check');
  // 录像中的两翼都在线外。角色布阵另由 brain-weakside 检查，这里保持同一起点比较首传。
  for (const [p,x] of [[G.players[0],-6.8],[G.players[2],6.8]]) {
    Object.assign(p,{x,y:9});
    Object.assign(p.opp,{x:x*.9,y:9+game.K.t3hChk});
  }
  for (let i=0;i<150 && G.phase==='check';i++) tick();
  const [q,h,big,...defs] = G.players;
  assert(G.phase==='live' && T3.holder()===h && !T.pass);
  assert.deepEqual(G.players.map(p=>p.arch.key),keys);
  const start = G.players.map(p=>[p.x,p.y,p.opp.id]);
  formation??=start;
  assert.deepEqual(start,formation,'换球员时保留其余五人的站位和对位');
  const guard = q.opp;
  assert(guard.opp===q && q.x<h.x && h.x<big.x);
  const origin = {x:h.x,y:h.y};
  if (defense==='tight') Object.assign(guard,{x:q.x+.4,y:q.y+1.05});
  if (defense==='help') Object.assign(guard,{x:2.55,y:11.9});
  if (defense==='recover') guard.x+=2;
  if (defense==='inside') guard.x+=2.5;
  if (defense==='closing' || defense==='leaving')
    Object.assign(guard,{vy:defense==='closing' ? -5 : 5,speed:5});
  // 左翼原防守人不动。只让主防贴身，或让右侧再上来一人，隔离逼抢与射手放空。
  if (defense==='press') h.opp.y=h.y+1.2;
  if (defense==='trap') {
    h.opp.y=h.y+1.35;
    Object.assign(big.opp,{x:h.x+1.35,y:h.y+.6});
  }
  const r = {wing,lead,attack,seed,defense,gap:+dist(q,guard).toFixed(2),advance:0};
  let pass;
  for (let i=0;i<150 && G.phase==='live' && G.off===0;i++) {
    tick();
    if (!i) {
      const c = T.brain.last[h.id];
      r.first=c.route||c.kind;
      // 同站位向外扑到传线上时应判出拦截危险，其余对照须保留可选传法。
      const lines=c.options.filter(o=>o.kind==='pass' && o.to===q.id);
      assert(lines.length,JSON.stringify(r));
      if (defense==='closing') assert(lines.every(o=>o.blocked && o.passLine<o.passLimit),JSON.stringify(r));
      else assert(lines.some(o=>!o.blocked),JSON.stringify(r));
    }
    if (!pass && h.hasBall) {
      r.advance=Math.max(r.advance,+dist(h,origin).toFixed(2));
      if (h.action) r.action??={f:i,kind:h.action.type};
    }
    if (!pass && T.pass) {
      pass=T.pass;
      assert.equal(pass.from.id,h.id);
      r.sent=i;
      r.to=pass.to.arch.key;
      r.distance=+dist(h,pass.to).toFixed(2);
      r.exchange=!!pass.route?.exchange;
    }
    if (pass && T.pass!==pass && r.caught==null) {
      r.caught=T3.holder()===pass.to && T.lastPass?.from===h && T.lastPass?.to===pass.to;
      if (!r.caught) break;
      r.catchFrame=i;
      r.catchGap=+Math.min(...defs.map(g=>dist(pass.to,g))).toFixed(2);
      if (r.exchange) assert(T.lastPass.exchange);
    }
    if (r.caught && T3.holder()===pass.to && pass.to.action) r.next??=pass.to.action.type;
    if (G.lastShot) {
      const s=G.lastShot;
      r.shot={id:s.who,points:s.pts,contest:s.cl,made:s.made};
      break;
    }
    if (r.caught && r.next && r.next!=='shot') break;
  }
  return r;
}
function keep(r) {
  assert(r.action?.kind==='move' && r.action.f<20 && r.advance>1 &&
    (r.sent==null || r.sent>r.action.f),JSON.stringify(r));
}
function direct(r) {
  assert(r.first==='pass' && r.sent===0 && !r.exchange && r.to===r.wing &&
    r.caught && r.catchFrame>r.sent,JSON.stringify(r));
}
function open(r) {
  direct(r);
  assert(r.catchGap>3 && r.next==='shot' && r.shot?.id===0 && r.shot.points===3 &&
    r.shot.contest==='空位',JSON.stringify(r));
}

const regular=play(), tight=play({defense:'tight'}), recover=play({defense:'recover'});
const inside=play({defense:'inside'}), closing=play({defense:'closing'}), leaving=play({defense:'leaving'});
[regular,tight,recover,inside,closing].forEach(keep);
direct(leaving);
const free=play({defense:'help'}), shooter=play({wing:'klay',defense:'help'}), center=play({wing:'gafford',defense:'help'});
open(free);
open(shooter);
keep(center);
const pressure=['match','press','trap'].map(defense=>play({defense,seed:3311}));
keep(pressure[0]);
pressure.slice(1).forEach(direct);
// 逼抢让横传有了解围价值。侧翼防守人仍能在球到时赶上，接应人应带球再攻。
const covered=play({defense:'press',seed:988});
direct(covered);
assert(covered.catchGap<1.6 && covered.next==='move',JSON.stringify(covered));
const pair={wing:'haliburton',lead:'jokic',attack:'auto'};
const handoff=play(pair), away=play({...pair,defense:'help'}), handler=play({...pair,lead:'butler'});
assert(handoff.first==='offer' && handoff.sent>0 && handoff.distance<1.7 && handoff.exchange &&
  handoff.to===pair.wing && handoff.caught && handoff.next==='move',JSON.stringify(handoff));
open(away);
assert(handler.first==='showPick' && handler.advance>1 && !handler.exchange,JSON.stringify(handler));
console.log('洗球首传、接稳、空位三分和手递手通过',JSON.stringify([regular,tight,recover,inside,closing,leaving,free,shooter,center,...pressure,covered,handoff,away,handler]));
