// 3V3 高吊弧线：弧线按出手点到落点的实际距离定；传给电脑的高吊落点只在附近跟人、电脑接球人跑去落点；真人接球人落点照旧跟人
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  T3.start({ slots: ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map((arch) => ({ arch, role: 'human' })), target: 21, clock: 14, replay: false });
  const G = game.G;
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  G.phase = 'live'; G.time = 5; T3.T.acquired = G.time;
  return { G, T3, api: game.t5 };
}

// 持球人 (0, 5) 高吊给 1 号；cpu: 1 号交给电脑；run(t, R): 真人接球人的摇杆；pre: 出手前先跑几帧；vel: 出手瞬间接球人的速度
function lob({ rx, ry, cpu = false, run = () => null, pre = 0, vel = null }) {
  const { G, T3, api } = fixture();
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  put(0, 0, 5); put(1, rx, ry); put(2, -7, 1); put(3, 7, 13.5); put(4, -7, 13.5); put(5, 7, 1);   // 防守人放远，只看球路
  const p = T3.holder(), R = G.players[1];
  p.tendency.accuracy = 0.9;
  if (cpu) R.ctrl = 'cpu';
  G.ball.z = 1;
  const inp = (o) => ({ ...api.zeroInp(), ...(o || {}) });
  let t = 0;
  const rin = () => { const m = run(t, R); return inp(m ? { mx: m[0], my: m[1], sprint: true } : null); };
  for (let i = 0; i < pre; i++) { T3.tick(1 / 60, { 1: rin() }); t += 1 / 60; }
  if (vel) Object.assign(R, { vx: vel[0], vy: vel[1] });
  const d = Math.hypot(R.x - p.x, R.y - p.y);
  T3.tick(1 / 60, { 0: inp({ pass: true, passKind: 'lob', to: R, mx: (R.x - p.x) / d, my: (R.y - p.y) / d }), 1: rin() }); t += 1 / 60;
  assert.equal(T3.T.pass?.kind, 'lob');
  const b = G.ball, pts = [];
  for (let i = 0; i < 300 && T3.T.pass; i++) {
    T3.tick(1 / 60, { 1: rin() }); t += 1 / 60;
    if (T3.T.pass && T3.T.pass.t > 0 && !T3.T.pass.ext) pts.push({ x: b.x, y: b.y, z: b.z, t });
  }
  const A = pts[0], B = pts[pts.length - 1], flight = Math.hypot(B.x - A.x, B.y - A.y), T = B.t - A.t;
  let apex = 0, top = 0, bend = 0;
  for (const q of pts) {
    const u = (q.t - A.t) / T;
    apex = Math.max(apex, q.z - (A.z + (B.z - A.z) * u)); top = Math.max(top, q.z);
    bend = Math.max(bend, Math.abs(((q.x - A.x) * (B.y - A.y) - (q.y - A.y) * (B.x - A.x)) / (flight || 1)));
  }
  return { d, flight, apex, top, bend, steep: apex / Math.max(flight, 0.5), caught: b.state === 'held' && b.holder === 1 };
}
const f2 = (v) => v.toFixed(2);
const toward = (R) => { const dx = -R.x, dy = 5 - R.y, l = Math.hypot(dx, dy); return l > 0.3 ? [dx / l, dy / l] : null; };

{
  // 参照：站着接，弧线高度约为传球距离的 0.3 倍
  const near = lob({ rx: 0, ry: 8.25 }), far = lob({ rx: 0, ry: 11.8 });
  assert(near.caught && far.caught);
  assert(near.steep < 0.34 && far.steep < 0.34, `standing receivers get a lob that fits the distance (${f2(near.steep)} / ${f2(far.steep)})`);
  console.log(`PASS: reference lobs — 3.25 m: apex ${f2(near.apex)} m, 6.8 m: apex ${f2(far.apex)} m.`);
}

{
  // 电脑接球人（站着 / 出手前已在跑位）：球走直线、弧线配实际距离、都接得到
  let worstBend = 0, worstSteep = 0, n = 0;
  for (const [rx, ry] of [[5, 7], [6.5, 11.5], [0, 11], [-5, 9], [-6.5, 12], [3, 10]]) for (const pre of [0, 30]) {
    const o = lob({ rx, ry, pre, cpu: true }); n++;
    assert(o.caught, `CPU receiver at (${rx}, ${ry}) pre ${pre} catches the lob`);
    assert(o.bend < 0.8, `lob to a CPU receiver flies straight (${rx}, ${ry}) pre ${pre}: bend ${f2(o.bend)} m`);
    // 接球人跑到无球点位停下时落点会跟着往回收 0.3 米左右，弧线比例比站着接略高（最多 0.38，站着接约 0.34）
    assert(o.steep < 0.4, `lob to a CPU receiver fits the distance flown (${rx}, ${ry}) pre ${pre}: apex ${f2(o.apex)} m over ${f2(o.flight)} m`);
    assert(o.top < 3.3, `lob stays near rim height (${f2(o.top)} m)`);
    worstBend = Math.max(worstBend, o.bend); worstSteep = Math.max(worstSteep, o.steep);
  }
  console.log(`PASS: ${n}/${n} lobs to CPU receivers caught; worst ground-path bend ${f2(worstBend)} m, worst apex/flight ${f2(worstSteep)}.`);
}

{
  // 录像那种：接球人 6.8 米外、出手时正往回跑迎球 —— 弧线按落点距离缩小，不再按 6.8 米飞 2 米多高
  for (const cpu of [true, false]) {
    const o = lob({ rx: 0, ry: 11.8, cpu, vel: [0, -5], run: cpu ? undefined : (t, R) => (t < 0.3 ? toward(R) : null) });
    assert(o.caught, `${cpu ? 'CPU' : 'human'} receiver coming back catches the lob`);
    assert(o.steep < 0.36 && o.apex < 1.6, `${cpu ? 'CPU' : 'human'} receiver coming back: a short lob stays low (apex ${f2(o.apex)} m over ${f2(o.flight)} m)`);
  }
  console.log('PASS: a receiver who comes back toward the passer gets a short, low lob instead of a full-height one.');
}

{
  // 真人接球人：落点照旧一路跟人（不改手感），乱跑也接得到
  const cases = {
    'runs across': lob({ rx: -3, ry: 11.1, run: () => [1, 0] }),
    'comes back after release': lob({ rx: 0, ry: 11.8, run: (t, R) => (t < 0.45 ? toward(R) : null) }),
    'runs away then back': lob({ rx: 0, ry: 10.5, pre: 20, run: (t, R) => (t < 0.58 ? [0, 1] : toward(R)) }),
  };
  for (const [k, o] of Object.entries(cases)) assert(o.caught, `human receiver who ${k} still catches the lob`);
  console.log('PASS: lobs to human receivers still follow them and are caught.');
}
