// 真传球到手后复位到指定攻防站位；只观察实际输入产生的起手、出球、掩护和向篮筐推进。--root 可对比旧代码。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const scenes = ['open', 'front', 'help', 'race-fast', 'race-slow', 'race-cover', 'race-call', 'zion', 'rim', 'swing', 'screen', 'lowIQ', 'highIQ', 'late', 'noClock', 'cleared', 'human', 'manual'];

function stage(PH, scene, seed) {
  const gm = PH.game, A = gm.t5, G = gm.G, T3 = PH.T3, T = T3.T, dt = 1 / 60;
  const race = scene.startsWith('race-');
  const star = race ? scene === 'race-slow' ? 'turner' : 'rallen' : ['zion', 'rim'].includes(scene) ? 'zion' : ['swing', 'screen'].includes(scene) ? 'nash' : 'curry';
  const manual = scene === 'human' || scene === 'manual';
  T3.stop(); gm.seed(seed * 7919 + 13);
  const roster = race ? ['ginobili', star, 'embiid', 'fox', 'turner', 'rip'] : ['jerome', star, scene === 'screen' ? 'shaq' : 'klay', 'kawhi', 'wemby', 'dort'];
  T3.start({ slots: roster.map((arch, i) => ({ arch, role: i === 1 && !manual || i === 2 && scene === 'screen' ? 'cpu' : 'human' })), target: 21, clock: scene === 'noClock' ? 0 : 24, replay: false, local: 0 });
  const [from, p, wing, d, help, weak] = G.players;
  const put = (q, x, y, vx = 0, vy = 0) => Object.assign(q, { x, y, vx, vy, speed: Math.hypot(vx, vy), z: 0, vz: 0, action: null, stun: 0 });
  for (let n = 0; G.phase === 'check' && n < 150; n++) T3.tick(dt, {});
  G.time += 3;
  put(from, -3.5, 5.6); put(p, 0, 5.1); put(wing, 5.8, 7.9);
  put(d, -1, 11); put(help, 3, 12); put(weak, -4.5, 11);
  Object.assign(G.ball, { x: from.x, y: from.y }); T3.tick(dt, { 0: { ...A.zeroInp(), pass: true, to: p } });
  for (let n = 0; !p.hasBall && n < 100; n++) T3.tick(dt, {});
  if (T.lastPass?.from !== from || T.lastPass.to !== p) throw Error('fixture: pass did not reach ' + star);
  const j = ((seed * 17 % 13) - 6) * 0.012;
  put(p, 0, 5.1); put(from, -4.8, 8.2); put(wing, 5.8, 7.9);
  put(weak, -4.65, 9.0); put(help, 5.6, 8.75);
  put(d, j, 5.1 + (scene === 'open' || scene === 'help' ? 3.7 : scene.endsWith('IQ') ? 3.1 : 1.48));
  if (scene === 'help') { put(help, 1.65 + j, 6.7, -3.5, -2.9); p.vx = -3; p.speed = 3; }
  if (scene === 'zion') put(d, 1 + j, 5.0);
  if (scene === 'rim') { put(p, 0.4, 11.15); put(d, 0, 7.5); }
  if (scene === 'swing') put(help, 1 + j, 7.9);
  if (scene === 'screen') { put(wing, 2.6, 7.35); put(help, 2.7, 8.3); }
  if (scene.endsWith('IQ')) p.tendency.shot = scene === 'lowIQ' ? 0.4 : 0.95;
  if (scene === 'late') G.shotClock = 1.25;
  if (scene === 'cleared') G.clearOk = G.time;
  if (race) {
    // 雷·阿伦录像中的右侧接球：同一个扑防距离，对快速起手与缓慢起手的球员意义不同。
    put(p, 6.652, 10.38, -1.869, -5.707); p.face = -1.811; p.passQuality = 0.72;
    put(d, scene === 'race-cover' ? 4.452 : 3.863, (scene === 'race-cover' ? 7.33 : 6.011) + j, 4.83, 5.567);
    put(help, 1.19, 10.184, -2.597, 2.805); put(weak, 0.002, 12.498, -0.692, 1.522);
    put(wing, 1.558, 8.916); put(from, -0.529, 13.121);
    if (scene === 'race-call') {
      put(from, 5.2, 4.4);
      T.nextPass = G.time - dt;
      T.request = { p: from, h: p, go: true, until: G.time + 1 };
    }
  }
  // 这些用例把刚接到球的阵型复位到指定站位，接球空间也取复位后的同一帧。
  T.lastPass.catchGap = Math.min(...[d, help, weak].map(q => Math.hypot(q.x - p.x, q.y - p.y)));
  T.marks = new Map([[d, p], [help, wing], [weak, from]]);
  Object.assign(G.ball, { x: p.x, y: p.y }); d.stance = !race;
  return { dt, gm, G, T3, T, p, wing, d, help, start: gm.distHoop(p), time: G.time, scene };
}

