// Use real makes and count 60 Hz presentation steps, including frames where the simulation holds.
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const shots = require('./winning-shot-slow.cjs');
const dunks = require('./winning-dunk-slow.cjs');
const PH = load();
const { game, T3 } = PH, { G } = game, dt = 1 / 60;
const tick = () => G.mode === 't3' ? T3.tick(dt, {}) : game.tick(dt);
const hits = [], cheers = [];
game.setAudioSink((type, name) => {
  if (type === 'play' && ['winImpact','winSwish','winDunk','dunk','swish'].includes(name)) {
    hits.push([name, G.time, G.net, G.ball.dead]);
  }
  if (type === 'play' && (name === 'cheer' || name === 'cheer2')) cheers.push(name);
});

for (const [sample, dunk] of [['duel'], ['t3'], ['horn'], ['duel', true], ['t3', true]]) {
  hits.length = cheers.length = 0;
  if (dunk) assert(dunks.play(PH, sample, 7).counted);
  else assert(shots.play(PH, sample, 2058).made);
  const hero = G.hero, score = [...G.score];
  assert.equal(hero.text, '绝杀');
  assert.deepEqual(cheers, [], '看台声已进入绝杀混音，不能重复播放');
  const through = frame => {
    while (Math.round(hero.winAge * 60) < frame) {
      const prev = hero.winAge;
      tick();
      assert(hero.winAge > prev && !G.replay && G.phase === 'dead');
    }
    return G.time;
  };
  assert.deepEqual(hits, [[dunk ? 'winDunk' : 'winSwish', hero.t0, 1, true]], '进球时只发一次组合音效');
  assert(game.winCueActive(G));
  through(30);
  const peak = through(31);
  assert.equal(hits.length, 1);
  const hold = through(91);
  assert(Math.abs(hold - peak - .16) < dt);
  assert(G.time - hero.t0 < hero.T - .4);
  assert(!game.replayFlow.ready());
  const extended = through(139);
  assert(game.winCueActive(G) && !game.replayFlow.ready());
  assert(Math.abs(extended - hold - 48 * dt * .16) < dt, '绝杀在原恢复点之后仍保持低速');
  assert(139 * dt - .23 > game.K.fxWinSlow, '低速段长于普通近筐慢放上限');
  through(170);
  assert(!game.winCueActive(G));
  const release = G.time;
  for (let i = 0; i < 12; i++) tick();
  assert(Math.abs(G.time - release - .2) < 1e-6);
  assert.deepEqual([...G.score], score);
  assert.equal(hits.length, 1);
  assert(!game.rimSlowActive(G));
}

hits.length = 0;
for (const sample of ['ordinary', 'tie', 't3-one-ahead', 't3']) {
  const miss = sample === 't3';
  assert.equal(shots.play(PH, sample, miss ? 140 : 2058).made, !miss);
  assert.equal(G.hero?.winAge, undefined);
  assert(!game.winCueActive(G));
  for (let i = 0; i < 40; i++) tick();
}
assert.deepEqual(hits.map(h => h[0]), ['swish', 'swish', 'swish'], '普通进球和追平不播绝杀，打铁不播入网');
console.log('PASS 进球与绝杀同帧、出字无重复重音、恢复速度、回放时机与非制胜球');
