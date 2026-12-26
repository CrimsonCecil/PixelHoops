// Run the actual 3V3 loop from a planted screen, with repeatable spacing and closeouts.
// The local review page uses these same scenarios with the browser renderer.
(() => {
  const DT = 1 / 60;
  const keys = { open: 'klay', fake: 'klay', step: 'derozan', drive: 'edwards', mid: 'derozan', covered: 'klay', space: 'durant', recover: 'durant' };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const place = (p, x, y, vx = 0, vy = 0) => Object.assign(p, { x, y, vx, vy, speed: Math.hypot(vx, vy), z: 0, vz: 0, stun: 0, action: null });

  function stage(PH, scene, seed = 7) {
    const { game, T3 } = PH, { G, t5: A } = game, { T } = T3;
    T3.stop(); game.seed(seed);
    T3.start({ slots: ['acuff', keys[scene], 'wemby', 'kawhi', 'gobert', 'bam'].map((arch, i) => ({ arch, role: i === 1 ? 'cpu' : 'human' })), clock: 24, replay: false, local: 0 });
    const [h, p, mate, d, weak, help] = G.players;
    const spots = scene === 'space' ? [[0.9, 5.7], [0.6, 8.05], [6.6, 11.6], [3.1, 6.25], [5.35, 8], [1.1, 10.6]] :
      [[-0.4, 5.8], [1.45, 8], [-6.4, 12.1], [-5, 8.5], [-4.7, 11.3], [-0.7, 8.5]];
    G.players.forEach((q, i) => { place(q, ...spots[i]); q.hasBall = q === h; });
    Object.assign(G, { time: 10, intro: null, phase: 'live', needClear: false, off: 0 });
    Object.assign(G.ball, { x: h.x, y: h.y, z: 1.1, state: 'held', holder: h.id, dead: false });
    Object.assign(T, { acquired: 8, nextPick: Infinity, defTeam: 0, switchAt: Infinity, marks: new Map([[d, h], [weak, mate], [help, p]]) });
    p.screen3 = true;
    T.pick = { s: p, h, d, phase: 'set', side: 1, at: 9.75, hit: true, release: 10 };
    return { scene, seed, game, G, T3, T, A, h, p, mate, d, weak, help, dt: DT };
  }

  function resetDefense(S) {
    const { game, p, h, mate, d, weak, help, A, seed, scene } = S;
    const n = game.distHoop(p), hx = (A.HOOP.x - p.x) / n, hy = (A.HOOP.y - p.y) / n;
    const lateral = (seed % 7 - 3) * 0.018;
    place(h, -5.4, 6.75); place(mate, -5.85, 11.25);
    place(weak, -6.1, 7.95); place(help, -5.8, 12.65);
    if (scene === 'fake' || scene === 'step' || scene === 'drive') {
      // Arrive on a line that crosses the front shoulder and carries past it if the defender jumps.
      const along = scene === 'drive' ? 2.30 : 2.60, side = 0.92 + lateral;
      const dx = hx * along - hy * side, dy = hy * along + hx * side;
      const vx = -hx * 4.8 - hy * 0.48, vy = -hy * 4.8 + hx * 0.48;
      place(d, p.x + dx, p.y + dy, vx, vy);
      S.chase = [vx, vy];
    } else if (scene === 'covered') {
      place(d, p.x + hx * 1.30, p.y + hy * 1.30);
      place(help, p.x + hx * 2 - hy * 0.95, p.y + hy * 2 + hx * 0.95);
    } else {
      const step = scene === 'mid' ? 3.15 : 2.86;
      place(d, p.x + hx * step - hy * lateral, p.y + hy * step + hx * lateral);
    }
  }

  function feed(S, observe = () => {}) {
    const { game, G, T, T3, A, h, p, help, scene } = S;
    T3.tick(DT, {});
    const pick = T.pick;
    if (pick?.phase !== 'roll') throw Error('scene did not release the screen');
    const initial = pick.spot;
    if (scene === 'recover') place(help, initial.x, initial.y);
    const routeOnly = scene === 'space' || scene === 'recover';
    for (let i = 0; i < 145 && T.pick === pick; i++) {
      T3.tick(DT, {}); observe(S);
      if (!routeOnly && pick.spot && dist(p, pick.spot) < 0.42 && p.speed < 1.45) break;
      if (routeOnly && dist(p, pick.spot) < 0.22 && p.speed < 0.85) break;
    }
    const route = { initial, end: pick.spot, pop: pick.pop, three: game.isThree(pick.spot.x, pick.spot.y), arrived: dist(p, pick.spot) < 0.6 };
    if (routeOnly) return route;
    T3.tick(DT, { [h.id]: { ...A.zeroInp(), pass: true, to: p } });
    for (let i = 0; i < 80 && T3.holder() !== p && T.pass; i++) { T3.tick(DT, {}); observe(S); }
    if (T3.holder() !== p || T.lastPass?.from !== h) throw Error('feed was not caught by ' + p.arch.key);
    S.catchAt = G.time;
    resetDefense(S);
    S.start = { x: p.x, y: p.y }; S.startDistance = game.distHoop(p);
    return { ...route, marked: T.lastPass.pop === true };
  }

  function play(S, observe = () => {}, frames = 90) {
    const { game, G, T, T3, A, p, d, dt } = S;
    let fake = 0, steps = 0, last, shot, release, drive, finish, passed = false, fakePress = false, airborne = false, heldAtShot;
    for (let i = 0; i < frames; i++) {
      const key = A.zeroInp(), chasing = S.chase && i < 29;
      if (chasing) { const n = Math.hypot(...S.chase); key.mx = S.chase[0] / n; key.my = S.chase[1] / n; key.sprint = true; }
      if (!fakePress && p.action?.type === 'fake') { key.a1 = true; fakePress = true; }
      T3.tick(dt, { [d.id]: key });
      const a = p.action, e = G.time - S.catchAt;
      if (a?.type === 'fake' && a !== last) { fake++; shot = null; }
      if (a?.kind === 'uu' && a !== last) steps++;
      if (a?.type === 'shot' && a !== last) {
        shot = { at: e, pts: a.pts, moved: dist(p, S.start), usedDribble: p.gaUsed && !p.gather };
        heldAtShot = !p.catchDribbled && !shot.usedDribble;
      }
      if (a?.type === 'shot' && a.released) release = true;
      if (!drive && e < 0.95 && p.hasBall && !p.gather && S.startDistance - game.distHoop(p) > 0.8) drive = e;
      if (!finish && (a?.type === 'dunk' || a?.type === 'layup')) finish = a.type;
      airborne ||= fakePress && d.z > 0.08;
      passed ||= T.pass?.from === p;
      last = a;
      observe(S, { e, fake, steps, shot, release, drive, finish, passed, heldAtShot, airborne });
    }
    return { fake, steps, shot, release, drive, finish, passed: !!passed, heldAtShot, airborne };
  }

  const api = { stage, feed, play };
  if (typeof module === 'object') module.exports = api;
  else window.PickPopQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs');
  const { stage, feed, play } = module.exports;
  const PH = require('./replay-record.cjs').load();
  const profile = process.argv.find(a => a.endsWith('.json'));
  if (profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile, 'utf8')));
  const report = {};
  for (const name of ['space', 'recover', 'open', 'mid', 'fake', 'step', 'drive', 'covered']) {
    const S = stage(PH, name, name === 'step' ? 4 : 7), route = feed(S);
    const result = name === 'space' || name === 'recover' ? null : play(S);
    report[name] = { route, result };
  }
  const weights = [0, 0], attempts = 64;
  for (let i = 1; i <= attempts; i++) for (const [j, ability] of [[0, 0.45], [1, 0.97]]) {
    const S = stage(PH, 'drive', i * 1117 + 7);
    S.h.tendency.pass = S.h.tendency.vision = ability;
    S.T3.tick(S.dt, {}); weights[j] += Number(S.T.pick.pop);
  }
  console.log(JSON.stringify(report, (key, val) => typeof val === 'number' ? +val.toFixed(3) : val));
  console.log(`Eligible action in the same spacing, ${attempts} matched seeds: ${weights.join(' / ')} pops by low / high passer vision.`);
  if (!process.argv.includes('--report')) {
    const { space, recover, open, mid, fake, step, drive, covered } = report;
    assert(space.route.three && space.route.end.x < 0 && space.route.arrived, 'occupied strong side opens a playable three on the other side');
    assert(recover.route.initial !== recover.route.end && recover.route.arrived, 'the shooter gives up a newly occupied point and reaches a new one');
    assert(open.route.arrived && open.route.marked && open.result.release && open.result.shot.pts === 3 && open.result.shot.at < 0.35 && open.result.heldAtShot, 'a real pop pass produces a shot before dribbling');
    assert(mid.route.pop && !mid.route.three && mid.result.release && mid.result.shot.pts === 2, 'a midrange specialist pops to a real two-point shot');
    assert(fake.result.fake === 1 && fake.result.airborne && fake.result.shot.moved > 0.65 && fake.result.steps === 1 && !fake.result.shot.usedDribble && fake.result.release,
      'after a real bite, the outside shooter steps clear and shoots without an extra dribble');
    assert(step.result.fake === 1 && step.result.airborne && step.result.steps === 1 && step.result.release &&
      step.result.shot.pts === 2 && !step.result.shot.usedDribble, 'an eligible midrange catch can use the native up-and-under step and take a real midrange shot');
    assert.equal(drive.result.fake, 0, 'better driver can use the lane immediately');
    assert(drive.result.drive && drive.result.finish === 'dunk' && !drive.result.shot, 'the lane available behind the closeout becomes a real drive and finish');
    assert(covered.result.passed && (!covered.result.shot || covered.result.shot.at > 0.5), 'stationary front defense and help deny the pop jumper and lead to a pass');
    assert(weights[0] > 0 && weights[1] < attempts && weights[1] > weights[0], 'both routes occur and a good passer spots the available outside window more often');
  }
}
