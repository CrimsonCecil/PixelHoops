// node qa/charge-brake.cjs [--profile C1.json]
// 在同一次造撞停表中核对双方位移、身体反应、录像和换边，不手动触发姿势。
'use strict';
const assert = require('node:assert/strict');
const trial = require('./manager-charge.cjs');
require('./brain-patience.cjs');
require('../js/managerjump.js');

function run(options={}) {
  const frames=[];
  let restart, recorded=0;
  const cfg={key:'lebron',def:'hlowryky01',seed:713,...options};
  const play=trial(PH,cfg,(f,G)=>{
    const [p,,,d]=G.players, a=p.pose;
    if(G.phase==='check') restart??={f,lean:a.lean,leg:Math.abs(a.lA-a.rA)};
    if(!G.foulStop?.charge)return;
    const snap=G.rec.at(-1);
    if(snap?.t===G.time && snap.p[p.id].chargeVictim===d.id) {
      assert.equal(snap.p[p.id].x,p.x);
      assert.equal(snap.p[p.id].pose.lean,a.lean);
      recorded++;
    }
    frames.push({f,x:p.x,y:p.y,z:p.z,lean:a.lean,legs:a.rA-a.lA,arms:a.aLq+a.aRq,
      dx:d.x,dy:d.y,gap:Math.hypot(p.x-d.x,p.y-d.y)});
  });
  assert(play.called && play.offender===0 && play.victim===3 && play.caught>restart.f);
  assert.deepEqual(play.stats,[1,1,0,0,0]);
  if (cfg.runner) assert.deepEqual(play.carrierStats,[0,0]);
  assert(recorded>5);
  const a=frames[0], b=frames.at(-1), slide=Math.hypot(b.dx-a.dx,b.dy-a.dy);
  const low=Math.min(...frames.map(r=>r.lean)), high=Math.max(...frames.map(r=>r.lean));
  assert(low<-.10 && high>.4 && Math.max(...frames.map(r=>r.arms))>1.4);
  assert(restart.lean<.25 && restart.leg<.25,'回合结束仍未收住脚步');
  if(!cfg.behind)assert(slide>=.6-1e-6 && slide<=1.2+1e-6);
  console.log(options, {slide,advance:b.y-a.y,lean:[low,high],restart});
  return {frames,slide,advance:b.y-a.y,low,high};
}
const normal=run(), small=run({def:'trae'}), big=run({def:'shaq'});
assert(small.slide>normal.slide && normal.slide>big.slide);
assert(small.advance>normal.advance && normal.advance>big.advance && big.low<small.low);
assert(normal.advance>0 && normal.advance<.4);
assert(normal.frames[8].legs*normal.frames[18].legs<-.4,'左右脚未交替撑地');
assert(run({key:'curry'}).slide<normal.slide);
const blocked=run({angle:0,behind:1.06});
assert(blocked.slide<.6 && blocked.frames.at(-1).gap>=PH.game.K.bdR-1e-6);
run({runner:true});
run({finish:'dunk',gap:.95});
const air=run({finish:'layup',airLay:true}).frames;
const land=air.findIndex(q=>q.z===0);
assert(land>10 && air.slice(0,land).every(q=>Math.abs(q.x-air[0].x)<1e-6),'空中不能迈出侧步');
assert(Math.abs(air.at(-1).x-air[0].x)>.1);
