// Exercise the real card scale, with artificial evidence only in memory.
const assert = require('node:assert/strict');
const PH = require('../replay-record.cjs').load();
const form = require('../../js/form.js');
const advance = require('./advance.cjs');
const { ARCH, ROSTER } = PH.game;
const { fields, score } = PH.formRatings;
const active = ROSTER.filter(k => ARCH[k].team && ARCH[k].team !== 'LEG');
const actual = (k,f) => f === 'pac' ? PH.R5.P[k][0] : Math.round(ARCH[k][f] * 99);
const seed = {schema:1,base:PH.RX.season.asOf,previousEnd:null,previous:{},...PH.RX.recent};
const original = () => active.map(k => fields.map(f => f === 'pac' ? PH.R5.P[k][0] : ARCH[k][f]));
const first = original();
const identities = () => Array.from(active, k => [k, ARCH[k].team, ARCH[k].num, ...PH.RX.directory[k]]);
const initialIdentities = identities();
const evidence = Object.fromEntries(Object.entries(seed.players).map(([k,[g,m]])=>[k,[g,m,{}]]));
let issue = seed, n = 0;
function publish(rows) {
  const day = new Date(issue.end);
  day.setUTCDate(day.getUTCDate() + (n ? 7 : 2));
  const gameIds = Array.from({length:75},(_,i)=>String(1000+n*100+i));
  issue = advance(PH,{before:issue,end:day.toISOString().slice(0,10),gameIds,evidence:rows});
  n++;
  const report = form.apply(PH,issue);
  assert.deepEqual(identities(), initialIdentities, '周更不得覆盖归队、号码、姓名和新秀标记');
  for (const {key,changes} of report.rows) for (const s of changes) {
    assert.equal(Math.abs(s.delta),1);
    assert.equal(s.after,actual(key,s.field));
    assert(Math.abs(s.after-score(ARCH[key],s.field,0))<=6);
    assert(s.after>=1 && s.after<=99);
  }
  return report;
}
assert.equal(publish(evidence).rows.length,0);
assert.deepEqual(original(),first); // even rounded-away seed adjustments survive a hold
const key = active.find(k=>actual(k,'three')===80 && score(ARCH[k],'three',0)===80 && evidence[k]?.[1]>=48);
assert(key);
function run(direction,weeks) {
  const values=[];
  for (let i=0;i<weeks;i++) {
    const row = direction == null ? [0,0,{}] : [5,150,{three:direction}];
    publish({...evidence,[key]:row});
    values.push(actual(key,'three'));
  }
  return values;
}
assert.deepEqual(run(1,8),[81,82,83,84,85,86,86,86]);
assert.deepEqual(run(null,2),[86,86]);
assert.deepEqual(run(0,7),[85,84,83,82,81,80,80]);
assert.deepEqual(run(-1,8),[79,78,77,76,75,74,74,74]);
assert.deepEqual(run(1,2),[75,76]);
for (const delta of [0, -7]) {
  const invalid=structuredClone(issue);
  invalid.players[key][2].three=delta;
  assert(!form.valid(PH,invalid));
}
const missing=structuredClone(issue);
delete missing.players[key];
assert(!form.valid(PH,missing));
// Saturation stores only visible points. The first reversal moves immediately.
for (const direction of [1,-1]) {
  const all = Object.fromEntries(active.map(k=>[k,[5,150,Object.fromEntries(fields.map(f=>[f,direction]))]]));
  for (let i=0;i<12;i++) publish(all);
  for (const k of active) for (const f of fields) {
    const a=ARCH[k],floor=f==='pac'?25:f==='stl'?(/中锋/.test(a.pos)?43:50):5;
    const target=Math.max(floor,Math.min(99,score(a,f,0)+6*direction));
    assert.equal(actual(k,f),target,k+' '+f);
  }
  assert.equal(publish(all).rows.length,0);
  assert.equal(publish(Object.fromEntries(active.map(k=>[k,[5,150,{three:-direction}]]))).rows.length,active.length);
}
console.log('PASS',active.length,'active cards,',fields.length,'fields,',n,'issues; 80 → 86, DNP hold, 80 → 74, floors, caps, immediate reversal');
