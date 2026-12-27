// node qa/brain-handoff-lane.cjs [--profile file]
// 比蒂从弧顶递球。镜像六人站位，接球后只按实际位移核对哈登有没有立即拉回。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G} = game, {T} = T3;
const keys = ['hbeatyze01','harden','mccollum','clingan','scoot','avdija'];
const at = [[0,4.65],[-3.6,6.35],[6.8,9],[0,7],[-3.24,8.7],[6.12,10.5]];

function measure(side) {
  const tick = T3.tick;
  let pass, flight = false, start, elapsed = 0, peak = 0, reverse = 0, gain = 0;
  T3.tick = function (...args) {
    const before = T.pass, time = G.time;
    const result = tick.apply(this,args);
    if (G.time === time || elapsed >= .75 - 1e-6) return result;
    const [giver,receiver] = G.players;
    if (!pass && T.pass) {
      pass = T.pass;
      assert(pass.from === giver && pass.to === receiver && pass.route?.handoff === side,
        '必须在指定侧由比蒂递给哈登');
      assert(Math.hypot(giver.x-receiver.x,giver.y-receiver.y) < 1.7, '必须贴近后再送球');
    }
    if (pass && T.pass === pass && pass.t >= 0 && G.ball.state === 'pass') flight = true;
    if (!start && pass && before === pass && T.pass !== pass) {
      assert(flight && T3.holder() === receiver && T.lastPass?.exchange && T.lastPass.from === giver,
        '实际出球并完成手递手交接');
      assert(side*receiver.vx > 2, '接球时已向递手出口移动');
      start = {t:G.time,x:receiver.x,d:game.distHoop(receiver)};
    }
    if (start) {
      assert(T3.holder() === receiver && receiver.hasBall, '接稳后继续持球过肩');
      elapsed = G.time-start.t;
      const u = side*(receiver.x-start.x);
      peak = Math.max(peak,u);
      reverse = Math.max(reverse,peak-u);
      gain = Math.max(gain,start.d-game.distHoop(receiver));
    }
    return result;
  };
  try { stage({keys,at,side,seed0:19201}); }
  finally { T3.tick = tick; }
  assert(elapsed >= .75-1e-6, '必须看到交接后完整的 0.75 秒');
  return {side,peak,gain,reverse};
}

const cases = [1,-1].map(measure);
for (const r of cases) {
  assert(r.reverse < .7, '交接后不能立刻反向拉回 '+JSON.stringify(r));
  assert(r.peak > 1.25 && r.gain > .85, '必须沿出口过肩，并向篮下推进 '+JSON.stringify(r));
}
console.log('PASS 左右手递手接稳后过肩推进', cases);
