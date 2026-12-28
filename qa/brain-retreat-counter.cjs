// node qa/brain-retreat-counter.cjs [--profile file] [--form file]
// 同站位换持球人，实际后撤落地时布置一次防守反应。另设合球对照，之后全部交还比赛引擎。
'use strict';
const assert = require('node:assert/strict');
const {trial} = require('./brain-handles.cjs');
const {game,T3} = PH, {G} = game;
const form = process.argv.indexOf('--form');
if (form>=0) require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));

const start = {depth:5.85,y:1.79,vy:-2.5};
// 12 月 28 日普里查德等人的录像，帧 3051 和 3097。取巴特勒两次撤步落地时领防的相对位置与实际速度。
const chase = [[-.387,1.005,3.678,-1.620],[.674,.943,-3.936,-.891]];
const drop = [0,3.5,0,2], rush = [0,3.5,0,-2];

function react(arch,[x,y,vx,vy],mode='live') {
  const tick = T3.tick;
  let landing;
  T3.tick = function(...args) {
    const [h,,,q] = G.players, before = h.action;
    const result = tick.apply(this,args);
    if (!landing && before?.kind==='stepback' && before!==h.action) {
      assert(h.hasBall && !h.dribDead && !h.gather && h.z===0,'后撤落地仍可继续运球');
      landing = {x:h.x,y:h.y,d:game.distHoop(h),hand:h.hand};
      Object.assign(q,{x:h.x+x,y:h.y+y,vx,vy,speed:Math.hypot(vx,vy),action:null,stun:0,z:0,vz:0});
      if (mode==='help') Object.assign(G.players[5],{x:h.x+.75,y:h.y+.95,vx:0,vy:-2,speed:2,action:null,stun:0,z:0,vz:0});
      if (mode==='dead') Object.assign(h,{dribDead:true,gather:true,gaUsed:true});
    }
    return result;
  };
  try {
    const r = trial({...start,arch}), [step,next] = r.moves;
    assert(step?.k==='stepback' && step.duration>8 && landing && landing.d>start.depth+1 && game.isThree(landing.x,landing.y),
      arch+' 实际撤到线外');
    if (r.result==='pass') {
      const to = G.players[r.to];
      for (let i=0;i<75 && T3.T.pass && G.phase==='live';i++) T3.tick(1/60,{});
      assert(to.hasBall && T3.T.lastPass?.to===to && T3.T.lastPass.from===G.players[0],arch+' 传球要由接应人接稳');
    }
    const end = step.f+step.duration;
    const advance = r.frames.filter(p=>p.f>end && p.f<=end+50).map(p=>landing.d-game.distHoop(p));
    return {landing,end,next,r,gain:Math.max(0,...advance),tpa:G.stats[0].tpa,pts:G.ball.shot?.pts};
  } finally { T3.tick=tick; }
}

for (const arch of ['harden','luka']) {
  const open = react(arch,drop), {r,end} = open;
  assert(!open.next && r.acts[0]?.v==='stepback' && r.acts[0].f<=end+10 && r.result==='shot' &&
    r.fga===1 && open.tpa===1 && open.pts===3,arch+' 沉退时抓住窗口，后撤三分离手并记账一次');
  const runs = [rush,...chase].map(def=>react(arch,def));
  for (const {landing,next,r,gain,end:at} of runs) {
    assert.deepEqual(landing,open.landing);
    assert.equal(at,end);
    assert(next && next.k!=='stepback' && next.f>=at+10 && next.f<=at+25 && next.duration>0,
      arch+' 追防到位时先收脚，再实际运球启动');
    assert(!r.acts.some(a=>a.f<next.f) && gain>.5,arch+' 扑防能追到离手点时，不能原地合球或只横移');
    assert(r.fga===1 || r.result==='pass',arch+' 推进后有真实出手或出球');
  }
  for (const [i,[,,vx]] of chase.entries()) {
    const {next} = runs[i+1];
    assert(next.dx*vx<0 && next.dy>.3,arch+' 追防人横移后，应向另一肩斜前突破');
  }
  const help = react(arch,drop,'help');
  assert.deepEqual(help.landing,open.landing);
  assert(help.next && !help.r.acts.some(a=>a.f<help.next.f),arch+' 领防沉退但协防扑到，保留运球');
  const dead = react(arch,[-.6,1,0,-2],'dead');
  assert.deepEqual(dead.landing,open.landing);
  assert(!dead.next && dead.r.commands===1 && dead.r.result==='pass' && !dead.r.fga,arch+' 已合球要找接应，不能再运');
  console.log(arch,'沉退后三分出手',open.tpa,'追防后向筐推进（米）',runs.map(t=>+t.gain.toFixed(2)),
    '后续',runs.map(t=>t.r.result));
}
const big = trial({...start,arch:'robwilliams'});
assert(!big.moves.length,'同站位低控球内线保留自己的起步');
const dead = trial({...start,arch:'luka',dead:true});
assert(!dead.commands && !dead.moves.length,'合球后不能恢复运球');
