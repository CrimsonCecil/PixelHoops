// node qa/brain-arc-reads.cjs [--profile file]
// 同站位换球员、同一后撤换追防。只布置初态和收脚时对手的反应，出招、位移、投传均来自真实比赛。
'use strict';
const assert = require('node:assert/strict');
const {trial} = require('./brain-handles.cjs');
const {game,T3} = PH, {G} = game;
const base = {arch:'harden',depth:5.55,y:1.52};
const arc = m => m.k === 'stepback' && !game.isThree(m.x,m.y) &&
  game.isThree(m.x+m.dx,m.y+m.dy) && m.duration > 8;
for (const arch of ['holiday','luka','clingan']) {
  const r = trial({...base,arch});
  assert.notEqual(r.moves[0]?.k,'stepback','相同站位保留不同的第一拍');
}
const two = trial({...base,y:3.2,vy:1.6,depth:5.6});
assert(arc(two.moves[0]),'放出的长两分，专属射手可以退到弧线外');
const past = trial({...base,y:-.8,depth:5.85});
assert(!past.moves.some(m=>m.k==='stepback') && past.result==='layup','已经过肩且没有人补防，直接上篮');
for (const option of [{clock:1.2},{dead:true},{tired:true},{trap:true}]) {
  assert.notEqual(trial({...base,...option}).moves[0]?.f,0,'读秒、停球、疲劳和受夹不可硬撤');
}
for (const vx of [-2.4,2.4]) {
  const r = trial({...base,depth:6.5,y:1.8,vx});
  const m = r.moves[0];
  assert(arc(m) && m.dx*vx<0,'根据领防横移选择斜撤落点');
}

function react(gap,side,vy) {
  const tick=T3.tick;
  let landing;
  T3.tick=function(...args) {
    const [h,,,q]=G.players, step=h.action?.kind==='stepback';
    const result=tick.apply(this,args);
    if (!landing && step && h.action?.kind!=='stepback') {
      const d=game.distHoop(h), u={x:-h.x/d,y:(game.t5.HOOP.y-h.y)/d};
      landing={x:h.x,y:h.y,d};
      Object.assign(q,{x:h.x+u.x*gap+side,y:h.y+u.y*gap,vx:0,vy,speed:Math.abs(vy),stun:0,action:null,z:0,vz:0});
    }
    return result;
  };
  try {
    const r=trial(base);
    const m=r.moves[0];
    assert(landing && arc(m) && landing.d>7 && landing.d<7.6,'实际收脚落在三分线外且在射程内');
    if (r.moves[1]) assert(r.moves[1].f-m.f-m.duration>=8,'撤步收稳才能反方向启动');
    return {landing,r};
  } finally { T3.tick=tick; }
}
const drop=react(3.25,0,0);
assert(drop.r.result==='shot' && drop.r.acts.some(a=>a.v==='stepback') && drop.r.fga===1,'防守不追时有真实后撤投篮');
const rush=[react(1.1,.55,-2),react(1.35,-.88,-2.5),react(1.2,.12,-4)];
for (const {landing,r} of rush) {
  assert.deepEqual(landing,drop.landing);
  assert(r.moves.length>1 && !r.acts.some(a=>a.f<32&&a.v==='stepback'),'扑到身前后不强投');
  const end=r.moves[0].f+r.moves[0].duration;
  assert(r.frames.some(p=>p.f>end && p.f<=end+80 && game.distHoop(p)<landing.d-.5),'收脚之后再向前突');
}
console.log('后撤读防通过',rush.map(({r})=>[r.moves.map(m=>m.k),r.result]));