function advance(S, n) {
  const { G, T3, p, d, help, dt, scene } = S;
  const z = S.gm.t5.zeroInp, inputs = { [d.id]: { ...z(), a3: true } };
  if (scene === 'help' && n < 30) {
    const x = p.x - help.x, y = p.y - help.y, l = Math.hypot(x, y) || 1;
    inputs[help.id] = { ...z(), mx: x / l, my: y / l, sprint: true };
  }
  if (scene.startsWith('race-')) inputs[d.id] = { ...z(), mx: 0.655, my: 0.755, sprint: true };
  if (scene === 'manual') inputs[p.id] = { ...z(), a1: n < 22 };
  T3.tick(dt, inputs);
  if (!G.players.every(q => Number.isFinite(q.x + q.y))) throw Error('fixture: invalid position in ' + scene);
  return G.time - S.time;
}
function observe(S) {
  const { G, T, p, wing, gm, start } = S;
  let quick = 0, drive = 0, pick = 0, swing = 0, finish = 0;
  for (let n = 0; n < 96; n++) {
    const age = advance(S, n), a = p.action;
    if (T.pass?.from === p) { swing = +(T.pass.to === wing); break; }
    if (T.pick?.h === p && !T.pick.offball && T.pick.s === wing) pick = 1;
    if (a?.type === 'shot') { quick = +(age <= 0.5 && !p.catchDribbled); break; }
    if (a?.type === 'layup' || a?.type === 'dunk') { finish = 1; break; }
    if (!p.hasBall || G.phase !== 'live') break;
    if (age <= 1 && start - gm.distHoop(p) >= 1) drive = 1;
  }
  return { quick, drive, pick, swing, finish };
}
module.exports = { stage, advance, observe };
if (require.main === module) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
  const root = arg('root', path.join(__dirname, '..')), num = +arg('samples', 32), profile = arg('profile');
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'])
    vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  if (profile) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(profile, 'utf8')));
  const results = {};
  for (const scene of scenes) {
    const acc = results[scene] = { n: num, quick: 0, drive: 0, pick: 0, swing: 0, finish: 0 };
    for (let i = 1; i <= num; i++) {
      vm.runInContext('var sr = ' + i + '; Math.random = () => ((sr = (Math.imul(sr, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
      const trial = observe(stage(ctx.PH, scene, i));
      for (const k of Object.keys(trial)) acc[k] += trial[k];
    }
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(results)); else console.table(results);
  if (!process.argv.includes('--report')) {
    assert(results.open.quick >= num * 0.9 && results.front.quick <= num * 0.1 && results.help.quick <= num * 0.1, '能分清大空位、正面防守与协防扑到出手点');
    assert.equal(results['race-fast'].quick, num, '快起手射手能在补防到位前出手');
    assert.equal(results['race-call'].quick, num, '大的接球空位先投，不被要球覆盖');
    assert.equal(results['race-slow'].quick, 0, '同一个扑防站位，较慢的投篮包不硬投');
    assert.equal(results['race-cover'].quick, 0, '扑防真正能到时，快射手也不抢投');
    assert(results.zion.quick === 0 && results.zion.drive > num * 0.65 && results.rim.finish > num * 0.6, '锡安在线外启动、篮下仍然终结');
    assert(results.swing.swing > num * 0.7 && results.screen.pick > num * 0.6, '有优质传球则分给弱侧，封住出球点则能启动挡拆');
    assert(results.lowIQ.quick > results.highIQ.quick && results.lowIQ.quick < num * 0.6, '意识只让一部分边缘机会变成出手');
    assert(results.late.quick === num && results.noClock.quick <= num * 0.1, '读秒值得抢投，关闭时钟不算读秒');
    assert(results.cleared.quick <= num * 0.1, '刚出线不会绕过防守判断');
    assert(results.human.quick === 0 && results.manual.quick === num, '真人不受自动选择干预');
  }
}
