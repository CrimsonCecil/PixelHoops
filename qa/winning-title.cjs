// Use real makes and count 60 Hz presentation steps, including frames where the simulation holds.
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const shots = require('./winning-shot-slow.cjs');
const dunks = require('./winning-dunk-slow.cjs');
const PH = load();
const { game, T3 } = PH, { G } = game, dt = 1 / 60;
const tick = () => G.mode === 't3' ? T3.tick(dt, {}) : game.tick(dt);
const hits = [];
game.setAudioSink((type, name) => {
  if (type === 'play' && name === 'winImpact') hits.push(G.hero?.winAge);
});

for (const [sample, dunk] of [['duel'], ['t3'], ['horn'], ['duel', true], ['t3', true]]) {
  hits.length = 0;
  if (dunk) assert(dunks.play(PH, sample, 7).counted);
  else assert(shots.play(PH, sample, 2058).made);
  const hero = G.hero, score = [...G.score];
  assert.equal(hero.text, '绝杀');
  const through = frame => {
    while (Math.round(hero.winAge * 60) < frame) {
      const prev = hero.winAge;
      tick();
      assert(hero.winAge > prev && !G.replay && G.phase === 'dead');
    }
    return G.time;
  };
  through(30);
  assert.equal(hits.length, 0);
  const peak = through(31);
  assert.equal(hits.length, 1);
  assert(Math.abs(hits[0] - 31 * dt) < 1e-6);
  const hold = through(91);
  assert(Math.abs(hold - peak - .16) < dt);
  assert(G.time - hero.t0 < hero.T - .4);
  assert(!game.replayFlow.ready());
  through(131);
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
  for (let i = 0; i < 40; i++) tick();
}
assert.deepEqual(hits, []);
console.log('PASS 绝杀出字慢放、单次重音、恢复速度、回放时机与非制胜球');
