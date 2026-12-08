// 3V3 电脑进攻模式：每回合按能力 / 球员类型 / 个性 / 徽章抽持球、无球模式，模式改变决策和跑位，正常比赛不显示
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture(keys, cpu = [0, 1, 2, 3, 4, 5]) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  T3.start({ slots: keys.map((arch, i) => ({ arch, role: cpu.includes(i) ? 'cpu' : 'human' })), target: 21, clock: 14, replay: false });
  const G = game.G, K = game.K, api = game.t5;
  const run = (count, inputs = {}) => { for (let i = 0; i < count; i++) T3.tick(1 / 60, Object.fromEntries(Object.entries(inputs).map(([id, v]) => [id, { ...api.zeroInp(), ...v }]))); };
  for (let i = 0; i < 120 && G.phase === 'check'; i++) run(1);
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  const odds = (p, on) => { const prev = p.m3; T3._qa.setMode(p, on); const P = p.m3.P; p.m3 = prev; return P; };
  const force = (p, m, extra) => { p.m3 = { m, on: T3.ON_M.includes(m), P: { [m]: 1 }, at: G.time - 1, leg: 0, legAt: 0, ...extra }; if (p.m3.on) p.m3on = m; };
  return { ctx, G, K, T3, game, api, run, put, odds, force };
}
const top = (P) => Object.entries(P).sort((a, b) => b[1] - a[1])[0][0];

