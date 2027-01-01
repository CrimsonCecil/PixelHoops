// node qa/charge-slide.cjs [--profile C1.json]
// 首帧包含普通实体分离，此后按真实球场坐标和录像帧复核受撞者后坐、滑停与换边。
'use strict';
const assert=require('node:assert/strict'), trial=require('./manager-charge.cjs');
require('./brain-patience.cjs');
require('../js/managerjump.js');

function fall(cfg={}) {
  const frames=[];
  let recorded=0;
  const play=trial(PH,{key:'lebron',def:'hlowryky01',...cfg},(f,G)=>{
    if(!G.foulStop?.charge)return;
    const d=G.players[G.foulStop.id], o=G.players[G.foulStop.offender];
    const a=frames[0] || d, dx=d.x-a.x, dy=d.y-a.y;
    const dist=dx*d.knockDx+dy*d.knockDy;
    assert(Math.abs(dx*d.knockDy-dy*d.knockDx)<1e-6,'偏离受撞法线');
    assert(dist+1e-6>=(frames.at(-1)?.dist??0),'撞退后回弹');
    if(frames.length)assert(Math.abs(d.face-a.face)<1e-6,'滑倒时转身');
    const snap=G.rec.at(-1);
    if(snap?.t===G.time && snap.p[o.id].chargeVictim===d.id) {
      recorded++;
      assert.equal(snap.p[d.id].x,d.x);
      assert.equal(snap.p[d.id].y,d.y);
    }
    frames.push({f,x:d.x,y:d.y,face:d.face,dist});
  });
  assert(recorded>5,'录像未连续记录造撞停表');
  assert(play.called && play.caught>play.restart);
  assert.deepEqual(play.stats,[1,1,0,0,0]);
  const last=frames.at(-1);
  assert(Math.abs(last.dist-frames[30].dist)<1e-6);
  console.log(cfg, last.dist.toFixed(3),play.restart,play.caught);
  return {d:last.dist,frames,play};
}
const hit=fall(), a=hit.frames;
assert(hit.d>.75 && hit.d<1.2);
assert(a[6].dist>a[12].dist-a[6].dist && a[18].dist<a[28].dist,'先退开，坐地后仍滑行');
for (const angle of [.8,-.8]) {
  const side=fall({angle});
  assert(Math.sign(side.frames.at(-1).x)===Math.sign(angle));
  assert(Math.abs(side.d-hit.d)<1e-5);
}
assert(hit.d>fall({key:'curry'}).d && hit.d>fall({def:'holiday'}).d);
assert(hit.d>fall({speed:4}).d);
assert(Math.abs(fall({angle:Math.PI/2,x:7.22}).d-.28)<1e-6);
assert(Math.abs(fall({angle:0,behind:1.06}).d-(1.06-PH.game.K.bdR))<1e-6);
for(const cfg of [{runner:true},{finish:'layup',gap:.85},{finish:'dunk',gap:.95},{finish:'layup',airLay:true}])
  assert(fall(cfg).d>.3);
for(const mode of ['late','arc','off'])assert(!trial(PH,{key:'lebron',def:'hlowryky01',mode}).called);
