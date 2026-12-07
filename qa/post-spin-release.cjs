// 实际 3V3 手柄输入：左右选边不要求两个设备状态恰好出现在同一逻辑帧。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs'), { stage } = require('./spin-footwork.cjs');
const pad = { index:0, connected:true, axes:[0,0,0,0], buttons:Array.from({length:17},()=>({pressed:false,value:0})) };
const ph = load(pad), cfg = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
function stagePost(hz) {
  pad.axes.fill(0); pad.buttons[6].pressed=false; ph.input.read3(true); ph.input.endTick();
  const { p,G } = stage(ph,'clingan',{dt:1/hz,gap:2});
  const actions = [];
  function tick(lt, left=0, right=0, n=1, forward=0) {
    pad.buttons[6].pressed=lt; pad.axes.splice(0,4,left,-forward,right,0);
    for(let i=0;i<n;i++){
      ph.T3.tick(1/hz,{0:ph.input.read3(p.hasBall,true)}); ph.input.endTick();
      if(p.action && p.action!==actions.at(-1)) actions.push(p.action);
    }
  }
  tick(true,0,0,Math.ceil(hz*.45)); assert(p.post && p.hasBall);
  return {p,G,tick,actions};
}
for (const profile of cfg ? [null,cfg] : [null]) {
  ph.TUNE.load(profile||{});
  for (const hz of [30,60,120]) for (const side of [-1,1]) {
    for (const delay of [0,1,Math.floor(hz*.08)]) {
      const {p,tick,actions}=stagePost(hz), back=p.face; tick(false,0,0,delay); tick(false,side);
      const spin=p.action; assert.equal(spin?.kind,'postspin'); assert.equal(Math.sign(spin.dx),side);
      assert(Math.abs(spin.f0-back)<0.04 && side*spin.rot>Math.PI/2,'侧拨从原背打姿态绕这一侧肩转出');
      tick(false,side,0,Math.ceil(spin.T*hz)+5);
      assert(spin.t>=spin.T && actions.length===1 && p.hasBall,'选定肩侧后只走完一次转身');
    }
    {
      const {p,tick,actions}=stagePost(hz);
      tick(true,0,side,Math.max(2,Math.round(.07*hz)));
      const spin=p.action; assert.equal(spin?.kind,'postspin');
      tick(false,0,0,Math.ceil(spin.T*hz)+2);
      assert(spin.t>=spin.T && actions.length===1 && p.hasBall,'短拨回中与 LT 同时松不应取消已起步的转身');
    }
    for (const blocked of ['expired','forward','stun','lost','shot']) {
      const {p,G,tick,actions}=stagePost(hz);
      tick(false);
      if(blocked==='expired') tick(false,0,0,Math.ceil(hz*.20));
      if(blocked==='forward') tick(false,0,0,1,1);
      if(blocked==='stun'){p.stun=.2;tick(false);p.stun=0;}
      if(blocked==='lost'){p.hasBall=false;G.ball.state='loose';G.ball.holder=-1;G.ball.noPick=1;tick(false);p.hasBall=true;G.ball.state='held';G.ball.holder=p.id;}
      if(blocked==='shot'){pad.buttons[2].pressed=true;tick(false,side);pad.buttons[2].pressed=false;}
      tick(false,side,0,3);
      assert(!actions.some(a=>a.kind==='postspin'),blocked+' 不得再用此前松开的背打键转身');
    }
  }
  console.log('PASS '+(profile?'C1':'默认')+'：30/60/120 Hz，两侧即时或稍后选边、短拨同步松手及中断。');
}
