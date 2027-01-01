// 3V3 突破分球：上篮 / 扣篮起跳后能把球分出去；两队各自轮流在弧顶开球。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(seed) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext(`let seed = ${seed}; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)`, ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  return ctx;
}
// 0 号从左肘区起步上篮，3 / 4 号两名防守人堵在筐前，1 号队友在右侧底角被放空，2 号队友被 5 号贴住
function stage(seed, human, lvl, source = 'layup', withTape = false, ctx = load(seed)) {
  const PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3, A = GM.t5;
  if (withTape) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/tape.js'), 'utf8'), ctx, { filename: 'tape.js' });
  T3.stop(); GM.seed(seed);
  T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch, i) => ({ arch, role: human && i === 0 ? 'human' : 'cpu' })), target: 21, clock: 24, replay: false, local: human ? 0 : -1 });
  for (let i = 0; i < 200 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  const P = G.players, h = P[0], hy = A.HOOP.y;
  [[-1.5, hy - 3.2], [6.6, hy - 1], [-6.9, hy - 0.5], [-0.6, hy - 1.2], [0.6, hy - 1], [-6.2, hy - 1]].forEach((xy, i) => Object.assign(P[i], { x: xy[0], y: xy[1], vx: 0, vy: 0, z: 0, action: null, stun: 0 }));
  assert.equal(T3.holder(), h, '0 号持球');
  G.ball.x = h.x; G.ball.y = h.y; h.vx = 1.5; h.vy = 4;
  if (lvl != null) Object.assign(h.tendency, { pass: lvl, passIQ: lvl, accuracy: lvl, vision: lvl });
  T3.T.nextPick = G.time + 99;
  if (human) { for (const d of P.slice(3)) Object.assign(d, { ctrl: 'p1', x: d.id - 4, y: 3 }); }
  if (source === 'dunk') GM._dbg.startDunk(h, GM._dbg.finPlan(h), 'a2', 'two');
  else if (source === 'shot') GM._dbg.startShot(h, A.zeroInp(), 'a1', 'set');
  else assert(GM._dbg.startFinish(h, { ...A.zeroInp(), mx: 0.3, my: 1 }, 'lay', 'a1'), '上篮起步');
  assert.equal(h.action.type, source);
  return { ctx, PH, G, T3, A, P, h };
}
// 用真实手柄采样和队伍输入走完整动作；离手边界从无传球的对照回合测，不绑死某个动作时间。
function windowStage(source) {
  const f = stage(5, true, undefined, source), { ctx, PH, G, T3, h } = f;
  const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: [] };
  ctx.addEventListener = () => {};
  ctx.navigator = { getGamepads: () => [pad] };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/input.js'), 'utf8'), ctx, { filename: 'input.js' });
  f.tick = ({ shoot = true, rb = false, pass = '' } = {}) => {
    // 普通 A 向右传；RB+B 指定左侧队友，即使左摇杆仍推向右侧。
    pad.axes[0] = pass ? 1 : 0;
    pad.buttons = [pass === 'A', pass === 'B', shoot, pass === 'Y', false, rb, false, source === 'dunk'].map(pressed => ({ pressed }));
    T3.tick(1 / 60, { [h.id]: PH.input.read3(h.hasBall, G.off === h.tm) });
    PH.input.endTick();
  };
  return f;
}
for (const [source, tap] of [['shot'], ['layup'], ['dunk'], ['layup', true]]) {
  const ref = windowStage(source), original = ref.h.action;
  const hold = n => !tap || n === 1;   // 点按上篮：早在收球脚步中就松开了投篮键，球仍在手。
  let frame = 0;
  while (ref.h.hasBall && frame < 120) ref.tick({ shoot: hold(++frame) });
  assert(frame > 3 && frame < 120 && !original.blocked && (original.released || original.done), source + ' 对照回合自然完成出手');
  assert.equal(ref.G.stats[ref.h.id].fga, 1);
  if (tap) assert(original.tap, '对照场景确实已经点按松手');
  for (const [pass, kind, icon = false] of [['A', 'chest'], ['B', 'bounce'], ['Y', 'lob'], ['B', 'chest', true]]) {
    const { tick, T3, G, P, h } = windowStage(source);
    for (let n = 1; n < frame; n++) tick({ shoot: hold(n), rb: icon && n >= frame - 2 });
    assert.equal(T3.holder(), h, source + ' 只打开队友图标不应提前松投');
    if (pass === 'B' && !icon) Object.assign(P[1], { x: h.x + 1.5, y: h.y, vx: 0, vy: 0 });   // 地面会变成手递手的距离
    const command = { shoot: false, rb: icon, pass };
    tick(command);
    assert.equal(h.action?.type, 'airPass', source + ' 在最后一帧按传球应优先改传');
    assert.equal(T3.holder(), h, '先做改传动作，球仍在手上');
    for (let n = 0; n < 40 && !T3.T.pass; n++) tick({ shoot: false });
    assert.equal(T3.T.pass?.to, P[icon ? 2 : 1], '改传给输入选定的队友');
    assert.equal(T3.T.pass.kind, kind, '空中按下直接传对应的球，不等长按或转成手递手');
    assert(h.z > 0, '晚按缩短送球，自然落地前完成传球');
    assert.equal(T3.T.cnt.jp, 1);
    assert.equal(G.stats[h.id].fga, 0, '改传成功不结算原出手');
    // 把同一个按钮延后一个物理帧，应保留原出手。
    const late = pass === 'A' ? ref : windowStage(source);
    if (late !== ref) for (let n = 1; n <= frame; n++) late.tick({ shoot: hold(n), rb: icon && n >= frame - 2 });
    assert(!late.h.hasBall);
    late.tick(command);
    assert(late.h.action?.type !== 'airPass' && !late.T3.T.dish && !late.T3.T.pass && !late.T3.T.passQueue);
    assert.equal(late.T3.T.cnt.jp || 0, 0);
    assert.equal(late.G.stats[late.h.id].fga, 1);
  }
  console.log(`PASS: 3V3 ${tap ? '点按 ' : ''}${source} 第 ${frame} 帧自然离手；该帧按 A/B/Y/RB+B 改传成功，离手后无法撤回。`);
}
// 同一人从正常时段持到最后一个可传帧。决策看见的前摇必须等于真实送臂时长。
for(const delay of [.15,.30,.40,.45,28/60]){
  const {PH,T3,A,P,h}=stage(5,true), held={...A.zeroInp(),a1:true}, a=h.action;
  for(let n=0;n<120&&h.hasBall&&(a.inSteps||a.t+1e-6<delay);n++)T3.tick(1/60,{0:held});
  assert(h.hasBall&&h.z>0&&!a.released);
  const preview=PH.AirPass.prep(h,P[1]).windup;
  T3.tick(1/60,{0:{...held,mx:1,pass:true}});
  assert.equal(h.action?.targetId,1);
  assert.equal(h.action.releaseAt,preview);
  if(delay>.45)assert(preview<.075);
  for(let n=0;n<25&&!T3.T.pass;n++)T3.tick(1/60,{0:A.zeroInp()});
  assert(h.z>0&&T3.T.pass?.to===P[1]);
  for(let n=0;n<60&&!P[1].hasBall;n++)T3.tick(1/60,{0:A.zeroInp()});
  assert(P[1].hasBall);
}
function commit(source, lvl, withTape = false) {
  const f = stage(5, true, lvl, source, withTape), { G, T3, A, h } = f;
  const hold = { ...A.zeroInp(), [source === 'dunk' ? 'a2' : 'a1']: true };
  for (let i = 0; i < 90 && h.z < 0.12; i++) T3.tick(1 / 60, { 0: hold });
  assert(h.z >= 0.12 && h.action.type === source, source + ' 起跳');
  T3.tick(1 / 60, { 0: { ...hold, mx: 1, pass: true } });
  assert.equal(h.action.type, 'airPass');
  assert.equal(T3.holder(), h, '先认准右侧队友，动作可见后才真正离手');
  assert.equal(T3.T.pass, null);
  assert.equal(G.ball.state, 'held');
  if (withTape) assert.equal(G.tape.passes.length, 0, '原始按键已记录，但球仍在手上，录像不应提前记传球');
  return f;
}
for (const source of ['shot', 'layup', 'dunk']) {
  const { PH, G, T3, A, P, h } = commit(source, undefined, source === 'layup'), zero = A.zeroInp();
  let heldFrames = 1;
  for (let i = 0; i < 30 && !T3.T.pass; i++) {
    assert.equal(T3.holder(), h);
    // 改推相反方向并再次按传，不能换目标，更不能触发第二次传球。
    T3.tick(1 / 60, { 0: { ...zero, mx: -1, pass: !!(i % 2) } });
    if (T3.holder() === h) {
      heldFrames++;
      if (G.tape) assert.equal(G.tape.passes.length, 0, '出手前的每一帧都不记传球');
    }
  }
  const sent = T3.T.pass;
  assert(heldFrames >= 2 && sent && sent.air && sent.from === h, '没有按键同帧瞬发');
  assert.equal(sent.to, P[1], '锁定的右侧接球人不变');
  if (G.tape) {
    const idx = G.tape.inputs.findIndex(e => e.seat === h.id && e.left?.[0] > 0 && e.actions.split('+').includes('pass'));
    assert(idx >= 0 && G.tape.inputs.at(-1).left[0] < 0, '先向右传球，离手前已改推左边');
    assert.equal(G.tape.passes.length, 1);
    const e = G.tape.passes[0];
    assert.deepEqual([e.from, e.to, e.kind, e.via, e.input, e.requested], [h.id, P[1].id, sent.kind, 'stick', idx, G.tape.inputs[idx].t]);
    assert(e.t > e.requested && Math.abs(e.t - G.time) < 0.001, '传球时刻必须是实际离手当帧');
  }
  assert.equal(h.action.type, 'airPass', '球离手后保留送臂');
  assert(!h.hasBall && !G.ball.wasShot);
  assert.equal(sent.windup, 0, '动作已前置，不再叠地面传球前摇');
  assert.deepEqual([G.ball.x, G.ball.y, G.ball.z], [sent.x0, sent.y0, sent.z0], '实际离手点是弹道首帧');
  const bearing = Math.atan2(P[1].y - h.y, P[1].x - h.x);
  const gaze = h.face + (h.pose.yaw || 0) + (h.pose.dishTwist || 0) + (h.pose.dishLook || 0);
  assert(Math.abs(Math.atan2(Math.sin(gaze - bearing), Math.cos(gaze - bearing))) < 0.20, '离手时面部必须朝向实际接球人');
  const rig = PH.dishRig(h), palm = rig['hand' + h.action.side], shoulder = rig['sh' + h.action.side];
  assert(Math.hypot(G.ball.x - palm[0], G.ball.y - palm[1], G.ball.z - palm[2]) < 0.14, '出手从画出的手掌离开');
  assert((palm[0] - shoulder[0]) * Math.cos(bearing) + (palm[1] - shoulder[1]) * Math.sin(bearing) > 0.23, '离手时手臂已经向目标伸出');
  assert.equal(T3.T.cnt.jp, 1);
  T3.tick(1 / 60, {});
  assert(Math.hypot(G.ball.x - sent.x0, G.ball.y - sent.y0, G.ball.z - sent.z0) > 0.03, '下一帧离手飞行');
  for (let i = 0; i < 120 && G.ball.state !== 'held'; i++) T3.tick(1 / 60, {});
  assert.equal(T3.holder(), sent.to, '队友接到空中分球');
  if (G.tape) assert.equal(G.tape.passes.length, 1, '重复按键、送臂和接球不会重复记传球');
  for (let i = 0; i < 60; i++) T3.tick(1 / 60, {});
  assert(h.z < 0.01 && h.action?.type !== 'airPass' && G.phase === 'live', '传球人正常落地收势');
  console.log(`PASS: ${source} 锁定右侧队友，持球动作持续 ${heldFrames} 帧，真正离手、接到并落地。`);
}
{
  const releaseFrames = level => {
    const { T3 } = commit('layup', level);
    let frames = 1;
    while (!T3.T.pass && frames < 40) { T3.tick(1 / 60, {}); frames++; }
    assert(T3.T.pass, '每个档次都能完成改传');
    return frames;
  };
  const slow = releaseFrames(0.45), fast = releaseFrames(0.95);
  assert(fast <= slow - 2, '高传球能力要能看出更紧凑的出球动作');
  console.log(`PASS: 同一上篮同一接球人，低 / 高传球能力从按键到出球 ${slow} / ${fast} 帧。`);
}
{
  const { G, T3, h } = commit('shot', undefined, true);
  G.shotClock = 0.001;
  T3.tick(1 / 60, {});
  assert.equal(G.phase, 'check');
  assert(h.action?.type !== 'airPass' && !h.pose.passHands?.dish && h.pose.dishLook == null, '交换球第一帧就清掉动作和手部约束');
  for (let i = 0; i < 44; i++) T3.tick(1 / 60, {});
  assert.equal(T3.T.cnt.jp || 0, 0, '离手前违例，不应跨死球补发或记一次传球');
  assert.equal(T3.T.pass, null);
  assert.equal(T3.T.dish, null);
  assert.equal(G.tape.passes.length, 0, '出手前 24 秒违例，录像只保留按键，不记传球');
}
// 上篮收步就传和起跳后再传各做一次。即使概率拉满，也只有实际碰到球的挥臂能抢断。
for (const airborne of [true,false]) {
  const { PH, G, T3, A, h } = airborne ? commit('layup', 0.45) : stage(5,true,.45);
  if (!airborne) T3.tick(1/60,{0:{...A.zeroInp(),a1:true,mx:1,pass:true}});
  assert.equal(h.action?.type,'airPass');
  assert.equal(h.action.inGather,!airborne);
  const d = [...T3.T.marks].find(([, mate]) => mate === h)[0];
  Object.assign(d, { x: h.x + 1.05, y: h.y, vx: 0, vy: 0, stun: 0, action: null });
  // 用正常伸手时间。原来的 0.03 秒只够挥两帧，手还没到球边就已经判定。
  for (const [key, value] of Object.entries({ stlMax: 1, stlB0: 0.3, stlCl0: 1, stealMul: 10 })) PH.TUNE.set('l1_' + key, value);
  let swipe;
  for (let i = 0; i < 12 && !G.stats[d.id].stl; i++) {
    T3.tick(1 / 60, { [d.id]: { ...A.zeroInp(), a2: true } });
    if (d.action?.type==='steal') swipe=d.action;
  }
  assert.equal(swipe?.touched,!airborne,'核对手掌与球是否实际相交');
  if (airborne) {
    assert.equal(G.stats[d.id].stl,0);
    assert.equal(G.stats[h.id].tov,0);
    for (let i=0;i<12 && !T3.T.pass;i++) T3.tick(1/60,{});
    assert.equal(T3.T.pass?.from,h,'球已举过伸手范围，挥空不能取消改传');
    continue;
  }
  assert.equal(G.stats[d.id].stl, 1, '防守人离手前仍然可以真正抢断');
  assert.equal(G.stats[h.id].tov, 1);
  assert.equal(T3.T.dish, null);
  assert.equal(T3.T.pass, null);
  assert(!h.pose.passHands?.dish && h.pose.dishLook == null, '抢断当帧清除原动作的手和头部朝向');
  for (let i = 0; i < 30; i++) T3.tick(1 / 60, {});
  assert.equal(T3.T.cnt.jp || 0, 0, '被断之后不补发改传');
}
{
  const { G, T3, h } = commit('dunk');
  G.phase = 'dead'; G.phaseT = 0.5;
  T3.tick(1 / 60, {});
  assert.equal(T3.T.dish, null);
  assert(h.action?.type !== 'airPass' && !h.pose.passHands?.dish && h.pose.dishLook == null, '死球当帧停止改传，不带进下一回合');
  console.log('PASS: 出手前抢断、24 秒违例和死球均正常清除动作，没有补传。');
}
function rate(lvl, seeds, trap=true) {
  const ctx = load(1);
  const t = { n: 0, air: 0, open: 0, caught: 0, trapped:0 };
  for (let s = 1; s <= seeds; s++) {
    const seed = s * 7919 + 13;
    vm.runInContext('seed = ' + seed,ctx);
    const { G, T3, P, h, PH, A } = stage(seed,false,lvl,'layup',false,ctx);
    const finish = h.action;
    let sent = null, placed = false;
    for (let i = 0; i < 120 && !sent && h.hasBall && h.action; i++) {
      // 起步时靠近的两个人往往已各自追人。对照组保持自然追防，夹击组在可传球那一拍让两人真正封住篮筐。
      if (trap && !placed && h.action===finish && !finish.inSteps && PH.AirPass.timing(h)===1) {
        const {x,y} = A.finPlan(h).h;
        for (const side of [-1,1]) Object.assign(P[side<0?3:4], {
          x:h.x+.95*x+side*.61*y, y:h.y+.95*y-side*.61*x, vx:0,vy:0,stun:0
        });
        placed = true;
      }
      T3.tick(1 / 60, {}); sent = T3.T.pass;
    }
    if (finish.jpN>=2) t.trapped++;
    t.n++;
    if (!sent || !sent.air) continue;
    t.air++; if (sent.to === P[1]) t.open++;
    for (let i = 0; i < 120 && G.ball.state === 'pass'; i++) T3.tick(1 / 60, {});
    if (T3.holder() === sent.to) t.caught++;
  }
  if (trap) assert.equal(t.trapped,seeds,'确认每次都实际读到两名封堵人');
  return { trapped:t.trapped, air: 100 * t.air / t.n, open: t.air ? 100 * t.open / t.air : 0, caught: t.air ? 100 * t.caught / t.air : 0 };
}
{
  const low = rate(0.45, 150), mid = rate(0.65, 150), high = rate(0.88, 150);
  const natural = rate(.88,150,false);
  assert(natural.trapped < 75 && natural.air < high.air && natural.air>0,'协防没有合拢时可继续终结，仍能找到空位');
  console.log('自然追防的空中分球对照',natural);
  assert(low.air <= 20, '低传球很少空中分球：' + low.air.toFixed(1));
  assert(high.air >= 65, '高传球被包夹又有空位队友时经常空中分球：' + high.air.toFixed(1));
  assert(mid.air >= 50, '中等传球被包夹时过半会分球：' + mid.air.toFixed(1));
  assert(high.air > mid.air && mid.air > low.air, '传球能力越高空中分球越多');
  assert(high.open >= 80, '高传球分给被放空的队友：' + high.open.toFixed(1));
  // 低传球一共只分出十来次球，接到率一两个球就差一大截，到位率和中等传球比
  assert(high.caught >= 85 && high.caught >= mid.caught, '高传球的空中分球更容易到位：' + high.caught.toFixed(1));
  console.log(`PASS: 电脑被包夹上篮空中分球率 低/中/高传球 = ${low.air.toFixed(0)}%/${mid.air.toFixed(0)}%/${high.air.toFixed(0)}%，接到 ${low.caught.toFixed(0)}%/${mid.caught.toFixed(0)}%/${high.caught.toFixed(0)}%。`);
}
{
  // 多组种子打完整场：检验轮流在弧顶接球和活球持球分布。
  let chk = 0, hold = 0, holdTop = 0;
  for (let s = 1; s <= 16; s++) {
    const ctx = load(s * 31 + 7), PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3;
    // seed 会把最低位置为 1。传递连续整数会把相邻两场变成同一场，只得到 9 个不同样本。
    GM.seed(2*s - 1);
    T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch) => ({ arch, role: 'cpu' })), target: 21, clock: 24, replay: false, local: -1 });
    const top = [0, 1].map((tm) => G.players.filter((p) => p.tm === tm).reduce((a, p) => p.r.hnd > a.r.hnd ? p : a));
    let prev = G.phase;
    const previous = [null, null];
    for (let i = 0; i < 60 * 600 && G.phase !== 'over'; i++) {
      T3.tick(1 / 60, {});
      const h = T3.holder();
      if (G.phase === 'live' && prev === 'check' && h) {
        const seat = h.id % 3, last = previous[h.tm];
        if (last != null) { chk++; assert.equal(seat, (last + 1) % 3, '同队接开球人应轮换'); }
        previous[h.tm] = seat;
      }
      if (G.phase === 'live' && h) { hold++; if (top.includes(h)) holdTop++; }
      prev = G.phase;
    }
  }
  assert(chk >= 48, '有足够多的开球轮换样本');
  // 开球均分后，控球手仍应拿到至少三人平均的活球时间；不要求反复把球收回组织者手中。
  assert(holdTop / hold >= 1 / 3, '控球最好的人活球持球时间至少达到三人均分：' + (holdTop / hold).toFixed(3));
  console.log(`PASS: ${chk} 次开球按同队次序轮换；控球最好的人拿到 ${(100 * holdTop / hold).toFixed(0)}% 的持球时间。`);
}
