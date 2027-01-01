// node qa/manager-thoughts.cjs [--profile file]  原版和 AI 大脑各跑一对同种子比赛。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scripts = ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation','managerthoughts'].map(name => {
  const filename = require.resolve('../js/' + name + '.js');
  return new vm.Script(fs.readFileSync(filename, 'utf8'), { filename });
});
const profile = process.argv.indexOf('--profile');
// 各用一份干净的比赛和动作缓存，同一进程连续重开即使都关着也有手上球位的微小差异。
function load() {
  const store = new Map();
  const env = vm.createContext({ console, performance, structuredClone, setTimeout, clearTimeout,
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  vm.runInContext('globalThis.window=globalThis; let seed=83; Math.random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32', env);
  for (const script of scripts) script.runInContext(env);
  if (profile >= 0) env.PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile + 1], 'utf8')));
  return env.PH;
}

// 手上已有动作时不被大脑的临时等待覆盖。补位和轮转优先于旧对位。
const [h, s, w, d, help, next] = Array.from({ length: 6 }, (_, id) => ({ id, tm: +(id >= 3), hasBall: id === 0 }));
d.opp = h; help.opp = s; next.opp = w;
const sample = { off: 0, time: 0, ball: { state: 'held' } };
const team = { brain: { last: [{ kind: 'wait' }, { kind: 'move', route: 'relief' }, { kind: 'move', route: 'cut' }] } };
const { managerThoughts } = load();
const read = p => managerThoughts.label(p, sample, team);
assert.deepEqual([h,s,w,d].map(read), ['观察','接应','空切','领防']);
team.board = { attack:s, follow:[w] };
assert.deepEqual([s,w].map(read), ['抢板','抢板']);
team.board = null;
team.brain.last[0] = { kind: 'wait', route:'pumpRead' };
assert.equal(read(h), '等下落');
team.brain.last[0] = { kind: 'wait' };
assert.equal(read(h), '观察');
team.brain.last[0] = { kind: 'move', sprint: true };
sample.time = .02;
assert.equal(read(h), '观察');
sample.time = .13;
assert.equal(read(h), '突破');
h.dribDead = true;
assert.equal(read(h), '护球');
team.cover = { helper: help, next };
assert.deepEqual([help,next].map(read), ['补防','轮转']);
team.pass = { from: h, to: w };
assert.deepEqual([h,w].map(read), ['传球','接球']);
team.pass = team.cover = null;
h.action = {type:'move',kind:'jab'};
assert.equal(read(h),'试探步');
h.action=null;h.gather=true;h.pose={showBall:{w:.65}};
assert.equal(read(h),'假传');
h.pose={};h.gather=false;
d.action={type:'steal',cutSpeed:10.4};
assert.equal(read(d),'切球');
h.action = { type: 'layup' }; d.action = { type: 'block' };
assert.deepEqual([h,d].map(read), ['上篮','封盖']);

for (const [kind, word] of [['cross','变向'],['behind','背后'],['legs','胯下'],['inout','内外晃']]) {
  h.action={type:'move',kind};
  assert.equal(read(h),word);
  assert.equal(managerThoughts.label(h,sample,{}),'单打');
}
for (const [v, word] of [['euro','欧洲步'],['hop','跳步'],['reverse','反篮'],['spin','转身'],['floater','抛投']]) {
  h.action={type:'layup',v};
  assert.equal(read(h),word);
  assert.equal(managerThoughts.label(h,sample,{}),'上篮');
}
for (const dragStep of [true,false]) {
  h.action={type:'move',kind:'hesi',mv:'hang',dragStep};
  assert.equal(read(h),dragStep?'拖拽步':'悬停');
  assert.equal(managerThoughts.label(h,sample,{}),'试探');
}
for (const [v, word] of [['stepback','后撤投'],['drift','漂移投'],['pullup','急停投'],['set','接投']]) {
  h.action={type:'shot',v,catchShot:v==='set'};
  assert.equal(read(h),'起手');
  h.action.jumped=true;
  assert.equal(read(h),word);
  assert.equal(managerThoughts.label(h,sample,{}),'投篮');
}
for (const [route,word] of [['short','短接应'],['pop','外弹'],['relocate','换位'],['outlet','接应'],['cross','换侧'],['pocket','找中投']]) {
  team.brain.last[1]={kind:'move',route};
  assert.equal(read(s),word);
}

function play(brain, enabled, baseline) {
  const { game, T3, manager: m, managerThoughts: { label } } = load(), { G } = game, { T } = T3;
  for (let i = 0; i < 3; i++) m.choose(m.get().pack[0]);
  game.seed(604434);
  m.plan({ core: -1, attack: 'auto', defense: 'auto' });
  const { config, bench } = m.begin();
  const slots = ['harper','holiday','robwilliams','giddey','cwilson','jalensmith'].map(arch => ({ arch, role: 'cpu' }));
  T3.start({ ...config, slots, brain, replay: false, clock: 24, target: 11 }, bench);
  const frames = [], words = new Set();
  let index = 0;
  for (; index < 54000 && G.phase !== 'over'; index++) {
    T3.tick(1 / 60, {});
    if (enabled && G.phase === 'live') {
      for (const p of G.players) {
        const word = label(p, G, T);
        assert.match(word, /^[\u4e00-\u9fff]{2,3}$/);
        words.add(word);
      }
    }
    const row = [G.phase, G.off, ...G.score, G.ball.state, G.ball.holder, G.ball.x, G.ball.y, G.ball.z,
      ...G.players.flatMap(p => [p.x, p.y, p.action?.type])].join('|');
    if (baseline) assert.equal(row, baseline[index], '读取想法后第 ' + index + ' 帧发生变化');
    else frames.push(row);
  }
  assert.equal(G.phase, 'over');
  if (enabled) {
    assert.equal(index, baseline.length);
    for (const word of ['传球','接球','领防']) assert(words.has(word), word);
    console.log(brain ? 'AI 大脑' : '原版', baseline.length, '帧逐帧一致', G.score, words.size, '种短词');
  }
  return frames;
}
for (const brain of [false, true]) play(brain, true, play(brain, false));
