const assert = require('node:assert/strict');
const {load} = require('./replay-record.cjs');
const {stage} = require('./t3-catch-choices.cjs');
function scene(mode,manager=true,step=0) {
  let n=17;
  const PH=load(null,()=> (n=(Math.imul(n,1664525)+1013904223)>>>0) / 2**32);
  const state=stage(PH,'front',11);
  const {G,T,p,d,wing,help,T3,dt}=state;
  const put=(q,x,y,vx=0,vy=0)=>Object.assign(q,{x,y,vx,vy,speed:Math.hypot(vx,vy)});
  const events=[];
  T.decisionTest=e=>{if(e.player===p.id)events.push(e)};
  if(manager) {
    // 只在测试中把真实教练装到已复位的接球场景，防守人按用例固定站位。
    const fs=require('node:fs'), vm=require('node:vm'), data=new Map();
    vm.runInNewContext(fs.readFileSync(require.resolve('../js/manager.js'),'utf8'),{
      window:{PH}, localStorage:{getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v)}
    });
    const m=PH.manager;
    for(let i=0; i<3; i++) m.choose(m.get().pack[0]);
    assert.ok(m.plan({core:0,attack:'cut',defense:'auto'}));
    T.manager=m.begin().bench;
  }
  T.nextPick=Infinity;
  if(['close','crowd','shoot','clear','clock'].includes(mode)){
    put(d,-1.45,6.55,5,-4);
    if(mode==='crowd') put(help,1.1,6.8);
    if(mode==='shoot') put(d,-3,10);
    if(mode==='clear') G.needClear=true;
    if(mode==='clock') G.shotClock=1.3;
  } else {
    T.nextPass=0;T.acquired=G.time-0.8;
    wing.ctrl='cpu'; // 经理人的接应人自己跑位。
    put(p,0,5.25+step);put(d,-1,6.5);put(help,5.6,10);
    put(wing,2.6,9.6,-2.5,4.5);wing.cutUntil=G.time+1.1;
    if(mode==='blocked')put(help,1.18,7.55);
    if(mode==='away')put(wing,2.6,9.6,2.5,-4.5);
    if(mode==='roll'){
      wing.cutUntil=0;
      T.pick={h:p,s:wing,d,phase:'roll',at:G.time,until:G.time+1,spot:{x:1,y:11.5},nextLook:G.time+.18};
    }
  }
  T3.tick(dt,{});
  return {choice:events[0].choice, reason:events[0].reason, action:p.action?.type, thrown:T.pass?.kind, dy:p.vy};
}
const rush=scene('close');
assert.equal(rush.reason,'迎着扑防攻空侧');
assert.ok(rush.dy>0);
assert.equal(scene('close',false).choice,'wait');
assert.equal(scene('crowd').choice,'wait');
assert.equal(scene('shoot').action,'shot');
assert.equal(scene('clock').action,'shot');
assert.equal(scene('clear').choice,'clear');
for(const type of ['cut','roll']){
  const move=scene(type);
  assert.equal(move.thrown,'chest','五米外的开阔路线直接传到身前');
  assert.equal(move.reason,type==='cut'?'提前给到空切':'提前给到顺下');
}
const near=scene('roll',true,1);
assert.equal(near.reason,'提前给到顺下');
assert.equal(near.thrown,'bounce','近身顺下击地快一拍');
assert.equal(scene('blocked').thrown,undefined);
assert(!scene('away').reason.startsWith('提前给到'));
assert.notEqual(scene('away').thrown,'bounce');
console.log('PASS 经理人接球攻扑防、协防封路、空位接投、清球、读秒、顺下和空切传球、普通模式隔离。');
