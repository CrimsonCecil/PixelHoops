// 走 5V5 实际读键、空位与挡拆决策，检查客户端能收到的事件。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60;
const tune = process.argv[2] && JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
function scene(human = 0, random = 0.42) {
  const PH = load(null, () => random), { game, T5 } = PH, { G } = game;
  if (tune) PH.TUNE.load(tune);
  const warm = [];
  PH.audio = { play() {}, voPreload() {}, warmPickVoices(keys) { warm.push(keys); } };
  T5.start({ home: 'GSW', away: 'LAL', human });
  const T = T5.T, [s, h, ...others] = T.tm[0].on;
  const pad = { lx: 0, ly: 0, rx: 0, ry: 0 };
  PH.input.read5 = () => ({ ...pad });
  Object.assign(T, { phase: 'live', phaseT: 2, time: 5, gclock: 180, holdT: 0.6, trans: false, off: 0 });
  Object.assign(G, { phase: 'live', time: 5, off: 0, shotClock: 22 });
  for (const p of G.players) Object.assign(p, { x: -6.8 + p.slot * 0.6, y: p.tm ? 5 : -6, hasBall: false,
    vx: 0, vy: 0, vz: 0, speed: 0, z: 0, stun: 0, action: null });
  Object.assign(h, { x: 1, y: 5, hasBall: true }); h.f5.dec = 10;
  Object.assign(s, { x: 6.9, y: 11.7 });
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.1, dead: false, wasShot: false });
  T5.setCtl(h);
  const tick = () => T5.tick(dt), ask = () => T5.teamAskFor();
  return { PH, T5, T, G, s, h, others, pad, tick, ask, warm };
}

