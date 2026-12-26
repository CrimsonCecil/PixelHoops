// 经理人真实抢断走主循环计时，保证 2× / 4× 不吞掉顿帧、慢放或补跑掉的时间。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
global.window = global;
let seed = 83, saved;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32;
global.localStorage = { getItem: () => saved ?? null, setItem: (k, v) => { saved = v; } };
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) {
  require('../js/' + name + '.js');
}
const { game, T3, manager: m } = PH, { G, K } = game;
const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');
const loop = main.slice(main.indexOf('  function advanceMatch('), main.indexOf('  function frame(ts)'));
const DT = 1 / 60;
for (let i = 0; i < 3; i++) m.choose(m.get().pack[0]);

function run(speed, fps) {
  T3.stop(); m.cancel();
  assert(m.plan({ core: 0, attack: 'cut', defense: 'auto' }));
  const { config, bench } = m.begin();
  game.seed(seed = 1605);
  const slots = ['draymond','rsheppard','diabate','dmitchell','hauser','missi'].map(arch => ({ arch, role: 'cpu' }));
  T3.start({ ...config, slots, replay: false }, bench);
  const managerMatch = { speed }, dt = 1 / fps;
  let ticks = 0;
  const frame = vm.runInNewContext(loop + '\nadvanceMatch', {
    DT, G, managerMatch, acc: 0, localAlleyPace: () => false,
    tickMatch() { T3.tick(DT, {}); ticks++; }
  });
  for (let i = 0; i < 300 * fps / speed && G.phase !== 'over'; i++) {
    frame(dt);
    const mark = G.fx.parts.find(q => q.interceptSnap && q.t === 0);
    if (!mark) continue;
    const start = G.time, clock = G.shotClock;
    assert.equal(mark.interceptTeam, G.off);
    assert.equal(G.fx.hit, K.stlPokeHitT, '首次触发必须完整保留触球瞬间');
    assert.equal(G.fx.slowScale, K.stlPokeSlowK);
    let frames = 0;
    while (G.fx.slowScale != null && frames < fps) {
      frame(dt); frames++;
      if (G.fx.hit > 0) {
        assert.equal(G.time, start);
        assert.equal(G.shotClock, clock);
      }
    }
    assert(G.fx.slowScale == null && !G.fx.slow && G.fx.hit <= 0);
    assert(Math.abs(frames * dt - K.stlPokeHitT - K.stlPokeSlowT) <= dt + DT);
    assert(Math.abs(G.time - start - K.stlPokeSlowT * K.stlPokeSlowK) <= dt + DT);
    const before = ticks;
    for (let i = 0; i < fps / 10; i++) frame(dt);
    assert.equal(managerMatch.speed, speed);
    assert(Math.abs(ticks - before - 6 * speed) <= 1, '恢复选定速度，无额外补帧');
    console.log(speed + '× ' + fps + 'fps，现实慢镜 ' + (frames * dt).toFixed(3) + ' 秒，已恢复');
    return start;
  }
  assert.fail('测试比赛没有实际截传');
}
const first = run(1, 60);
for (const fps of [30, 60, 120]) for (const speed of [2, 4]) assert.equal(run(speed, fps), first);
