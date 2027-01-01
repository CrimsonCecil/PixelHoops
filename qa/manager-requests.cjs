// node qa/manager-requests.cjs  由真实大脑产生要球，不能只向播放器注入一条口令。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const {T3,game:{G}}=PH,{T}=T3;
const seen=new Set(), pick=['pickComing','screenReady','roll','pop'];
for(const [seed,keys] of [
  [6060,['curry','jgreen','markkanen','holiday','lebron','robwilliams']],
  [6107,['nash','portis','porzingis','kgeorge','klay','jjj']],
  [6154,['holiday','strus','robwilliams','lebron','curry','jokic']]
]){
  start(keys,'auto',seed);
  assert(T.manager && T.brain && G.players.every(p=>p.ctrl==='cpu'));
  for(let frame=0;frame<27000 && G.phase!=='over';frame++){
    const prior=G.teamAsk;
    T3.tick(1/60,{});
    const c=G.teamAsk;
    if(!c || c===prior || !['open','cut','seal','corner',...pick].includes(c.kind))continue;
    const p=G.players[c.from], h=G.players[c.to];
    assert.equal(p.tm,0);
    assert.notEqual(p,h);
    assert.equal(h.tm,0);
    assert.equal(h.hasBall,true);
    assert.equal(G.needClear,false);
    assert.notEqual(p.callT,c.at,'不能把经理人喊话当成举手或传球加分');
    assert.equal(T3.teamAskFor(G,0),null);
    assert.equal(T3.teamAskFor(G,3,true),null);
    assert.equal(T3.teamAskFor(G,0,true),c);
    if(c.kind==='cut')assert(['cut','postCut'].includes(T.brain.last[p.id].route));
    if(c.kind==='corner'||c.kind==='open')assert(PH.game.isThree(p.x,p.y));
    if(c.kind==='seal')assert(PH.game.distHoop(p)<3.2);
    if(pick.includes(c.kind)){
      const route=T.brain.last[p.id];
      if(c.kind==='screenReady'){
        assert(p.screen3 && T.pick?.s===p && T.pick.h===h && !T.pick.offball);
      }else{
        assert.equal(route.kind,'move');
        assert.equal(route.route,c.kind==='pickComing'?'ballScreen':c.kind);
        if(c.kind==='pickComing')assert.equal(route.forPlayer,h.id);
      }
    }
    seen.add(c.kind);
  }
}
assert.deepEqual([...seen].sort(),['corner','cut','open','seal',...pick].sort());
console.log('PASS: manager AI generated home-team voice requests',...seen);

// 在同一结算入口区分普通扣篮、已判定隔扣和绝杀。清球违例不能播得分台词。
function finish(name,points=0,clear=false){
  start(['giannis','curry','nash','lebron','jokic','holiday'],'auto',6060);
  PH.game.t5.checkStep(2);
  Object.assign(G,{phase:'live',off:0,score:[points,0],chk:null,needClear:clear});
  const requests=[];
  PH.audio={play(){},vo:(k,e)=>requests.push([k,e])};
  try{PH.game.t5.scoreBy(0,2,'dunk',name);}
  finally{delete PH.audio;}
  assert.equal(G.score[0],points+(clear?0:2));
  return requests;
}
assert.deepEqual(finish('双手暴扣'),[['giannis','dunk']]);
assert.deepEqual(finish('隔人暴扣'),[['giannis','poster']]);
assert.deepEqual(finish('隔人暴扣',20),[['giannis','clutch']]);
assert.deepEqual(finish('隔人暴扣',0,true),[]);
console.log('PASS: dunk, poster, winning dunk and uncleared shot');
