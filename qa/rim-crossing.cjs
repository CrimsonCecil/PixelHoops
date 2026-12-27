// node qa/rim-crossing.cjs  同一扣篮，正面迎上后两人的脚下投影交叉。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({console, setTimeout(){}, performance:{now:()=>0}});
ctx.window = ctx;
for (const name of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','game','b5']) {
  let code = fs.readFileSync(path.resolve(__dirname,'../js/'+name+'.js'),'utf8');
  if (name === 'game') code = code.replace('PH.game = {','PH.rimQA = {makePlayer,tryBlock,blockContact,randomState:()=>seed}; PH.game = {');
  vm.runInContext(code,ctx,{filename:name+'.js'});
}
const {PH} = ctx, {game, rimQA:qa} = PH, {G,t5:A,_dbg:dbg} = game;
function pair(defender) {
  const h = qa.makePlayer(0,'shaq','p1'), d = qa.makePlayer(1,defender,'p2');
  A.begin([h,d],{half:true,clock:14,target:21});
  Object.assign(h,{tm:0,opp:d,x:0,y:A.HOOP.y-3.6,vy:5.5,speed:5.5,hasBall:true});
  Object.assign(d,{tm:1,opp:h,x:0,y:A.HOOP.y-.32,face:-Math.PI/2,stance:true});
  h.sk.cd=d.sk.cd=99;
  Object.assign(G,{time:1,fouls:true,travel:true});
  Object.assign(G.ball,{holder:0,state:'held',x:h.x,y:h.y,z:1});
  return [h,d];
}
// 真实脚步、起跳、手位和结算。换防守人，保留同一组进攻种子。
function play(defender) {
  let blocked=0, made=0;
  for (let i=0; i<32; i++) {
    const [h,d]=pair(defender);
    game.seed(101+i*12734);
    assert.ok(dbg.startFinish(h,{mx:0,my:1,finishPick:{v:'dunk'}},'planned','a2'));
    let air=0;
    for (let f=0; f<120 && !G.lastShot && G.phase==='live'; f++) {
      const o=A.zeroInp(), g=A.zeroInp();
      o.a2=!!h.action?.inSteps;
      g.a3=true;
      g.a1=h.action?.type==='dunk' && !h.action.inSteps && air++===4;
      A.step([o,g],1/60);
    }
    blocked+=G.stats[d.id].blk;
    made+=G.stats[h.id].fg;
  }
  return {blocked,made};
}
// 固定一个合法起跳，只改变两人交叉距离、起跳对象、扣篮方向或球离手的距离。
function probe(gap,{behind,other,reverse,miss,farRim,alley,skill,reb,sealed}={}) {
  const [h,d]=pair('ad');
  h.y=A.HOOP.y-(behind ? .15 : 1.6);
  h.vy=0;
  const a=h.action={type:'dunk',v:reverse?'reverse':'two',inSteps:false,run0:1,alley,skill};
  dbg.startBlock(d,A.zeroInp());
  assert.equal(d.action.rel>0,!behind);
  const sh=other?{...h,id:2}:h;
  Object.assign(sh,{y:A.HOOP.y-(farRim ? 1.2 : .12),z:1.4});
  if (reb) d.action.reb=true;
  if (sealed) d.seal=G.time+1;
  Object.assign(d,{y:sh.y-gap,z:1.05});
  Object.assign(d.pose,{aRp:Math.PI,aRe:0,aRq:0,reachR:1});
  const [x,y,z]=PH.rig(d).handR, ball={x,y,z:z+(miss ? .4 : 0)};
  assert.equal(qa.blockContact(d,ball),!miss);
  let hits=0;
  for(let i=0;i<128;i++) {
    const attempt=sh.action={...a};
    game.seed(123+i*12734);
    const check=()=>qa.tryBlock(sh,d,'dunk',.35,null,ball,attempt,0);
    if(check())hits++;
    const before=qa.randomState();
    assert.equal(check(),false);
    assert.equal(qa.randomState(),before,'同一防守人只判一次');
  }
  return hits;
}
const near=probe(.34), far=probe(.49), big=play('shaq'), small=play('curry');
console.log({near,far,big,small});
assert.ok(near>far && far>0,'正面起跳近筐交叉，距离越远越难封盖');
for (const key of ['behind','other','reverse','miss','farRim','alley','skill','reb','sealed']) {
  assert.equal(probe(.4,{[key]:true}),0,key);
}
assert.equal(probe(.6),0);
assert.ok(big.blocked>small.blocked && big.made<small.made && big.made>0,'护框能力应兑现，同时保留强扣');
