// 同一个 CPU 在一拍内可以投、传、继续挡拆；比较实际按键结果，而不只观察标签。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const { stage } = require('./t3-catch-choices.cjs');

function withBall(seed = 11) {
  let s = 19;
  const PH = load(null, () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const S = stage(PH, 'open', seed), events = [];
  S.T.decisionTest = e => { if (e.player === S.p.id) events.push(e); };
  S.p.ai.ballRead = null; S.p.tendency.shot = 0.95;
  S.p.passCatchT = null; S.p.catchDribbled = true;
  S.T.lastPass = null;
  return { ...S, events };
}
const field = (S, cover = false) => {
  const { G,T,p,d,wing,dt } = S, from = G.players[0];
  p.m3 = { m:'pnr', on:true, P:{} };
  T.pick = { h:p, s:wing, d, phase:'approach', at:G.time, side:1 };
  T.acquired = G.time - 0.6;
  T.nextPass = G.time - dt;
  T.request = { p:from, h:p, go:true, until:G.time + 1 };
  if (cover) d.y = p.y + 1.25;
};
{
  const S = withBall(); field(S);
  S.T3.tick(S.dt, {});
  assert.equal(S.events.length, 1);
  const e = S.events[0];
  assert(['shot','pick','pass'].every(k => e.candidates.some(c => c[0] === k)), '同一拍比较投篮、挡拆和传球');
  assert.equal(e.choice, 'shot');
  assert.equal(S.p.action?.type, 'shot');
  assert.equal(S.p.action.pts, 3);
  assert(!S.T.pass, '选投篮后同一帧不会把球传走');
}
{
  const S = withBall(); field(S, true);
  S.T.shootCall = { h:S.G.players[0], until:S.G.time + 1 };
  S.T3.tick(S.dt, {});
  assert.equal(S.events.length, 1);
  assert(S.events[0].candidates.every(c => c[0] !== 'shot'));
  assert.equal(S.events[0].choice, 'pass');
  assert.equal(S.T.pass?.from, S.p);
  assert(!S.p.action, '防守封住跳投，传球是唯一执行的动作');
  assert.equal(S.T.shootCall, null, '换了持球人后旧的叫投不继续生效');
}
{
  const secs = (iq, close) => {
    const S = withBall(), { G,T,p,d,dt } = S;
    p.tendency.shot = iq;
    T.nextPick = T.nextPass = Infinity;
    const opened = G.time;
    for (let i = 0; i < 12; i++) {
      if (close && i >= 3) Object.assign(d, { x:p.x, y:p.y+1.25, vx:0, vy:0 });
      S.T3.tick(dt, {});
      if (p.action?.type === 'shot') return G.time - opened;
    }
    return Infinity;
  };
  const quick = secs(0.95, true), late = secs(0.42, true);
  assert(quick <= 0.04 && late === Infinity, '短窗口快读者先抓到，慢读者不在窗口关上后补投');
  assert(secs(0.42, false) < 0.18, '窗口够长，两种球员都能看见并出手');
}
{
  const S = withBall(); field(S);
  S.G.needClear = true;
  S.T3.tick(S.dt, {});
  assert.equal(S.events.length, 1);
  assert(S.events[0].candidates.every(c => c[0] === 'pass' || c[0] === 'clear'));
  assert.notEqual(S.p.action?.type, 'shot');
}
console.log('PASS: 3V3 同拍投传与战术竞争、短窗口判断、单项执行、清球合法性。');