{
  const { G, odds } = fixture(['curry', 'iverson', 'nash', 'shaq', 'giannis', 'klay']);
  const [curry, iverson, nash, shaq, giannis, klay] = G.players;
  assert.equal(top(odds(iverson, true)), 'lone', '过人王最常独狼');
  assert.equal(top(odds(nash, true)), 'org', '纳什最常组织');
  assert.equal(top(odds(shaq, true)), 'post', '奥尼尔最常背打');
  assert.equal(top(odds(giannis, true)), 'rim', '字母哥最常冲框');
  assert.equal(top(odds(klay, true)), 'three', '克莱持球最常找三分');
  const cOff = odds(curry, false), cOn = odds(curry, true);
  assert(cOff.spot + cOff.move > 0.8, '库里无球以定点 / 跑位三分为主');
  const kOff = odds(klay, false);
  assert(cOff.cut < 0.04 && kOff.cut < 0.04, '外线射手不频繁抽到空切');
  console.log('Shooter cut odds: Curry ' + (100 * cOff.cut).toFixed(1) + '%, Thompson ' + (100 * kOff.cut).toFixed(1) + '%.');
  assert(cOn.three + cOn.lone > 0.7 && cOn.three > 0.25, '库里持球多单打和三分');
  assert.equal(top(odds(shaq, false)), 'seal', '奥尼尔无球去低位要位');
  for (const p of G.players) for (const on of [true, false]) assert(Math.abs(Object.values(odds(p, on)).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  console.log('PASS: on-ball and off-ball mode odds follow ratings, player types and styles (Iverson 独狼, Nash 组织, Shaq 背打/内线要位, Curry 三分).');
}

{
  const { G, K, odds, game } = fixture(['nash', 'curry', 'shaq', 'iverson', 'giannis', 'klay']);
  const nash = G.players[0];
  const base = odds(nash, true).org;
  const pass = nash.tendency.pass; nash.tendency.pass = 0.5;
  assert(odds(nash, true).org < base * 0.8, '传球倾向越低越少组织');
  nash.tendency.pass = pass;
  const had = nash.r.badges;
  assert(game.btier(nash, 'dimer') > 0, '纳什带妙传徽章');
  nash.r.badges = had.filter((b) => b !== 'dimer' && b !== 'needle');
  assert(odds(nash, true).org < base, '去掉妙传 / 穿针徽章，组织概率下降');
  nash.r.badges = had;
  K.t3mOrg = 0;
  assert(odds(nash, true).org < 0.01, '调参台把组织权重调到 0 就几乎不抽组织');
  K.t3mOrg = 1; K.t3mTemp = 2;
  assert(odds(nash, true).org < base, '随机温度越高分布越平均');
  K.t3mTemp = 0.9;
  nash.m3L = { org: -3 };
  assert(odds(nash, true).org < base * 0.85, '本场组织屡屡失误后少用组织');
  nash.m3L = {};
  console.log('PASS: pass tendency, badges, tuning weights, temperature and in-game learning move the odds.');
}

{
  const { G, T3, run } = fixture(['curry', 'nash', 'shaq', 'iverson', 'giannis', 'jokic']);
  const seen = new Map(), all = new Set();
  let checks = 0, prev = G.phase, lastLive = -1, stale = 0;
  // 轮流开球，一场短赛有人只抽到两三次；跑足回合再比较同一球员的不同意图。
  G.target = 999;
  for (let i = 0; i < 60 * 600 && checks < 42; i++) {
    run(1);
    // 罚球不中转回活球仍要抢板，并没有新开一个进攻回合。
    if (G.phase === 'live' && prev === 'check') {
      checks++; lastLive = G.time - 1.5;
      for (const x of T3.modes()) { all.add(x.m); if (x.on) { const s = seen.get(x.name) || { n: 0, m: new Set() }; s.n++; s.m.add(x.m); seen.set(x.name, s); if (x.p.m3.at < lastLive) stale++; } }
    }
    prev = G.phase;
  }
  for (const p of G.players) for (let i = 0; i < 200; i++) for (const on of [true, false]) { const prev = p.m3; T3._qa.setMode(p, on); all.add(p.m3.m); p.m3 = prev; }
  assert(checks > 8, 'several possessions were played');
  for (const m of [...T3.ON_M, ...T3.OFF_M]) assert(all.has(m), '模式 ' + T3.M_NAME[m] + ' 能被抽到');
  // 每回合重抽；偏重一种模式的人也可能连抽同一个，所以只要求多次发球的人里大多数抽到过不同模式。
  assert(stale === 0, '持球模式每回合重抽');
  const many = [...seen.values()].filter((s) => s.n >= 3);
  assert(many.length >= 2 && many.filter((s) => s.m.size >= 2).length * 2 >= many.length, '同一个持球人在不同回合抽到不同模式 ' + JSON.stringify([...seen].map(([k, s]) => [k, s.n, [...s.m]])));
  const off = T3.modes().filter((x) => !x.on);
  assert(G.players.every((p) => !p.m3 || p.tm === G.off), 'only the offense holds modes');
  if (off.length === 2) assert(off[0].m !== off[1].m || off[0].m === 'spot' || off[0].m === 'move', '两个无球队友不抢同一个掩护 / 空切 / 要位');
  console.log('PASS: modes are redrawn every possession (' + checks + ' possessions) and all 11 modes can be drawn.');
}

function passTime(mode) {
  const { G, T3, run, put, force } = fixture(['nash', 'klay', 'shaq', 'iverson', 'giannis', 'jokic']);
  G.phase = 'live'; G.time = 5; T3.T.acquired = 3; T3.T.nextPass = 0; T3.T.nextPick = 99;
  const h = T3.holder();
  force(h, mode);
  put(h.id, 0, 5); put(1, 6.6, 9); put(2, -3, 10);
  put(3, 0, 7.4); put(4, 1.5, 12); put(5, -2.6, 10.6);
  for (let i = 0; i < 90; i++) { run(1, {}); if (T3.T.pass) return i / 60; G.players[4].x = 1.5; G.players[4].y = 12; }
  return Infinity;
}
{
  const org = passTime('org'), lone = passTime('lone');
  assert(org < 0.6, '组织看到空位队友马上传：' + org);
  assert(lone > org, '独狼同样局面不急着传：' + lone);
  console.log('PASS: 组织 hits an open shooter in ' + org.toFixed(2) + 's; 独狼 keeps the ball (' + (lone === Infinity ? 'no pass' : lone.toFixed(2) + 's') + ').');
}

{
  const { G, T3, game, run, put, force } = fixture(['nash', 'curry', 'shaq', 'iverson', 'giannis', 'jokic'], [1, 2, 3, 4, 5]);
  G.phase = 'live'; G.time = 5; T3.T.acquired = G.time; T3.T.nextPick = 99;
  const [h, curry, shaq] = G.players;
  put(0, 0, 5); put(1, -6, 9); put(2, 5, 9); put(3, 0, 6.3); put(4, -5, 9.5); put(5, 4.5, 9.5);
  force(curry, 'spot', { corner: true }); force(shaq, 'seal');
  const c0 = { x: curry.x, y: curry.y }, s0 = { x: shaq.x, y: shaq.y };
  run(30);
  assert(curry.y > c0.y && Math.abs(curry.x) > Math.abs(c0.x), '定点射手去角落');
  assert(Math.hypot(shaq.x - 2.4, shaq.y - 11.4) < Math.hypot(s0.x - 2.4, s0.y - 11.4) - 0.5, '内线要位去低位');
  put(1, -5.9, 7.2); put(4, -5.2, 5.9); curry.stun = 0;   // 侧翼起跑，防守人在身后上方
  G.players[5].ctrl = 'p1'; put(5, 0, 11.6);
  force(curry, 'cut'); curry.nextCut = 0;
  const d0 = game.distHoop(curry);
  run(30);
  assert(curry.cutUntil <= G.time && game.isThree(curry.x, curry.y), '路线没空出来，抽到空切的射手也留在三分线外');
  put(1, -5.9, 7.2); put(4, -5.2, 5.9); curry.stun = 0;
  curry.r.three = 0.55;
  force(curry, 'cut'); curry.nextCut = 0;
  run(30);
  assert(curry.cutUntil > G.time && game.distHoop(curry) < d0 - 1.5, '非射手的空切仍然往篮下切');
  console.log('PASS: shooters spot up even on a cut draw when the lane is closed, posts still seal, and non-shooters still cut.');
}

{
  const pick = (hm) => {
    const { G, T3, run, put, force } = fixture(['nash', 'curry', 'shaq', 'iverson', 'giannis', 'jokic'], [0, 1, 2, 3, 4, 5]);
    G.phase = 'live'; G.time = 5; T3.T.acquired = 4; T3.T.nextPick = 0; T3.T.nextPass = 99;
    const [h, curry, shaq] = G.players;
    force(h, hm); force(curry, 'spot', { corner: true }); force(shaq, 'screen');
    put(0, 0, 4.4); put(1, -6.5, 11); put(2, 3, 6.5); put(3, 0, 5.6); put(4, -6, 11); put(5, 3.5, 8);
    run(2);
    return T3.T.pick && T3.T.pick.s === shaq;
  };
  assert(pick('pnr'), '挡拆模式：掩护手上提掩护');
  assert(!pick('lone'), '独狼回合不叫挡拆');
  console.log('PASS: 挡拆 handlers get the 掩护手 screen; 独狼 possessions skip it.');
}

{
  const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
  const line = main.split('\n').find((l) => l.includes('PH.T3.modes()'));
  assert(line && /if \(debug\)/.test(line), 'mode labels only render inside the debug overlay');
  console.log('PASS: drawn modes show only in the F3 / ?debug overlay.');
}
