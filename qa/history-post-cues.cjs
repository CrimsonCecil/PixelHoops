// node qa/history-post-cues.cjs
// Exercise the real shot tables and probability calculation. Expose them only in this test's in-memory game.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const env = {PH:{}, performance, setTimeout(){}, clearTimeout(){}, addEventListener(){}};
env.window = env;
const scripts = 'tune tape ptype bound-defaults bound-ink render roster measurements r5 r2k history-data history-skills history-looks history game b5 team5 team3';
for (const name of scripts.split(' ')) {
  let text = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
  if (name === 'game') text = text.replace('PH.game = {', 'PH.probe = {legacyChance, SV, LVR}; PH.game = {');
  new Function('window','PH', text)(env, env.PH);
}
const {game, T3, history, probe:{legacyChance, SV, LVR}} = env.PH;
const {G} = game;
const hookCards = new Set('kareem hgilmoar01 hlaniebo01 hparisro01 hhagancl01 hlovelcl01 hjohnsne01 hhoubrbo01 hmikange01'.split(' '));
const cards = game.ROSTER.filter(k=>game.ARCH[k].skill?.route==='post');
for (const k of hookCards) assert(cards.includes(k), k);
const season = history.stops.get('hmikange01')[0];
const seasonCard = history.eraRoster(season).find(k=>game.ARCH[k].baseKey==='hmikange01');
assert(seasonCard);
let tested=0;
for (const key of [...cards, seasonCard, 'henglial01']) {
  game.seed(23);
  T3.start({target:11,diff:1,clock:24,replay:false,local:-1,
    slots:[key,'white','bridges','bam','sga','booker'].map(arch=>({arch,role:'cpu'}))});
  game.introEnd();
  const p=G.players[0], d=G.players[3], skill=p.arch.skill;
  const original=JSON.stringify(skill), specific=hookCards.has(p.arch.baseKey || key);
  Object.assign(G,{phase:'live',needClear:false});
  const shot=(kind,V,dist,cue,v,name)=>{
    G.time+=25; G.cutin=null; G.bpops=[]; p.sk.cd=0;
    const before=G.stats[p.id].sk;
    const attempt=()=>legacyChance(p,d,{V,v,name},kind,dist,false,.15,.60,.14,false);
    const prob=attempt();
    assert.equal(prob,cue ? .60+.024*(1-.15) : .60,key);
    assert.equal(attempt(),.60,key); // no repeat during cooldown
    assert.equal(G.stats[p.id].sk,before+Number(!!cue),key);
    assert.equal(!!G.cutin,!!cue,key);
    assert.equal(G.bpops.length,0,key);
    assert.equal(JSON.stringify(skill),original,key);
    if (!cue) return;
    assert.equal(p.sk.cd,24,key);
    assert.equal(p.sk.lastLabel,skill.name,key);
    assert.equal(G.cutin.skill,skill.name,key);
    assert.equal(G.cutin.en,specific && cue!==skill.name?cue:skill.en,key+' '+kind);
    tested++;
  };
  if (key==='henglial01') {
    shot('shot',SV.pullup,4,skill.name);
    continue;
  }
  for(const mode of ['t3','cpu']) {
    G.mode=mode;
    shot('shot',SV.hook,3.2,skill.name);
    shot('shot',SV.drophook,3.2,skill.name);
    shot('shot',SV.postfront,3.2,'前转身跳投');
    shot('shot',SV.spinfade,3.2,'转身后仰');
    shot('shot',SV.set,2.4,'定点跳投');
    shot('lay',LVR.normal,1,'上篮');
    shot('lay',LVR.floater,2,'抛投');
    shot('lay',LVR.reverse,1,'反篮');
    shot('dunk',undefined,.4,'双手暴扣','two');
    shot('dunk',undefined,.4,'篮下扣篮');
    shot('dunk',undefined,.4,'原地双手扣','two','原地双手扣');
    shot('dunk',undefined,.4,'原地单手扣','one','原地单手扣');
    shot('dunk',undefined,.4,'沉底暴扣','two','沉底暴扣');
    shot('shot',SV.set,2.45,null);
  }
  G.mode='t5';
  shot('shot',SV.postfront,3.2,null);
}
console.log({postCards:cards.length,hookCards:hookCards.size,seasonCard,tested});