{
  const { PH, T5, T, G, s, h, tick, ask, warm } = scene(), A = PH.game.t5;
  assert.deepEqual(Array.from(warm[0]), Array.from(T.tm[0].on, p => p.key));
  tick();
  const c = ask();
  assert.equal(c.kind, 'corner'); assert.equal(c.from, s.id); assert.equal(c.to, h.id);
  for (let i = 0; i < 5; i++) tick();
  assert.equal(ask(), c, '站在同一底角不会逐帧重叫');
  assert(T5.doPass(h, s, 'chest')); assert.equal(T.ctl, s);
  assert.equal(ask(), c, '传给喊话人时已自动切人，刚发出的要球仍可听见');
  assert.equal(A.courtTalkFor(G, s.id), null, '球还没离手时没有回话');
  for (let i = 0; i < 20 && !G.courtTalk[0]; i++) tick();
  const reply = A.courtTalkFor(G, s.id);
  assert.equal(reply?.kind, 'passReply', '5V5 真实出手后由持球人答话');
  assert.equal(reply.from, h.id); assert.equal(reply.to, s.id);
  T.time += 0.4; assert.equal(ask(), null, '出球后的语音窗口有时限');
  Object.assign(G.ball, { state: 'held', holder: T.tm[1].on[0].id }); G.off = 1;
  assert.equal(ask(), null, '换攻不补播上一球');
}
for (const miss of [false, true]) {
  const { PH, T5, T, G, s, h, tick } = scene(), A = PH.game.t5;
  Object.assign(h, { x: -4, y: 5 }); Object.assign(s, { x: 4.1, y: 5.2 });
  T.tm[1].on.forEach((p, i) => Object.assign(p, { x: -4 + i, y: 12, stun: 6 }));
  Object.assign(G.ball, { x: h.x, y: h.y });
  assert(T5.doPass(h, s, 'skip'));
  if (miss) s.stun = 3;
  const pass = T.ps;
  for (let i = 0; i < 110 && T.ps === pass; i++) tick();
  assert.notEqual(T.ps, pass, '长传已结束');
  if (miss) {
    assert.notEqual(G.ball.holder, s.id);
    assert.equal(G.courtTalk[0], null, '漏接不能回应好球');
  } else {
    assert.equal(G.ball.holder, s.id);
    const reply = A.courtTalkFor(G, s.id);
    assert.equal(reply?.kind, 'catchReply');
    assert.equal(reply.from, s.id, '难接的长传由实际接稳的人回话');
  }
}
for (const zone of ['wing', 'paint', 'covered', 'blocked', 'deep']) {
  const { T, s, h, tick, ask } = scene();
  if (zone === 'wing') Object.assign(s, { x: 5.45, y: 7.8 });
  if (zone === 'paint') Object.assign(s, { x: 0.7, y: 10.9 });
  if (zone === 'deep') Object.assign(s, { x: 6.4, y: 3.1 });
  if (zone === 'covered') Object.assign(T.tm[1].on[0], { x: s.x - 0.35, y: s.y });
  if (zone === 'blocked') Object.assign(T.tm[1].on[0], { x: (s.x + h.x) / 2, y: (s.y + h.y) / 2 });
  tick();
  assert.equal(ask()?.kind ?? null, zone === 'wing' ? 'open' : zone === 'paint' ? 'seal' : null, zone);
}
for (const stay of [false, true]) {
  const { T, pad, tick, ask } = scene();
  pad.LB = true; tick(); tick();
  const p = T.pick; assert(p); assert.equal(ask()?.kind, 'pickComing');
  assert.equal(ask().from, p.s.id); pad.LB = stay;
  for (let i = 0; i < 270 && ask()?.kind !== (stay ? 'pop' : 'roll'); i++) tick();
  assert.equal(ask()?.kind, stay ? 'pop' : 'roll', '真实掩护结束时按住外弹，松开顺下');
}
for (const arrives of [true, false]) {
  const { T, h, pad, tick, ask } = scene();
  h.x = 0;
  pad.LB = true; tick(); tick(); pad.LB = false;
  const P = T.pick, d = T.tm[1].on.find(q => q.mark === h);
  assert.equal(ask()?.kind, 'pickComing');
  Object.assign(d, { x: 0, y: 6.6, vx: 0, vy: 0 });
  if (arrives) Object.assign(P.s, { x: P.side * .72, y: 6.65, vx: 0, vy: 0, speed: 0 });
  else P.t0 = T.time - 3;
  const cues = new Set();
  for (let i = 0; i < 44; i++) {
    tick();
    const c = ask();
    if (c?.kind === 'screenReady') { assert.equal(P.ph, 'set'); cues.add(c); }
  }
  assert.equal(P.ph, 'set');
  assert.equal(cues.size, +arrives, '5V5 只在实际站稳时报一次，跑位超时不喊');
}
for (const blocked of [false, true]) {
  const { T, G, h, s, others: [m], tick, ask } = scene(0, 0.18);
  Object.assign(s, { x: 6.5, y: 2.7 });
  Object.assign(m, { x: 4.4, y: 8.2 });
  for (const p of T.tm[0].on) p.f5.cutNext = p === m ? 0 : Infinity;
  const d = T.tm[1].on[0], cues = new Set();
  let ran = false;
  for (let i = 0; i < 42; i++) {
    if (blocked) Object.assign(d, { x: (h.x + m.x) / 2, y: (h.y + m.y) / 2, vx: 0, vy: 0 });
    tick();
    if (ask()?.kind === 'cut') { assert.equal(ask().from, m.id); assert(m.f5.cut); cues.add(ask()); }
    ran ||= !!m.f5.cut && m.speed > 1.2;
  }
  assert(ran, '电脑实际执行了空切');
  assert.equal(cues.size, blocked ? 0 : 1, '只报线路畅通的空切，每次切入至多一句');
  assert.equal(G.ball.holder, h.id, '空切喊话不替玩家传球');
}
// 固定外线防守，保留出球线。补防没到时要能在篮下停步接球，补防赶到则中断切入。
for (const help of [false,true]) {
  const {T,G,h,others:[m],tick}=scene(0,.18);
  h.x=G.ball.x=-3;
  Object.assign(m,{x:1.5,y:10.025,vy:4,speed:4});
  const rim={x:1.26,y:11.68},def=T.tm[1].on[0];
  m.f5.read={owner:h.id,time:T.time,motion:'backdoor',target:rim};
  m.f5.cut={until:T.time+1.9,tx:rim.x,ty:rim.y};
  const depth=()=>Math.hypot(m.x,12.425-m.y);
  const initial=depth();
  let still=0,longest=0;
  for(let i=0;i<38;i++){
    for(const q of T.tm[1].on)Object.assign(q,{x:-6.8+q.slot*.6,y:3,vx:0,vy:0});
    if(help)Object.assign(def,{x:1,y:11.55,vx:0,vy:0});
    tick();
    still=m.speed<.75 && depth()<2.7 ? still+1 : 0;
    longest=Math.max(longest,still);
    if(help)assert(!m.f5.cut,'护筐人到位后取消空切标记');
    assert.equal(G.ball.holder,h.id);
  }
  if(help)assert(depth()>initial+.25,'护筐人已经占位，要从禁区让出接应路线');
  else assert(longest>=18,'切出空篮后留出至少 0.3 秒接球时间');
}
function defend() {
  const sc = scene(), { T, G, T5, h: me } = sc, [d, o] = T.tm.map(tm => tm.on), carrier = o[1];
  Object.assign(G, { off: 1 });
  T.off = 1;
  d.forEach((p, i) => { p.hasBall = false; p.mark = o[i]; });
  o.forEach(p => { p.f5.cutNext = Infinity; });
  Object.assign(carrier, { x: 0, y: 5.5, hasBall: true }); carrier.f5.dec = T.time + 30;
  Object.assign(G.ball, { state: 'held', holder: carrier.id, x: carrier.x, y: carrier.y });
  T5.setCtl(me);
  return { ...sc, me, d, o };
}
{
  const { PH, T, G, T5, me, d, o, tick } = defend(), A = PH.game.t5;
  const h = o[1];
  Object.assign(me, { x: 0, y: 7.15, vx: 0, vy: 0 });
  Object.assign(T, { plOff: G.off, plUsed: true });
  T5.callPick(h, false);
  const P = T.pick, partner = d.find(q => q.mark === P.s);
  Object.assign(P.s, { x: P.side * 0.74, y: 7.15, vx: 0, vy: 0, speed: 0 });
  Object.assign(partner, { x: 1.6, y: 8.4 });
  assert.equal(A.courtTalkFor(G, me.id), null, '只开始跑去掩护还不叫');
  for (let i = 0; i < 60 && !G.courtTalk[me.tm]; i++) tick();
  const cue = A.courtTalkFor(G, me.id);
  assert.equal(cue?.kind, 'screenWarn', '5V5 掩护真正站在跟防路线旁才预警');
  assert.equal(cue.to, me.id); assert.equal(cue.screen, P.s.id);
}
{
  const { T, G, T5, me, d, o, pad, tick } = defend(), mate = d[3];
  Object.assign(me, { x: 5.25, y: 7.7 });
  Object.assign(o[3], { x: 5.1, y: 8.1 });
  pad.A = true;
  for (let i = 0; i < 34 && !T.defCall; i++) tick();
  const cue = T5.defCallFor();
  assert.equal(me.mark, o[3]); assert.equal(mate.mark, o[1]);
  assert.equal(cue?.kind, 'switch'); assert.equal(cue.from, mate.id, '对位交换后由接手的队友报换防');
  assert.equal(T5.teamAskFor(), null, '防守口令不进进攻要球入口');
  T.time += 1; assert.equal(T5.defCallFor(), null);
  T.time = cue.at; G.off = 0; assert.equal(T5.defCallFor(), null, '换到进攻方不补播');
}
for (const caseName of ['near', 'far', 'cancelled']) {
  const { T, T5, me, d, o, tick } = defend();
  const [du, , ds] = d, [u, , s] = o;
  Object.assign(du, { x: 0, y: 6 }); Object.assign(ds, { x: 1, y: 6.5 });
  if (caseName === 'far') Object.assign(me, { x: 7.3, y: 12.4 });
  else Object.assign(me, { x: 0, y: 7 });
  T.swQ = [{ du, ds, s, u, off: 1, at: T.time + dt * 2.5 }];
  if (caseName === 'cancelled') du.mark = o[3];
  tick(); assert.equal(T5.defCallFor(), null, '只排队还未交接不能喊');
  tick(); tick();
  assert.equal(T5.defCallFor()?.kind ?? null, caseName === 'near' ? 'switch' : null);
  if (caseName !== 'cancelled') { assert.equal(du.mark, s); assert.equal(ds.mark, u); }
}
for (const kind of ['breakRun', 'getBack', 'covered']) {
  const { PH, T, G } = scene(kind === 'getBack' ? 1 : 0), A = PH.game.t5;
  const [gaining, losing] = T.tm.map(tm => tm.on), [holder, runner] = gaining;
  G.off = T.off = 1;
  gaining.forEach((p, i) => Object.assign(p, { x: i === 1 ? -2.8 : -5 + i, y: i === 1 ? 0.4 : 10.3, hasBall: false }));
  losing.forEach((p, i) => Object.assign(p, { x: 4 + i * 0.4, y: kind === 'covered' ? -2 + i * 0.6 : 11.6, hasBall: false }));
  Object.assign(holder, { x: 0, y: 8.5 });
  Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: true, x: holder.x, y: holder.y, z: 1, dead: false });
  A.pickup(holder);
  assert.equal(G.off, 0);
  const cue = A.courtTalkFor(G, T.ctl.id);
  if (kind === 'covered') assert.equal(cue, null, '对面已退到位时不报告快攻');
  else { assert.equal(cue?.kind, kind); if (kind === 'breakRun') assert.equal(cue.from, runner.id); }
}
{
  const { T5, T, G, s, h, pad, tick, ask } = scene();
  T5.setCtl(s); pad.A = true; tick(); const c = ask();
  assert.equal(c?.kind, 'call'); assert.equal(c.from, s.id); assert.equal(c.to, h.id);
  assert.equal(T.cnt.passes, 0, '喊话不制造强制传球');
  assert.equal(G.ball.holder, h.id); tick(); assert.equal(ask(), c, '一直按 A 不重复喊');
}
{
  const { T5, G, s, h, pad, tick, ask } = scene();
  assert(T5.doPass(h, s, 'chest')); assert.equal(G.ball.state, 'pass');
  pad.A = true; tick();
  assert.equal(ask(), null, '已经在飞的球仍用 A 缓冲接球即传，不能新喊要球');
}
for (const human of [-1, 1]) {
  const { tick, ask, warm } = scene(human); tick();
  assert.equal(ask(), null, '观赛或对方进攻时不泄露喊话');
  assert.equal(warm.length, human < 0 ? 0 : 1);
}
console.log('PASS 5V5: real weak-side, corner, post and cut windows; planted screen, roll/pop and committed defensive switches.');
