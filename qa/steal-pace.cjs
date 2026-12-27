// 经理人真实抢断走主循环计时，保证快进不吞掉顿帧，慢放不叠乘，恢复后不补跑。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');
const loop = main.slice(main.indexOf('  function advanceMatch('), main.indexOf('  function frame(ts)'));
const DT = 1 / 60;
// 每个倍速从同一份新赛局开始，不继承上场的经理人轮换、战术记忆等状态。
function run(speed, fps, matchSeed, play) {
  let seed = 83, saved;
  const ctx = vm.createContext({ setTimeout() {}, clearTimeout() {}, Math: Object.create(Math), localStorage: {
    getItem: () => saved ?? null, setItem: (k, v) => { saved = v; }
  } });
  ctx.window = ctx;
  ctx.Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32;
  for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) {
    let code = fs.readFileSync(__dirname + '/../js/' + name + '.js', 'utf8');
    if (name === 'team3' && play?.ball) code = code.replace('PH.T3 = {', 'PH.T3 = { claimPass,');
    vm.runInContext(code, ctx, { filename: name + '.js' });
  }
  const { PH } = ctx, { game, T3, manager: m } = PH, { G, K } = game;
  for (let i = 0; i < 3; i++) m.choose(m.get().pack[0]);
  assert.equal(K.stlPokeHitT, 0.06, '掏球和捅球收稳后停顿');
  assert.equal(K.stlPassHitT, 0.09, '截传多停约两帧');
  assert(m.plan({ core: 0, attack: 'cut', defense: 'auto' }));
  const { config, bench } = m.begin();
  game.seed(seed = matchSeed);
  const roster = play ? ['flagg','edgecombe','duren','herro','mpj','turner']
    : ['draymond','rsheppard','diabate','dmitchell','hauser','missi'];
  const slots = roster.map(arch => ({ arch, role: 'cpu' }));
  T3.start({ ...config, slots, replay: false }, bench);
  const lane = play?.defender != null ? inFlight(game, T3, play) : null;
  const managerMatch = { speed }, dt = 1 / fps;
  let ticks = 0;
  const cues = [];
  PH.audio = { play(name) {
    if (/^intercept|^(steal|possLost|grab|badge)$/.test(name)) cues.push({ name, ticks });
  } };
  const frame = vm.runInNewContext(loop + '\nadvanceMatch', {
    DT, G, GM: game, managerMatch, acc: 0, localAlleyPace: () => false,
    tickMatch() {
      ticks++;
      if (play?.ball && ticks === 1) resolveDuren(T3, G, play);
      else T3.tick(DT, {});
    }
  });
  for (let i = 0; i < 300 * fps / speed && G.phase !== 'over'; i++) {
    frame(dt);
    // 碰落后捡回是独立的中档反馈，不计作直接截传。
    const mark = G.fx.rings.find(q => q.possession === 'intercept' && q.t === 0);
    if (lane && !mark) {
      assert(ticks < 30 && T3.T.pass === lane, '传球须经实际飞行和接触后截下');
      continue;
    }
    if (!mark) continue;
    const start = G.time, clock = G.shotClock;
    if (lane) {
      assert(ticks > 1 && lane.tried?.has(play.defender) && lane.int.ch > 0);
      assert.equal(G.ball.holder, play.defender);
      assert.equal(mark.pid, play.defender);
      assert.equal(G.stats[mark.pid].stl, 1);
      assert.equal(G.stats[lane.from.id].tov, 1);
    } else if (play) {
      assert.equal(ticks, 1, '快进没有吃掉抢断的第一帧');
      assert.equal(G.ball.holder, 2);
      assert.equal(mark.pid, 2);
      assert.equal(G.stats[2].stl, 1);
      assert.equal(G.stats[play.fromId].tov, 1);
    }
    assert.equal(G.players[mark.pid].tm, G.off);
    assert(!G.fx.parts.some(q => q.interceptSnap), '经理人触点不叠加手部拖线');
    assert.equal(G.fx.hit, K.stlPassHitT, '首次触发必须完整保留触球瞬间');
    assert.equal(G.fx.slowScale, K.stlPokeSlowK);
    const ours = G.off === 0, touchTick = ticks;
    assert.equal(mark.col, ours ? '#faf9f6' : '#ff6b5e', '经理人按球队着色，不套用旁观者提示');
    const sounds = [ours ? 'interceptGood' : 'interceptBad'];
    let frames = 0;
    while (G.fx.slowScale != null && frames < fps) {
      frame(dt); frames++;
      if (G.fx.hit > 0) {
        assert.equal(G.time, start);
        assert.equal(G.shotClock, clock);
      }
    }
    assert(G.fx.slowScale == null && !G.fx.slow && G.fx.hit <= 0);
    assert.deepEqual(cues.filter(c => c.ticks >= touchTick), sounds.map(name => ({ name, ticks: touchTick })),
      '截传音效与手部特效同帧，慢放期间不重复、不叠徽章或普通抢断声');
    assert(Math.abs(frames * dt - K.stlPassHitT - K.stlPokeSlowT) <= dt + DT);
    assert(Math.abs(G.time - start - K.stlPokeSlowT * K.stlPokeSlowK) <= dt + DT);
    if (lane) {
      assert.equal(G.stats.reduce((n,s) => n + s.stl, 0), 1);
      assert.equal(G.stats.reduce((n,s) => n + s.tov, 0), 1);
    }
    const before = ticks;
    for (let i = 0; i < fps / 10; i++) frame(dt);
    assert.equal(managerMatch.speed, speed);
    assert(Math.abs(ticks - before - 6 * speed) <= 1, '恢复选定速度，无额外补帧');
    console.log(speed + '× ' + fps + 'fps，' + sounds.join('+') + '，现实慢镜 ' + (frames * dt).toFixed(3) + ' 秒，已恢复');
    return { start, team: ours ? 0 : 1 };
  }
  assert.fail('测试比赛没有实际截传');
}
// 广州服经理人 11:2，1:40.83 和 1:21.97。取最后一帧在途传球的位置和朝向。
// 录像只存比赛时间，不能从播放速度推断实战慢放。重进实际截传结算，再由比赛主循环计时。
function resolveDuren(T3, G, play) {
  const { t, score, fromId, players, ball: [x, y, z, vx, vy] } = play;
  Object.assign(G, { phase: 'live', time: t, score: score.slice(), off: 1, intro: null, needClear: false, shotClock: 12 });
  G.players.forEach((p, i) => {
    const [x, y, face] = players[i];
    assert.equal(p.ctrl, 'cpu');
    Object.assign(p, { x, y, face, z: 0, hasBall: false, action: null, stun: 0 });
  });
  Object.assign(G.ball, { x, y, z, vx, vy, state: 'pass', holder: -1, dead: false, wasShot: false });
  T3.T.pass = { from: G.players[fromId] };
  T3.claimPass(T3.T.pass, G.players[2]);
}
// 固定同一条胸前传球路线，由经理人主循环推进。只控制最终截传抽样，不跳过视线、臂展、手球接触和球权结算。
function inFlight(game, T3, { defender }) {
  const { G, t5: A } = game;
  A.checkStep(2);
  const d = G.players[defender], [from, to] = G.players.filter(p => p.tm !== d.tm);
  Object.assign(G, { phase:'live', time:10, off:from.tm, intro:null, chk:null, needClear:false, shotClock:12 });
  for (const p of G.players) Object.assign(p, { x:5, y:2+p.id, vx:0, vy:0, z:0, vz:0, hasBall:false, action:null, stun:0 });
  Object.assign(from, { x:-3, y:7, face:0 });
  Object.assign(to, { x:3, y:7, face:Math.PI });
  Object.assign(d, { x:0, y:7, face:Math.PI });
  const P = T3.T.pass = { from, to, kind:'chest', t:.125, duration:.45, faced:true, x:-3, y:7, z:1.2, tx:3, ty:7, tz:1.2, ap:.12 };
  Object.assign(G.ball, T3.passPoint(P), { state:'pass', holder:-1, lastTouch:from.id, dead:false, wasShot:false, vx:13, vy:0, vz:0 });
  const random = A.rnd;
  A.rnd = () => {
    if (!P.int) return random();
    A.rnd = random;
    return 0;
  };
  return P;
}
const duren = [
  {"t":129,"score":[11,2],"fromId":5,"ball":[4.86,7.788,1.225,-14.25,-7.676],"players":[[-0.023,7.732,-1.647],[-1.504,9.95,3.774],[4.62,7.992,-0.357],[-3.248,8.393,3.472],[-0.026,5.414,-1.35],[5.285,7.546,-3.363]]},
  {"t":110.133,"score":[9,2],"fromId":4,"ball":[4.89,8.999,1.461,-18.984,-1.952],"players":[[4.639,9.805,8.029],[-4.145,8.929,-2.066],[4.035,9.09,-1.442],[-5.279,7.587,-3.791],[6.393,9.293,-4.352],[5.425,7.786,-1.304]]}
];
for (const play of duren) for (const speed of [0.25, 0.5, 1, 2, 4]) assert.equal(run(speed, 60, 7, play).team, 0);
// 换人和换边仍从相同站位开球。不能让自由比赛碰巧有几次抢断决定这项检查能否执行。
for (const defender of [0, 2, 4]) {
  const play = { defender }, seed = defender < 3 ? 59 : 23;
  const first = run(1, 60, seed, play);
  assert.equal(first.team, defender < 3 ? 0 : 1);
  for (const fps of [30, 60, 120]) for (const speed of [.25, .5, 1, 2, 4]) {
    assert.deepEqual(run(speed, fps, seed, play), first);
  }
}
