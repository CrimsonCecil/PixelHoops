// Exercise scoring boundaries without patching the random generator or normalizing outcomes.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const w = vm.createContext({performance:{now:()=>0},setTimeout(){},clearTimeout(){},addEventListener(){}});
w.window=w;
for (const file of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','team5','career-data']) {
  let source=fs.readFileSync(path.join(__dirname,'..','js',file+'.js'),'utf8');
  if(file==='game') source=source.replace('PH.game = {','PH.qa = {legacyChance, legacyRecovery, startMove}; PH.game = {');
  vm.runInContext(source,w,{filename:file+'.js'});
}
const {T3,game:g,qa,render,careerData}=w.PH, {G}=g;
const all=g.ROSTER.map(k=>g.ARCH[k]).filter(a=>a.team==='LEG');
assert.equal(new Set(all.map(a=>a.skill.name)).size,50);
const positions={};
for(const a of all) {
  const pos=a.pos.split('/').at(-1);
  positions[pos]=(positions[pos]||0)+1;
  const s=a.skill;
  assert.equal(s.id,a.key);
  assert(s.cond && s.eff && s.en);
  if (a.peakSeason) {
    const data=careerData.players[a.key];
    const year=data.regular.seasons.find(row=>row.season===a.peakSeason);
    assert(year && year.gp>0 && year.avg.PTS>0,a.key);
    for (const split of [data.regular,data.postseason]) {
      for (const r of [split.career,...split.seasons]) {
        if (r.year<=1973) assert(r.avg.BLK==null && r.avg.STL==null,a.key+' before STL/BLK');
        if (r.year<=1979) assert(r.avg['3P%']==null,a.key+' before three-point line');
        for(const [field,v] of Object.entries(r.avg)) if(v!=null) assert(v>=0 && v<=100,a.key+' '+field);
      }
    }
  }
}
assert.deepEqual(Object.values(positions),[10,10,10,10,10]);
assert.equal(g.ARCH.drobinson.team==='LEG',false);
assert.equal(g.ARCH.admiral.full,'大卫·罗宾逊');
assert.equal(careerData.players.wilt.regular.career.total.PTS,31419);
assert.equal(careerData.players.kidd.regular.career.total.AST,12091);
function fixture(key,foe='booker') {
  g.seed(7);
  T3.start({target:11,diff:1,clock:24,replay:false,local:-1,
    slots:[key,'kessler','bridges',foe,'sga','bam'].map(arch=>({arch,role:'cpu'}))});
  g.introEnd();
  Object.assign(G,{time:10,off:0,phase:'live',needClear:false});
  const [p,,,d,help]=G.players;
  Object.assign(G.ball,{state:'held',holder:0,dead:false});
  for(const o of G.players) Object.assign(o,{action:null,stun:0,x:6,y:4,vx:0,vy:0,z:0,stam:70,hasBall:o===p});
  Object.assign(p,{opp:d,x:0,y:render.HOOP.y-5,hand:1,handX:.33,face:Math.PI/2,ctrl:'p1'});
  Object.assign(d,{opp:p,x:0,y:p.y+1.4});
  return {p,d,help};
}
for(const close of [false,true]) {
  const {p,help}=fixture('iverson');
  if(close) Object.assign(help,{x:1.2,y:p.y+.5});
  qa.startMove(p,{mx:-1,my:.6},'cross');
  assert.equal(G.stats[p.id].sk,Number(close),'switching hands requires a second defender or a real fake');
  if(close) {
    assert.equal(p.sk.cd,24); assert.equal(p.sk.lastLabel,'答案 · 破夹击');
    assert.equal(p.action.sigMove,'iverson');
  }
}
for (const [key,change,close,earned] of [
  ['rodman',true,false,0],['rodman',false,false,5],['rodman',true,true,5],
  ['moses',true,true,6],['pettit',true,false,0]
]) {
  const {p,d}=fixture(key);
  G.off=change?1:0;
  Object.assign(p,{hasBall:false,x:0,y:render.HOOP.y-1});
  Object.assign(d,{x:close?1:5,y:p.y});
  Object.assign(G.ball,{holder:-1,state:'loose',lastTouch:3,x:p.x,y:p.y,z:1,wasShot:true});
  g.t5.pickup(p);
  const stats=G.stats[p.id];
  assert.equal(stats.reb,1); assert.equal(stats[change?'dreb':'oreb'],1);
  assert.equal(G.needClear,change); assert.equal(p.stam,70+earned);
  assert.equal(stats.sk,Number(earned>0));
  if(earned===5) {
    assert.equal(p.sk.outletUntil,G.time+1.6);
    assert.equal(p.sk.lastLabel,'大虫 · 拼抢');
    assert.equal(G.bpops.at(-1).key,'signature');
  }
}
{
  const {p,d}=fixture('jordan','payton');
  const shot=(a={},e=.24,green=false)=>qa.legacyChance(p,d,a,'shot',5,false,.32,.68,e,green);
  for (const bad of [{alley:{}},{skill:'super'},{shootingFoul:true},{postSignature:true}]) assert.equal(shot(bad),.68);
  G.needClear=true;assert.equal(shot(),.68);G.needClear=false;
  assert.equal(shot({},.7,true),.68);
  assert.equal(G.stats[p.id].sk+G.stats[d.id].sk,0);
  const v=shot();
  assert(Math.abs(v-(.68+.024*.68-.02))<1e-9);
  assert.equal(shot(),.68,'cooldown');
  assert.equal(G.stats[p.id].sk,1);assert.equal(G.stats[d.id].sk,1);
  assert.equal(G.cutin.pid,p.id);
  assert.equal(G.cutin.skill,p.arch.skill.name);
  assert.deepEqual(Array.from(G.bpops.filter(x=>x.key==='signature'),x=>x.name),[d.arch.skill.name]);
  assert.equal(G.stats[d.id].blk,0);
  assert.equal(G.stats[d.id].stl,0);
}
console.log('PASS 50 skills, five balanced slots, historical totals, double team, contested boards and probability bounds');
