// node qa/block-flight.cjs [--profile c1.json]
// 固定攻方普通上篮输入。防守由三对三大脑决定，盖帽以记账、升空轨迹和可见手掌共同验收。
'use strict';
const assert = require('node:assert/strict');
const { trial } = require('./chase-drill.cjs');
const { game: { G }, T3 } = PH;
const front = { key:'wemby', lag:-1.7, lat:.33, side:-1, speed:-1, sd:82131 };
const rear = { key:'wemby', lag:1.2, lat:1.3, side:-1, speed:6.4, sd:82131 };

function watch(scene, sendAt) {
  const tick = T3.tick, record = {};
  let frame = 0;
  T3.tick = function(dt, input) {
    const [shooter, wing,, defender] = G.players, b = G.ball;
    // 唯一的站位改动。在第一帧前放空弱侧队友，传球前后都不干预防守人。
    if (++frame === 1) G.players[4].y = 3;
    if (frame === sendAt) {
      record.legal = PH.AirPass.timing(shooter);
      Object.assign(input[0], { pass:true, to:wing, passVia:'icon', mx:1, my:0 });
    }
    const result = tick.apply(this, arguments);
    if (shooter.action?.type === 'airPass') record.changed ??= frame;
    if (T3.T.pass?.air && T3.T.pass.from === shooter && T3.T.pass.to === wing) record.sent ??= frame;
    if (record.sent && wing.hasBall && T3.T.lastPass?.from === shooter && T3.T.lastPass.to === wing) record.caught ??= frame;
    if (b.state === 'shot' && b.shot?.shooter === 0) {
      record.released ??= frame;
      record.rising = b.vz > 0 && b.shot.t < b.shot.T;
    }
    if (G.stats[3].blk && !record.hit) {
      const hand = PH.dishRig(defender);
      record.hit = frame;
      record.z = b.z;
      record.gap = Math.min(...[hand.handL,hand.handR].map(h => Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)));
      assert.equal(PH.AirPass.timing(shooter), 0, '实际封盖后不能改传');
    }
    return result;
  };
  try {
    const r = trial({ ...scene, wings:['nurkic','portis'] });
    return { ...r, ...record };
  } finally { T3.tick = tick; }
}

function high(r) {
  assert.equal(r.blk, 1);
  assert.equal(r.fg, 1);
  assert(!r.made && !r.foul && !r.lateTouch && r.rising);
  assert.equal(r.touch, r.hit);
  assert.equal(r.release, r.released);
  assert(r.gap <= PH.render.BALL_R + .12 && r.z > 2.7, '可见手掌须够到高举后的球');
  assert(r.hit - r.released >= 2, '必须看到离手后的飞行阶段');
}
const rim = watch(front), wing = watch(rear);
const chase = watch({ ...rear, key:'lebron', lat:.88, side:1, sd:84073 });
high(rim); high(wing); high(chase);
// 侧前和侧后各从左右两侧起跳。60 Hz 下 4 帧只有 66.7 ms，须等到第 5 帧才超过 70 ms。
// 只验证能截到高点的这些站位，不约束切球、已在筐口的扣篮或错过高点的最后一次伸手。
const flight=[];
for (const scene of [front,rear]) for (const side of [-1,1]) {
  const r=watch({ ...scene, lat:1.3, side });
  high(r);
  assert.equal(!!r.pursuit,scene===rear);
  assert(r.hit-r.released>=5 && r.z>=2.9, '从侧面起跳应在上升段真正摸到离手后的球');
  flight.push([r.lag,side,r.hit-r.released,+r.z.toFixed(3)]);
}
assert(rim.z > 3 && rim.hit - rim.released >= 5);
assert(!rim.pursuit && wing.pursuit);
assert.equal(watch({ ...front,key:'kgeorge' }).blk, 0);
assert.equal(watch({ ...rear,lag:3.7 }).blk, 0);
const arm = watch({ ...front,key:'kgeorge',lag:-1.3,lat:.11,side:1,speed:-1.6 });
assert(arm.armAt && !arm.ballFirst && !arm.blk, '先触手臂保留接触顺序，不授予干净封盖');

// 同一回合最后一个合法按键能真传到队友。晚一帧则已是升空的投篮，不能撤销或二次记账。
const before = watch(front, rim.release), after = watch(front, rim.release + 1);
assert(before.legal && before.changed === rim.release && before.sent > before.changed && before.caught > before.sent);
assert(!before.blk && !before.fg && !before.release && !before.foul);
assert(!after.legal && !after.changed && !after.sent && !after.caught);
high(after);
assert.equal(after.hit, rim.hit);
console.log('PASS 三对三升空触球、真实臂长、接触顺序和上篮改传边界', {
  flight, blocks:[rim,wing,chase].map(r => [r.key,r.released,r.hit,+r.z.toFixed(3)]),
  pass:[before.changed,before.sent,before.caught], late:after.hit
});

// 真实离手追帽后钉板。球正向反弹，离手后双方重抢，不能直接给防守人球权。
{
  const r = trial({ ...rear, wings:['nurkic','portis'] });
  const b = G.ball;
  assert(r.pin && r.pursuit && r.blk === 1 && b.pin && b.wasShot && b.state === 'loose');
  assert.equal(b.holder, -1);
  const start = G.time, { x, y } = b.pin.p;
  assert(b.pin.out.vy < 0 && Math.abs(b.pin.out.vx) <= -.22*b.pin.out.vy + 1e-8);
  for (let f = 0; f < 240 && b.state === 'loose'; f++) {
    assert.equal(G.off, 0);
    T3.tick(1 / 60, {});
  }
  assert(G.phase === 'live' && b.state === 'held' && G.time - start > .4 && y - b.y > 1.2 && Math.abs(b.x - x) < (y - b.y) * .3);
  assert.equal(b.holder, 3);
  assert.equal(G.stats[3].dreb, 1);
  assert.equal(G.stats[3].blk, 1);
  assert.equal(G.stats.reduce((n, s) => n + s.reb, 0), 1);
  assert.equal(G.stats.reduce((n, s) => n + s.stl + s.tov, 0), 0);
  assert.equal(G.off, 1);
  assert(G.needClear);
  console.log('PASS 追身钉板后向场内回弹、落地后争到唯一防守篮板、弧内需清球');
}
