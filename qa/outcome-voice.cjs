// 用真实投篮球路和身体碰撞核对发声者、时机和去重。
const assert = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const profile = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const dt = 1 / 60;
function scene(mode = 't3') {
  const PH = load(), { game, T3, TUNE } = PH, { G, t5: A, K } = game;
  TUNE.load({ ...profile, l1_bdRnd: 0, l1_bdFat: 0, l1_bdSpd: 0 });
  if (mode === '2p') game.newGame({ mode, arch0: 'curry', arch1: 'bam', fouls: false });
  else if (mode === 't5') A.begin(Array.from({ length: 10 }, (_, i) => {
    const tm = +(i >= 5);
    return Object.assign(A.makePlayer(i, tm ? 'bam' : 'curry', 'p1', game.TEAMS[tm]), { tm });
  }));
  else T3.start({ slots: ['curry', 'giannis', 'gobert', 'bam', 'durant', 'pgeorge'].map(arch => ({ arch, role: 'human' })), clock: 24, replay: false, fouls: false });
  game.seed(7);
  Object.assign(G, { phase: 'live', time: 10, off: 0, needClear: false, intro: null, chk: null, shotClock: 19, fouls: false });
  const [p] = G.players, d = G.players[mode === '2p' ? 1 : mode === 't3' ? 3 : 5];
  G.players.forEach((q,i) => Object.assign(q,{ x: -6.7 + i * .45, y: 2, z: 0, vx: 0, vy: 0, vz: 0,
    speed: 0, hasBall: q === p, action: null, stun: 0, stam: 100, r: { ...q.r, badges: [] } }));
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, wasShot: false, x: p.x, y: p.y, z: 1.2 });
  p.opp = d; d.opp = p;
  const events = [];
  game.setAudioSink((...a) => events.push(a));
  const step = () => A.step(G.players.map(A.zeroInp), dt);
  const said = () => events.filter(e => e[0] === 'vo').map(([, key, kind]) => [key, kind]);
  return { PH, game, A, K, G, p, d, events, step, said };
}

for (const type of ['contested','open-airball','made','foul']) {
  const { game, A, G, p, d, events, step, said } = scene(), b = G.ball, late = type !== 'made';
  Object.assign(p, { x: 0, y: 6.5, face: Math.PI / 2 });
  Object.assign(d, { x: 0, y: type === 'open-airball' ? 11.8 : 7.03, stance: true });
  Object.assign(d.r, { def: 1, intD: 1 });
  Object.assign(b, { x: p.x, y: p.y });
  game.CFG.blockMul = 0;
  game._dbg.startShot(p, A.zeroInp(), 'a1');
  const a = p.action;
  a.V = { ...a.V, c: 1, p: late ? .18 : 2.5 };
  game._dbg.releaseShot(p, late ? 1 : 0, 'shot');
  const s = b.shot;
  assert(s?.info, '出手后有自己的防守记录');
  assert.equal(s.made, !late, '这次测试由真实出手结算决定命中');
  if (type === 'open-airball') { assert(s.air); assert.equal(s.info.contestBy, undefined); }
  else assert.equal(s.info.contestBy, d.id);
  assert(!said().some(([, ev]) => ev === 'contestStop'), '球未落不提前庆祝防成');
  // 球在飞时对位变了，最终只有当初干扰的人能开口。
  const newMark = G.players[4];
  p.opp = newMark;
  if (type === 'foul') a.shootingFoul = true;
  for (let i = 0; i < 240 && b.state === 'shot'; i++) step();
  assert.notEqual(b.state, 'shot');
  const result = said().filter(([, ev]) => ev === 'contestStop');
  assert.deepEqual(result, type === 'contested' ? [['bam', 'contestStop']] : []);
  if (type !== 'made' && type !== 'foul') {
    assert(b.wasShot);
    events.length = 0;
    A.pickup(newMark);
    assert.equal(b.holder, newMark.id);
    assert.deepEqual(said(), [], '这次出手已播过结果，篮板不再报防住或投丢');
    assert(events.some(e => e[0] === 'rebound'), '防守篮板原有反馈保留');
  }
}
console.log('PASS: bounce-out credits the release defender after resolution; made, foul and open airball do not; rebound does not repeat the line.');

for (const mode of ['2p','t3','t5']) for (const kind of ['bodyDrive','bodyHold','even','offball']) {
  const { game, G, K, p, d, step, said, events } = scene(mode);
  // 同等的基础身体决定均势，对抗的赢家通过真实碰撞算，不在测试里指定。
  d.r = { ...p.r };
  if (kind === 'bodyDrive') p.r.bw += game._qa.bodyPow(p) / .55;
  if (kind === 'bodyHold' || kind === 'offball') d.r.bw += game._qa.bodyPow(d) / .55;
  const place = speed => {
    Object.assign(p, { x: -(K.bdR + .012), y: 7, z: 0, vx: speed, vy: 0, action: null, stun: 0, face: 0, bodyGuardUntil: 0 });
    Object.assign(d, { x: 0, y: 7, z: 0, vx: 0, vy: 0, action: null, stun: 0, face: Math.PI, bodyGuardUntil: 0 });
  };
  place(6.1);
  if (kind === 'offball') { G.ball.state = 'loose'; G.ball.holder = -1; G.ball.noPick = 10; p.hasBall = false; }
  step();
  assert.equal(G.bumpT, G.time, '实际发生身体接触');
  const want = kind === 'bodyDrive' ? [['curry', kind]] : kind === 'bodyHold' ? [['bam', kind]] : [];
  assert.deepEqual(said().filter(([, ev]) => ev.startsWith('body')), want, mode + ' / ' + kind);
  if (want.length) {
    events.length = 0;
    G.bumpT = -9; G.fx.hit = G.fx.slow = 0;
    place(6.1); step();
    assert.equal(G.bumpT, G.time);
    assert(!said().some(([, ev]) => ev.startsWith('body')), '连撞一次只听第一句');
  }
}
console.log('PASS: meaningful ball-handler collisions in both directions speak once; even and off-ball contacts stay on impact audio.');
