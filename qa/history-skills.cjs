// node qa/history-skills.cjs --engine [trial-dir] [pairs] [workers]
// Alternatively substitute a JSON file of historical players for --engine for pre-import checks.
// For the same-seed Paul comparison use PH_HISTORY_KEYS=hpaulch01 with and without
// PH_HISTORY_ROUTE=feed. Overrides affect only the worker copy of that player's signature.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {sample} = require('./history-skills-3v3.cjs');
const read = name => fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
const live = !process.argv[2] || process.argv[2]==='--engine';
const out = process.argv[3];
const pairs = Number(process.argv[4] || 3), jobs = Number(process.argv[5] || 4);
const methods = ['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5'];
const source = Object.fromEntries(methods.map(k => [k, read(k)]));
const history = read('history-skills');
const env = {PH:{}, performance, setTimeout(){}, clearTimeout(){}, addEventListener(){}};
env.window = env;
const apply = text => new Function('window','PH',text)(env,env.PH);
for (const name of methods.slice(0,7)) apply(source[name]);
apply(history);
const {PT,RX,R5,historySkills} = env.PH;
const old = JSON.stringify([RX.players,R5.P]);
const oldLegend = RX.players.find(p => p.team === 'LEG');
historySkills.apply(RX.players.filter(p => !p.historical));
assert(old === JSON.stringify([RX.players,R5.P]),'existing cards changed');
assert(oldLegend);
assert.equal(historySkills.profile(oldLegend),null);
// Neither the general passing path nor the lower-scoring guard path can rely on fewer than 12 games.
const guardRole=(g,points,assists)=>historySkills.profile({
  historical:true,team:'LEG',key:'haudit',pos:'控球后卫',stats:[g,24*g,points*g,3*g,assists*g]
}).roleType;
for (const [points,assists] of [[14,9],[7,3]]) {
  assert.notEqual(guardRole(1,points,assists),'playmaker');
  assert.notEqual(guardRole(11,points,assists),'playmaker');
  assert.equal(guardRole(12,points,assists),'playmaker');
}
if (live) {
  apply(read('history-data'));
  apply(read('history'));
}
const players = live ? RX.players.filter(p=>p.historical) : JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
assert(players.length);
assert.equal(new Set(players.map(p=>p.key)).size,players.length);
if(live) for(const p of players) assert(R5.P[p.key] && p.roleType,p.key);
assert.equal(historySkills.apply(players),players);

const names = new Set(), english = new Set();
const counts = new Map(), routes = new Map();
const badges = new Set('pullup limitless deadeye quick clutch fade stepper ankle tight acrobat poster launch bully rim pick clamps motor dream'.split(' '));
for (const p of players) {
  const k=p.key, row=R5.P[k];
  assert(p.historical && p.team==='LEG' && p.stats.length===13,k);
  assert.equal(row.length,8,k);
  assert(row.every(v=>Number.isInteger(v) && v>=25 && v<=99),k);
  assert(Object.hasOwn(PT.types,p.roleType),k);
  assert(p.badges.length<=4 && p.badges.every(b=>badges.has(b)),k);
  assert.equal(new Set(p.badges).size,p.badges.length,k);
  assert.equal(!!p.skill,p.legend===true,k);
  counts.set(p.roleType,(counts.get(p.roleType)||0)+1);
  if (!p.skill) continue;
  const {id,name,en,cond,eff,type,route}=p.skill;
  assert.equal(id,k);
  assert.equal(type,'legacy');
  assert(cond && eff && name && en && eff.includes('24 秒'),k);
  assert(!names.has(name) && !english.has(en),k);
  names.add(name); english.add(en);
  routes.set(route,(routes.get(route)||0)+1);
}
const first=JSON.stringify([players,R5.P]);
historySkills.apply(players);
assert(JSON.stringify([players,R5.P]) === first,'applying twice changed profiles');
console.log({players:players.length,signatures:names.size,roles:Object.fromEntries(counts),routes:Object.fromEntries(routes)});

