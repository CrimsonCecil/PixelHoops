'use strict';
const assert=require('node:assert/strict');
const {stage,start}=require('./brain-teamwork.cjs');const {game:g,T3,PT}=PH,{G,t5:A,ARCH:a}=g;
// 同一个投篮点、相同防守距离与体力，比较真正进入投篮判定的干扰。
function defense(key){
 start(['curry','rip','gobert',key,'rallen','jjj'],'auto',84);A.checkStep(2);
 const s=G.players[0],d=G.players[3];Object.assign(s,{x:0,y:5.5,z:0,action:null,stam:100});
 Object.assign(d,{x:0,y:7.3,z:0,stun:0,action:null,stam:100,stance:true,off:false});
 return {key,def:d.r.def,lat:d.r.lat,dcon:d.r.dcon,stl:d.r.stl,contest:A.contestInfo(s,d,'shot').c};
}
const bruce=defense('hbowenbr01'), ray=defense('rallen');
assert.equal(a[bruce.key].ovr,84);
assert.equal(Math.round(bruce.def*99),94);
assert.equal(Math.round(bruce.stl*99),61);
assert(bruce.lat>ray.lat && bruce.contest>ray.contest && bruce.stl===ray.stl);
assert.equal(defense('y2006SAS_hbowenbr01').def,bruce.def);
assert.equal(defense('hbowenbr02').def,.61); // Brian Bowen II
assert.equal(defense('hbowenry01').def, .69); // Ryan Bowen
assert(defense('hbattish01').def>=.8 && defense('hprincta01').def>=.8);
console.log({bruce,ray});

for(const key of ['rip','y2005DET_rip']) assert.equal(PT.of(a[key]).name,'跑动中投');
assert.equal(PH.history.legendGroup(a.rip),'pull');
assert.equal(PH.history.legendGroup(a.rallen),'shoot');
assert.equal(PT.of(a.rallen).name,'三分射手');

const at=[[1.3,5.7],[.3,10],[5.5,8.6],[1.55,6.55],[-5.55,9.3],[5.3,9.3]];
function possession(key,side){
  return stage({keys:['haliburton',key,'strus','kgeorge','nurkic','jjj'],at,seed0:7164,side,run(){
    const p=G.players[1], result={key,side,run:0};
    for(let f=0;f<230 && G.phase==='live' && G.off===0;f++){
      const {x,y}=p;
      T3.tick(1/60,{});
      if(T3.T.brain.last?.[1]?.route==='elbow') result.elbow=true;
      if(!p.hasBall && result.catch==null)result.run+=Math.hypot(p.x-x,p.y-y);
      if(p.hasBall && result.catch==null)Object.assign(result,{catch:f,x:p.x,y:p.y,curl:p.sk.curl!=null});
      if(p.action?.type==='shot' && result.start==null)Object.assign(result,{start:f,skill:p.action.skill});
      if(G.stats.some(s=>s.fga))break;
    }
    assert.equal(G.stats[1].fga,1,JSON.stringify(result));
    return {...result,pts:G.stats[1].tpa?3:2};
  }});
}
for(const side of [1,-1]){
  const r=possession('rip',side);
  console.log(r);
  assert(r.run>3.5 && r.elbow && r.curl && r.skill==='rip' && r.pts===2 && r.start===r.catch+1);
}
const outside=possession('rallen',1);
assert(!outside.elbow && outside.pts===3);

// 空位跑动接球可用专属。原地等球、接球前或起手前被追上都不应触发。
stage({keys:['rip','haliburton','strus','kgeorge','nurkic','jjj'],at:[[2.3,7.6],[0,5],[5,11],[5,6],[-5,10],[6,10]],run(){
  const p=G.players[0],d=G.players[3];
  Object.assign(p,{lastMoveT:0,catchDribbled:false});
  function catchAndShoot(length){
    p.sk.route=length;
    A.legendCatch(p);
    return A.legendShot(p);
  }
  assert.equal(catchAndShoot(0),null);
  assert.equal(catchAndShoot(2),'rip');
  Object.assign(d,{x:p.x,y:p.y+.65});
  assert.equal(A.legendShot(p),null);
  assert.equal(catchAndShoot(2),null);
  assert.equal(p.sk.curl,null);
}});

T3.stop();
PH.manager.cancel();
for(const key of ['rip','rallen']){
  g.newGame({mode:'2p',arch0:key,arch1:'gobert',target:11});
  const p=G.players[0];
  for(const kind of ['mid','three']){
    const green=()=>g._qa.greenWidth(p,p.r[kind],0,kind);
    p.hc=0;
    p.gotT=G.time;
    const early=green();
    p.gotT=-9;
    const bonus=(key==='rip')===(kind==='mid') ? 1.08 : 1;
    assert(Math.abs(early/green()-bonus)<1e-9,key+' '+kind);
  }
}
console.log('PASS 外防、跑动中投与接投区域');
