// node qa/footwork/calibration.cjs [C1.json]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PH = require('../replay-record.cjs').load(null, null, true);
if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const {game:gm, R2K, combineAgility:changes} = PH;
const {G, ARCH, t5:A} = gm;
const pct = n => Math.round(100 * Math.max(.25, Math.min(.99, n)));
for (const key of Object.keys(changes)) {
  const a = ARCH[key];
  assert(a && Number.isInteger(changes[key]) && Math.abs(changes[key]) <= (a.team === 'LEG' ? 3 : 4), key);
}
for (const key of gm.ROSTER) {
  const a = ARCH[key], row = R2K.P[key];
  const base = row ? row[R2K.F.indexOf('agi')] : pct(.5*a.acc + .2*a.spd + .3*a.lat);
  assert.equal(pct(a.agi), base + (changes[key] ?? 0), key);
}
assert.equal(changes.shaq, undefined); // 没有可用的联合试训
assert.equal(ARCH.y2017GSW_curry.agi, ARCH.curry.agi);
assert(changes.curry > 0 && changes.gobert < 0);
assert.equal(pct(ARCH.giannis.agi), R2K.P.giannis[R2K.F.indexOf('agi')]);

function duel(attacker, defender) {
  gm.seed(27);
  gm.newGame({mode:'2p', arch0:attacker, arch1:defender, target:21, clock:24, replay:false});
  gm.introEnd();
  const [p,d] = G.players;
  Object.assign(p,{post:false, gather:false, dribDead:false, stam:100});
  Object.assign(d,{off:false, stam:100});
  return {p,d,edge:()=>A.firstStepEdge(p,d)};
}
const fast=duel('kyrie','shaq').edge();
assert(fast > duel('kyrie','caruso').edge());
assert(fast > duel('shaq','shaq').edge());
const {p,d,edge}=duel('kyrie','gobert');
const normal=edge();
assert(normal>0 && normal<1);
p.gather=true;
assert.equal(edge(),normal,'接稳球、还未运球时仍可启动');
p.dribDead=true;
assert.equal(edge(),0);
p.dribDead=p.gather=false;
p.post=true;
assert.equal(edge(),0);
p.post=false;
d.stam=10;
assert(edge()>normal);
d.stam=100;
p.stam=0;
assert.equal(edge(),0);
p.stam=100;
Object.assign(d.r,{agi:.99,def:.99,spd:.99});
assert.equal(edge(),normal,'同样启动和侧移，外防、直线速度与制动不重复加权');
d.r.lat=.99;
assert(edge()<normal);
G.mode='t5';
assert.equal(edge(),0);
console.log('PASS',gm.ROSTER.length,'张基础卡，',Object.keys(changes).length,'项修正，接球、死球、背打、体力和攻防换人');