const full = players.every(p=>['ovr','hnd','def','three','lay','mid','sta','stl','blk'].every(k=>Number.isFinite(p[k])));
const added = players.filter(p=>p.skill);
if (full && !live) RX.players.push(...players);
for (const name of methods.slice(7)) {
  let text = source[name];
  if (name==='game') text=text.replace('PH.game = {','PH.chanceQA=legacyChance; PH.hintQA=skTick; PH.game = {');
  if (name==='team3') text=text.replace('PH.T3 = {','PH.passQA=send; PH.T3 = {');
  apply(text);
}
const {game, B5, T3, render, chanceQA, passQA} = env.PH;
const {G} = game;
// Isolated route probes do not measure real match frequency. Before card import use a single
// existing athlete as a test harness, with the tested skill on a copy of the player object.
for (const record of added) {
  const k=record.key, route=record.skill.route;
  game.seed(7);
  T3.start({target:11,diff:1,clock:24,replay:false,local:-1,
    slots:[full?k:'bam','white','bridges','kessler','sga','booker'].map(arch=>({arch,role:'cpu'}))});
  game.introEnd();
  Object.assign(G,{time:10,off:0,phase:'live',needClear:false});
  const [p,m,,d]=G.players;
  if (!full) p.arch={...p.arch,key:k,skill:record.skill};
  Object.assign(G.ball,{state:'held',holder:0,dead:false});
  for(const x of G.players) Object.assign(x,{action:null,stun:0,x:6,y:4,vx:0,vy:0,z:0,stam:70,hasBall:x===p});
  Object.assign(p,{opp:d,x:1,y:render.HOOP.y-4,hand:1,face:Math.PI/2,ctrl:'p1'});
  Object.assign(d,{opp:p,x:1,y:p.y+1.2});
  assert.equal(game.t5.legacyRoute(p),route,k);
  G.needClear=true;assert.equal(game.t5.legacyRoute(p),'',k);G.needClear=false;
  G.mode='t5';assert.equal(game.t5.legacyRoute(p),'',k);G.mode='t3';
  if (route==='board') {
    p.hasBall=false;
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:true,lastTouch:3,x:p.x,y:p.y,z:1});
    game.t5.pickup(p);
    assert.equal(G.stats[0].reb,1,k);assert.equal(p.stam,76,k);
  } else if (['feed','dish','outlet'].includes(route)) {
    const hint=()=>{env.PH.hintQA(p,0);return p.sk.hint;};
    // 把另一名队友放在身边，避免他成为第二个符合条件的目标。
    const other=G.players[2];
    Object.assign(other,{x:p.x+.5,y:p.y});
    Object.assign(m,{x:p.x-1,y:p.y});
    assert.equal(hint(),'half',k);
    Object.assign(m,{x:-4.5,y:render.HOOP.y-2});
    assert.equal(hint(),'ready',k);
    if (route==='dish') {
      const {x,y}=d;
      Object.assign(d,{x:m.x,y:m.y+.8});
      assert.equal(hint(),'half',k);
      Object.assign(d,{x,y});
    }
    m.off=true;assert.equal(hint(),'half',k);m.off=false;
    G.needClear=true;assert.equal(hint(),'',k);G.needClear=false;
    p.sk.cd=2;assert.equal(hint(),'',k);p.sk.cd=0;
    assert.equal(hint(),'ready',k);
    assert.equal(G.stats[0].sk,0,k);
    assert(passQA(p,m),k);
  } else if (['press','help','wing','paint'].includes(route)) {
    p.y=d.y+1.1;
    const dist=route==='paint'?3:4;
    assert.equal(chanceQA(d,p,{},'shot',dist,false,.15,.6,.14,true),.6,k);
    assert(Math.abs(chanceQA(d,p,{},'shot',dist,false,.15,.6,.14,false)-.58)<1e-8,k);
  } else {
    const lay=['slash','finish','roll'].includes(route);
    const dist=lay||['pivot','post'].includes(route)?2:route==='range'?8:4;
    p.passCatchT=G.time-.2;p.catchDribbled=false;
    const shot=a=>chanceQA(p,d,a,lay?'lay':'shot',dist,dist===8,.15,.6,.14,false);
    for (const a of [{shootingFoul:true},{alley:{}},{skill:'another'}])assert.equal(shot(a),.6,k);
    const prob=shot({});
    if (route==='catch') {
      assert.equal(G.cutin.en,'接投命中率↑');
      assert.equal(p.sk.lastLabel,record.skill.name);
    }
    assert(prob>.6 && prob<=.624,k);assert.equal(shot({}),.6,k);
  }
  assert.equal(G.stats[0].sk,1,k);
  assert.equal(G.cutin.pid,p.id,k);
  assert.equal(G.cutin.skill,record.skill.name,k);
  assert.equal(G.cutin.full,p.arch.full,k);
  assert.equal(p.sk.cd,24,k);
  assert.equal(game.t5.legacyRoute(p),'',k);
  if (['press','help','wing','paint'].includes(route)) {
    game.t5.legacyRecovery(p);
    assert.equal(p.stam,70,k); // no second reward while the stop is on cooldown
    p.sk.cd=0;
    game.t5.legacyRecovery(p);
    assert.equal(p.stam,75,k);
    assert.equal(G.stats[0].sk,2,k);
  }
  if (['dish','feed','outlet','catch'].includes(route)) {
    game.newGame({mode:'cpu',arch0:full?k:'bam',arch1:'kessler',target:11});
    game.introEnd();
    Object.assign(G,{time:20,phase:'live',needClear:false});
    const [a,b]=G.players;
    if (!full) a.arch={...a.arch,key:k,skill:record.skill};
    const shoot=()=>chanceQA(a,b,{},'shot',4,false,.15,.6,.14,false);
    a.catchDribbled=false;
    assert.equal(shoot(),.6,k);
    a.catchDribbled=true;
    assert(shoot()>.6,k);
    assert.equal(shoot(),.6,k);
    assert.equal(G.stats[0].sk,1,k);
  }
}
console.log('Eligibility, cooldown, trigger and effect checks passed for '+added.length+' skills.');
if (!full) {
  assert(!out,'CPU trials require the complete player attributes.');
  console.log('Route contracts only. No match samples were produced.');
  process.exit(0);
}
let classic=0, withBadge=0;
for (const p of players) {
  const k=p.key, a=game.ARCH[k];
  assert(a && a.historical,k);
  assert.equal(PT.of(a)?.id,p.roleType,k);
  assert.equal(!!a.skill,!!p.skill,k);
  if (p.skill) assert.deepEqual(a.skill,p.skill,k);
  assert(p.badges.every(b=>a.badges.includes(b)),k);
  const team=Object.values(B5.tiersOf(a));
  assert(team.every(t=>Number.isInteger(t) && t>=0 && t<=4),k);
  if (!p.legend) {
    classic++;
    if (a.badges.length || team.some(Boolean)) withBadge++;
  }
}
console.log('All historical roles, badges, team grades and signatures loaded into the engine.');
console.log({classic,withBadge,roleOnly:classic-withBadge});
if(live) {
  const H=env.PH.history;
  const firstTeam=H.clubIds[0];
  if(!Object.hasOwn(game.ARCH,H.eraRoster(firstTeam)[0])) H.install(game.ARCH);
  let editions=0;
  for(const club of H.clubIds) for(const key of H.eraRoster(club)) {
    const a=game.ARCH[key];
    if (!a.historical) continue;
    const base=game.ARCH[a.baseKey];
    assert.equal(PT.of(a).id,base.roleType,key);
    assert.equal(a.skill?.id,base.skill?.id,key);
    const row=env.PH.historyData.clubs[club].findIndex(r=>r[0]===a.baseKey);
    const {fields,profiles}=env.PH.historyData;
    const start=row*(fields.length+8)+fields.length;
    assert.deepEqual(R5.P[key],[...profiles[club].slice(start,start+8)].map(ch=>ch.charCodeAt(0)-35),key);
    if(club===base.peakTeam) assert.deepEqual(R5.P[key],R5.P[a.baseKey],key);
    editions++;
  }
  assert(editions>0);
  console.log('Verified '+editions+' historical player editions across '+H.clubIds.length+' clubs.');
}
if (out) {
  // Only the selected milestone players and existing support pool are needed for these trials.
  const keys = process.env.PH_HISTORY_KEYS?.split(',') || added.map(p=>p.key);
  for (const k of keys) assert(added.some(p=>p.key===k),k);
  const subset = added.filter(p=>keys.includes(p.key));
  source.r2k += '\n;' + history + '\n;PH.RX.players.push(...PH.historySkills.apply(' + JSON.stringify(subset) + '));\n';
  if (live) {
    // history.js also registers these physics/FT inputs outside the card object.
    const tables = {measurements:env.PH.measurements,buildTags:env.PH.buildTags,'R2K.FT':env.PH.R2K.FT};
    for (const [name,table] of Object.entries(tables)) {
      const selected = Object.fromEntries(keys.map(k=>{assert(table[k],k);return [k,table[k]];}));
      source.r2k += '\nObject.assign(PH.'+name+','+JSON.stringify(selected)+');\n';
    }
  }
  const override = process.env.PH_HISTORY_ROUTE;
  if (override) {
    assert(keys.length === 1 && routes.has(override),'route comparison requires one player and a valid route');
    source.r2k += '\nPH.RX.players.at(-1).skill.route='+JSON.stringify(override)+';\n';
  }
  const trial = sample(source, keys, out, pairs, jobs);
  const data={...trial,pairs,engine:'3v3',target:11,override};
  fs.writeFileSync(path.join(out,'history-skills-'+trial.revision+'.json'),JSON.stringify(data,null,2)+'\n');
  const total=k=>trial.results.reduce((n,r)=>n+r[k],0);
  console.log({revision:trial.revision,games:2*total('games'),seen:total('seen'),casts:total('casts'),
    enabledWins:total('enabledWins'),lockedWins:total('lockedWins'),unseen:trial.results.filter(r=>!r.seen).map(r=>r.key)});
}
