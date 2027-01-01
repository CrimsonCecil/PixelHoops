const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

{
  const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
  const columns = Array.from({ length: 2 }, () => ({ chips: [], appendChild(el) { this.chips.push(el); } }));
  const players = Array.from({ length: 6 }, (_, id) => ({ tm: id < 3 ? 0 : 1, arch: { name: 'Player ' + id } }));
  const G = { mode: 't3', time: 1, players, bpops: [{ pid: 2, key: 'pick', t0: 1 }, { pid: 5, key: 'pick', t0: 1 }] };
  const ctx = vm.createContext({
    G, $: (id) => columns[{ bcol0: 0, bcol1: 1 }[id]],
    document: { createElement: () => ({ style: {}, classList: { toggle() {} }, remove() {} }) },
    bTier: () => ({ t: 1, n: 'Badge' }), bHex: () => ''
  });
  vm.runInContext(main.slice(main.indexOf('  const bEls ='), main.indexOf('  const bEls5 =')) + '\nbpops();', ctx);
  assert.match(columns[0].chips[0].innerHTML, /Player 2/);
  assert.match(columns[1].chips[0].innerHTML, /Player 5/);
  console.log('PASS: 3V3 badge popups for slots 2 and 5 use the home and away HUD columns.');
}

function settleCheck(G, T3, inputs) {
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, inputs);
  assert.equal(G.phase, 'live', 'check ball reaches the offense');
}

function fixture(options = {}) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  const slots = ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: options.human === i ? 'human' : 'cpu' }));
  T3.start({ slots, target: 21, clock: 14, replay: false, ...options });
  if (options.settle !== false) settleCheck(game.G, T3);
  return { ctx, G: game.G, Gm: game, api: game.t5, T3, run: (count, inputs) => { for (let i = 0; i < count; i++) T3.tick(1 / 60, inputs); } };
}

{
  const { ctx, G, T3 } = fixture({ human: 0, local: 0 });
  const nameRows = [], staminaRows = [], strokes = [], pulse = [], teamNames = new Map();
  const rosterNames = G.players.map(p => p.arch.name);
  const canvas = () => {
    const c = new Proxy({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      measureText: () => ({ width: 8 }),
      stroke() { strokes.push(this.strokeStyle); if (this.strokeStyle === '#ff354c' && this.lineWidth === 5.5) pulse.push(this.globalAlpha); },
      fillText(text, x, y) {
        if (text === T3.holder()?.arch.name) nameRows.push(y + 12);
        if (rosterNames.includes(text) && this.fillStyle !== '#15101f') teamNames.set(text, { font: this.font, x, y });
      },
      fillRect(x, y, w, h) { if (w === 32 && h === 4 && this.fillStyle === '#15101f') staminaRows.push(y + h); },
    }, { get: (obj, key) => obj[key] ?? (() => {}) });
    return { getContext: () => c };
  };
  ctx.document = { createElement: canvas };
  const R = ctx.PH.render, p = T3.holder();
  R.init(canvas());
  const initialSoloPitch = R.cam.fz;
  const visible = (q) => q.x > 12 && q.x < R.W - 12 && q.y > 12 && q.y < R.H - 12;
  const rim = () => R.proj(R.HOOP.x, R.HOOP.y, R.HOOP.z);
  const feet = () => R.proj(p.x, p.y, 0);
  const move = (x, y) => {
    Object.assign(p, { x, y, vx: 0, vy: 0 });
    Object.assign(G.ball, { x, y, z: 1.3 });
  };
  move(0, 6);
  R.render(G);
  const defaultPitch = R.cam.fz; // 初始化用的是 1V1，首个比赛帧才是 3V3 的俯角。
  assert.notEqual(defaultPitch, initialSoloPitch);
  const clearFrame = { ...G, phase: 'live', time: 2, needClear: true };
  strokes.length = 0;
  R.render(clearFrame);
  assert(strokes.includes('#ff354c'), 'the local team has a red arc until clearing');
  clearFrame.time += 1 / 3;
  clearFrame.ball = { ...G.ball, state: 'pass', holder: -1 };
  R.render(clearFrame);
  assert(pulse.length === 2 && pulse[0] - pulse[1] > 0.3 && pulse[1] > 0.6, 'red pulses and remains visible during the outlet pass');
  clearFrame.off = 1; strokes.length = 0;
  R.render(clearFrame);
  assert(!strokes.includes('#ff354c'), 'an opponent does not see your clear warning');
  clearFrame.off = 0;
  const spectators = clearFrame.players.map(q => ({...q, ctrl: 'cpu', ring: false}));
  assert.equal(T3.clearCueFor({...clearFrame, players: spectators}), null, 'ordinary CPU spectators do not get manager prompts');
  Object.assign(clearFrame, { needClear: false, clearOk: clearFrame.time });
  strokes.length = 0;
  R.render(clearFrame);
  assert(!strokes.includes('#ff354c') && strokes.includes('#7dff8a'), 'clearing ends red immediately and confirms briefly');
  clearFrame.time += 0.4; strokes.length = 0;
  R.render(clearFrame);
  assert(!strokes.includes('#7dff8a') && !strokes.includes('#ff354c'), 'the normal arc returns once confirmed');
  console.log('PASS: 3V3 pulses the actual court arc during clearance, holds through a pass, and clears the cue upon exit.');
  const T = ctx.PH.TUNE, deg = (d) => d * Math.PI / 180, ARC_TOP = 12.425 - 6.75;
  const pitchOf = () => Math.asin(-R.cam.fz) * 180 / Math.PI;
  assert(visible(feet()) && visible(rim()), '3V3 frames the handler and the rim at the arc');
  assert(Math.abs(pitchOf() - T.get('t3_cvPitch')) < 1e-9, '3V3 pitch is exactly the tuned angle');
  assert.equal(R.proj(0, 2, 0).x, rim().x, 'court centerline points straight to the hoop');
  assert(R.proj(0, 2, 0).y > R.proj(0, 10, 0).y, 'offense attacks up the screen');
  move(3.3, 6.25);
  R.render(G, 3);
  nameRows.length = staminaRows.length = 0;
  teamNames.clear();
  R.render(G, 0);
  assert(nameRows.length && Math.max(...nameRows) < R.H);
  assert(staminaRows.length && Math.max(...staminaRows) < R.H);
  assert.deepEqual([...teamNames.keys()].sort(), [...rosterNames].sort());
  // 像素字只在原生字号清晰（12 / 10 / 8）
  assert([...teamNames.values()].every(({ font, y }) => /^(12|10|8)px /.test(font) && y + 12 < R.H));
  console.log('PASS: 3V3 draws six native-size pixel under-foot names within the canvas.');
  // 镜头参数直接生效：俯视角、高度、焦距改了立刻就是这个值，没有取景修正拉回去
  for (const [k, v] of [['t3_cvPitch', 35], ['t3_cvHeight', 9], ['t3_cvLens', 1.6], ['t3_cvPitch', 12]]) {
    T.set(k, v); R.render(G, 1 / 60);
    assert(Math.abs(pitchOf() - T.get('t3_cvPitch')) < 1e-9 && R.cam.z === T.get('t3_cvHeight') && Math.abs(R.cam.F - 400 * T.get('t3_cvLens')) < 1e-9, k + ' takes effect directly');
  }
  for (const k of ['t3_cvPitch', 't3_cvHeight', 't3_cvLens']) T.reset(k);
  for (let i = 0; i < 5; i++) R.render(G, 3);
  assert(Math.abs(R.cam.x - p.x * T.get('t3_cvSide')) < 1e-6 && Math.abs(R.cam.y - (Math.min(p.y, ARC_TOP) + Math.max(0, p.y - ARC_TOP) * T.get('t3_cvDepth') - T.get('t3_cvDist'))) < 1e-6, 'settled camera sits dist metres behind the depth-followed handler');
  console.log('PASS: 3V3 pitch, height and lens take effect directly.');
  const origin = R.cam.x;
  move(7.4, 1);
  R.render(G, 1 / 60);
  const first = R.cam.x;
  R.render(G, 1);
  assert(origin < first && first < R.cam.x, 'the camera pans rather than jumping to the handler');
  assert(visible(feet()) && visible(rim()), 'keep the rim and sideline handler in frame after the pan');
  // 侧翼出手到打铁落板：镜头跟着飞行的球移动，出手、打铁接到同一个平滑器。
  move(6.5, 5);
  for (let i = 0; i < 5; i++) R.render(G, 3);
  const held = { x: R.cam.x, y: R.cam.y, fz: R.cam.fz, F: R.cam.F };
  G.ball = { ...G.ball, state: 'shot', holder: -1 };
  for (let i = 0; i <= 60; i++) {
    const u = i / 60, prev = { x: R.cam.x, y: R.cam.y };
    Object.assign(G.ball, { x: 6.5 * (1 - u), y: 5 + (R.HOOP.y - 5) * u, z: 2.5 + 2.3 * Math.sin(Math.PI * u) + 0.55 * u });
    R.render(G, 1 / 60);
    assert(Math.hypot(R.cam.x - prev.x, R.cam.y - prev.y) < 0.14, 'shot tracking moves smoothly');
    assert(R.cam.fz === held.fz && R.cam.F === held.F, 'camera does not pitch or zoom with the arc');
    assert(visible(R.proj(G.ball.x, G.ball.y, G.ball.z)) && visible(rim()), 'ball and rim stay visible across the whole flight');
  }
  assert(R.cam.x < held.x - 1.5 && R.cam.y > held.y + 1, 'the camera follows the shot laterally and toward the rim: ' + [R.cam.x - held.x, R.cam.y - held.y]);
  const hit = { x: R.cam.x, y: R.cam.y };
  Object.assign(G.ball, { state: 'loose', wasShot: true, x: 0.12, y: R.HOOP.y - 0.08 });
  R.render(G, 1 / 60);
  assert(Math.hypot(R.cam.x - hit.x, R.cam.y - hit.y) < 0.14, 'a missed shot hands off to rebound tracking without a snap');
  console.log('PASS: 3V3 follows the ball to the rim and into the rebound, with stable pitch and zoom.');
  // 传球：跟随点沿球路连续移动，每帧移动量很小
  G.ball = { ...G.ball, state: 'pass', holder: -1, x: 7.4, y: 1, z: 1.5 };
  let last = R.cam.x, maxStep = 0;
  for (let i = 0; i < 40; i++) {
    G.ball.x = 7.4 - i * 0.37; R.render(G, 1 / 60);
    maxStep = Math.max(maxStep, Math.abs(R.cam.x - last)); last = R.cam.x;
  }
  assert(R.cam.x < 7.4 * T.get('t3_cvSide') && maxStep < 0.25, 'camera follows the pass smoothly');
  // 篮下抢板：镜头前后只跟一点，弧顶外的人还在画面里
  move(0, ARC_TOP);
  G.ball = { ...G.ball, state: 'loose', holder: -1, x: 0.5, y: 11.4, z: 1.5 };
  for (let i = 0; i < 5; i++) R.render(G, 3);
  assert(visible(rim()) && visible(R.proj(0, ARC_TOP, 0)) && visible(R.proj(-6.6, ARC_TOP + 1, 0)), 'a rebound at the rim keeps the arc in frame');
  // 无球时镜头锚在自己和球之间：自己在一侧45度、球在另一侧篮下，自己仍在画面里
  move(-6, 5);
  G.ball = { ...G.ball, state: 'loose', holder: -1, x: 5, y: 10, z: 1 };
  for (let i = 0; i < 5; i++) R.render(G, 3);
  assert(visible(feet()) && visible(R.proj(p.x, p.y, p.h)) && visible(R.proj(5, 10, 0)), 'the local player and the ball both stay in frame off the ball');
  // 自己比球更靠篮下时镜头不往前推：持球人在一侧弧顶外、自己在另一侧底线，持球人仍完整在画面里
  { const h = G.players.find(q => q.id !== p.id && q.tm === p.tm);
    h.x = -6.5; h.y = 3; move(6.5, 12); G.ball = { ...G.ball, state: 'held', holder: h.id };
    for (let i = 0; i < 5; i++) R.render(G, 3);
    assert(visible(R.proj(h.x, h.y, 0)) && visible(R.proj(h.x, h.y, h.h)) && visible(R.proj(h.x, h.y, 1)), 'a ball handler near the camera stays in frame while you are deep');
    G.ball = { ...G.ball, state: 'held', holder: p.id }; }
  // 突破进弧顶：前后跟随的速度连续变慢，不会在弧顶急刹
  G.ball = { ...G.ball, state: 'held', holder: p.id };
  move(0, 2); for (let i = 0; i < 5; i++) R.render(G, 3);
  let prevV = 0, maxJerk = 0, lastY = R.cam.y;
  for (let i = 0; i < 90; i++) {
    move(0, 2 + i * 0.1); R.render(G, 1 / 60);
    const v = R.cam.y - lastY; lastY = R.cam.y;
    if (i) maxJerk = Math.max(maxJerk, Math.abs(v - prevV)); prevV = v;
  }
  assert(maxJerk < 0.01, 'camera eases into the slower follow inside the arc');
  G.ball = { ...G.ball, state: 'held', holder: p.id };
  console.log('PASS: 3V3 camera follows a pass along the ball path without jumps.');
  // 没有高光目标时使用本赛制比赛机位，不读初始化时的 1V1 俯角。
  G.replay = { view: {} };
  R.render(G);
  assert.equal(R.cam.fz, defaultPitch, 'replay restores the existing camera pitch');
  T.set('t3_cvPitch', 31);
  R.render(G);
  const tunedPitch = R.cam.fz;
  assert(Math.abs(pitchOf() - 31) < 1e-9);
  G.replay.view.rc = { pid: p.id };
  R.render(G);
  assert.notEqual(R.cam.fz, tunedPitch, 'a highlight aims at its subject');
  G.replay = null;
  R.render(G);
  assert.equal(R.cam.fz, tunedPitch, 'leaving the highlight restores the exact 3V3 pitch');
  T.reset('t3_cvPitch');

  T3.start({ slots: G.players.map(p => ({ arch: p.arch.key, role: 'cpu' })) });
  const gm = ctx.PH.game;
  gm.introStart();
  const I = G.intro;
  for (const L of I.lines) {
    gm.introPress(); L.done = true; R.render(G, 1 / 60);
    const speaker = G.players[L.id], listener = G.players[L.pair.find(id => id !== L.id)];
    const h = R.proj(speaker.x, speaker.y, speaker.h), other = R.proj(listener.x, listener.y, listener.h);
    assert.ok(visible(h) && h.y < R.H / 2, 'the speaker is in shot above the dialogue box on the cut');
    assert.ok(speaker.tm ? other.x < h.x && h.x > R.W / 2 : other.x > h.x && h.x < R.W / 2, 'reverse shots keep both teams on their screen side');
    assert.ok((R.cam.x - speaker.x) * (listener.x - speaker.x) + (R.cam.y - speaker.y) * (listener.y - speaker.y) > 0, 'the shot sees the speaker from the listener’s shoulder');
  }
  gm.introEnd(); R.render(G);
  assert.equal(R.cam.yaw, 0, 'the first check restores the end-on game camera');
  console.log('PASS: six immediate speaker cuts keep faces visible and screen direction consistent, then restore the live camera.');
}

{
  const { G, Gm, T3, api } = fixture({
    slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, id) => ({
      arch, role: id === 0 ? 'human' : id === 2 ? 'remote' : 'cpu'
    }))
  });
  assert.equal(T3.holder().id, 0);
  assert.equal(G.players[2].hasBall, false);
  const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
  const els = new Map(), noop = () => {};
  const $ = (id) => {
    if (!els.has(id)) els.set(id, { style: { setProperty: noop }, dataset: {}, querySelector: noop, removeAttribute: noop, classList: { toggle: noop, add: noop, contains: () => true } });
    return els.get(id);
  };
  const ctx = vm.createContext({
    G, GM: Gm, PH: { T3 }, CFG: Gm.CFG, portrait: noop, room: { active: true }, document: { querySelectorAll: () => [] }, $, stage: $('stage'), screen: 'play',
    matchConfig: { mode: 't3' }, managerMatch: null, localSlot: 2, opts: { info: 'show' }, TR: {}, hasPad: true, padN: 1, isTouch: true,
    frameN: 9, touchHudKey: '', lastClock: '', lastTB2: '', lastS0: -1, lastS1: -1,
    TT: {}, pcRatings: noop, bList: () => [], fitBadgePops: noop, pcards5: noop, bpops: noop, spops: noop, drawFloats: noop,
    show: noop, shotCard: noop
  });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/icons.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/arcade.js'), 'utf8'), ctx);
  vm.runInContext(main.slice(main.indexOf('  const IC = PH.icons'), main.indexOf('  // V4.5 选人能力卡徽章')) +
    main.slice(main.indexOf('  function positionBadge('), main.indexOf('  function pkCard(')) +
    main.slice(main.indexOf('  function skRow('), main.indexOf('  function fitBadgePops(')) +
    main.slice(main.indexOf('  function pcards()'), main.indexOf('  // V3.9g 5V5 信息卡')) +
    main.slice(main.indexOf('  function hud('), main.indexOf('  // ---------- 结算面板')) + '\nlet overShown = false;', ctx);
  G.banner = null;
  vm.runInContext('hud()', ctx);
  assert.match($('pc0').innerHTML, /<u class="ro">进攻<\/u>/);
  assert.match($('pc1').innerHTML, /<u class="rd">防守<\/u>/);
  assert.match($('pc0').innerHTML, /data-position="内线"/);
  assert.match($('pc1').innerHTML, /字母哥.*data-position="内线"/);
  assert.equal($('tb1').textContent, '篮板');

  T3.holder().hasBall = false;
  api.pickup(G.players[2]);
  vm.runInContext('hud()', ctx);
  assert.equal($('tb1').textContent, '投篮');

  T3.holder().hasBall = false;
  api.pickup(G.players[3]);
  vm.runInContext('frameN = 19; hud()', ctx);
  assert.match($('pc0').innerHTML, /<u class="rd">防守<\/u>/);
  assert.equal($('tb1').textContent, '盖帽');
  assert.match($('pc1').innerHTML, /詹姆斯/, '右卡立即跟到敌方持球人');
  G.players[2].opp = G.players[5]; // 客机从快照收到当前盯防人，可能与球所在的点不同
  for (const state of ['pass', 'shot', 'loose']) {
    G.ball.state = state; vm.runInContext('hud()', ctx);
    assert.match($('pc1').innerHTML, /字母哥/, '球离手以后回到本人的对位，不读遗留的 holder');
  }
  G.players[2].opp = G.players[4]; vm.runInContext('hud()', ctx);
  assert.match($('pc1').innerHTML, /杜兰特/, '无球换防的同一帧更新');
  G.ball.state = 'held'; vm.runInContext('hud()', ctx);
  assert.match($('pc1').innerHTML, /詹姆斯/);
  assert.equal(T3.matchup(G.players[2]), G.players[4], '脚下指向仍跟杜兰特，而不是右卡中的持球人');
  console.log('PASS: an off-ball 3V3 guest gets the offensive card and touch controls until their team loses possession.');
}

function tactics(cpu = []) {
  const f = fixture({ slots: ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map((arch, id) => ({
    arch, role: cpu.includes(id) ? 'cpu' : 'human'
  })) });
  const { G, T3, api } = f;
  G.phase = 'live';
  G.time = 5;
  T3.T.acquired = G.time;
  const put = (id, x, y, vx = 0, vy = 0) => Object.assign(G.players[id], { x, y, vx, vy });
  const run = (count, inputs = {}) => f.run(count, Object.fromEntries(
    Object.entries(inputs).map(([id, input]) => [id, { ...api.zeroInp(), ...input }])
  ));
  return { ...f, put, run };
}

{
  const { G, api, T3, run } = fixture({
    slots: ['curry', 'lebron', 'giannis', 'boozer', 'luka', 'bridges'].map((arch) => ({ arch, role: 'human' }))
  });
  const marks = (team) => Array.from(G.players.filter((p) => p.tm === team), (p) => p.opp.id);
  assert.deepEqual(marks(1), [2, 0, 1], 'positions beat distance and roster order at the check');
  assert(G.players.slice(3).every((p) => Math.abs(p.x - p.opp.x) < 1), 'check-ball defenders start next to their marks');
  run(60);
  T3.holder().hasBall = false;
  for (const p of G.players) { p.x = (p.id % 3 - 1) * 5.5; p.y = 9; }
  api.pickup(G.players[3]);
  assert(G.needClear);
  assert.deepEqual(marks(0), [4, 5, 3], 'positional matchups reset immediately on a live change of possession');

  const tie = ['curry', 'maxey', 'jokic', 'luka', 'kyrie', 'sengun'].map((arch) => ({ arch, role: 'human' }));
  const tied = fixture({ slots: tie });
  tied.run(60);
  tied.T3.holder().hasBall = false;
  [5, -5, 0, -5, 5, 0].forEach((x, id) => Object.assign(tied.G.players[id], { x, y: 8 }));
  tied.api.pickup(tied.G.players[3]);
  assert.deepEqual(Array.from(tied.G.players.slice(0, 3), (p) => p.opp.id), [4, 3, 5], 'distance breaks ties between identical positions');
  console.log('PASS: check-ball and live changes favor positional matchups over proximity; distance breaks position ties.');
}


{
  const contact = (fight, switchCover) => {
    const { G, T3, put, run } = tactics(switchCover ? [4] : []);
    put(0, 0, 5); put(1, 0.79, 7); put(3, 0, 7);
    put(4, switchCover ? 0.9 : 4, switchCover ? 5.5 : 8);
    const d = G.players[3];
    d.r.lat = d.r.def = d.tendency.help = fight;
    run(1, { 0: { screen: true }, 4: { screen: true } });
    assert(!T3.T.pick, 'neither the holder nor a defender can screen');
    run(1, { 1: { screen: true, mx: 1, my: 0 } });
    assert(G.players[1].screen3, 'off-ball player is planted');
    run(8);
    if (switchCover) put(4, 0.9, 5.5);
    put(3, 0.23, 7, 3);
    run(1, { 3: { mx: 1, my: 0, sprint: true } });
    assert(d.screenSlow3 > G.time && d.vx < 3, 'screen contact reduces defender movement');
    assert(Math.hypot(d.x - G.players[1].x, d.y - G.players[1].y) >= 0.77, 'the shared player collision separates screener and defender');
    if (switchCover) {
      assert.equal(G.players[4].opp.id, 0, 'screen defender switches onto the ball');
      assert.equal(d.opp.id, 1, 'original defender takes the screener');
      assert.equal(T3.T.marks.get(d).id, 0, 'screen switches leave the underlying matchup intact');
    }
    return { time: d.screenSlow3 - G.time, speed: d.screenSpeed3 };
  };
  const weak = contact(0.2, true), strong = contact(0.95, false);
  assert(strong.time < weak.time && strong.speed > weak.speed, 'better defenders fight through more quickly');
  console.log('PASS: human screen plants and obstructs the defender, better defenders fight through faster, and a nearby CPU switches.');
}

for (const pop of [false, true]) {
  const { G, T3, put, run } = tactics([1]);
  put(0, 0, 5); put(1, 0.78, 6.2); put(3, 0, 6.2); put(4, 5, 9); put(5, -6, 8);
  const s = G.players[1], h = T3.holder();
  s.r.three = pop ? 0.95 : 0.4;
  s.r.str = s.tendency.move = 0.9;
  T3.T.acquired = G.time - 1;
  run(2);
  assert(T3.T.pick?.s === s && s.screen3, 'CPU uses ratings and spacing to get set');
  run(9);
  put(3, 0.23, 6.2, 3);
  run(18);
  assert.equal(T3.T.pick?.phase, 'roll');
  assert(!s.screen3);
  assert(pop ? s.vx > s.vy : s.vy > s.vx, 'shooter runs toward the arc and finisher runs toward the rim');
  put(1, pop ? 6.65 : 0.95, pop ? 8.8 : 11.3);
  put(3, -2, 7); put(4, -4, 10); put(5, -6, 8);
  h.ctrl = 'cpu';
  T3.T.nextPass = 0;
  run(1);
  assert.equal(T3.T.pass?.to, s, 'CPU handler finds an open screener after the break');
}
console.log('PASS: CPU teammates set screens, roll or pop by tendency, and receive the open pass.');

{
  const { G, T3, put, run } = tactics([3, 4, 5]);
  put(0, 0, 5.9); put(3, 0, 3.4); put(4, 0.95, 6.6);
  run(1);
  assert.equal(G.players[4].opp.id, 0, 'the closer teammate takes over a lost matchup');
  assert.equal(G.players[3].opp.id, 1);
  assert.equal(T3.T.cover, null, 'a perimeter switch is not a paint rotation');
  G.time = T3.T.switchAt;
  put(0, 0, 5); put(3, 0, 7);
  run(1);
  assert.deepEqual(Array.from(G.players.slice(3), (d) => d.opp.id), [0, 1, 2], 'recover positional assignments after a switch');
}

{
  const { G, T3, put, run } = tactics([3, 4]);
  put(0, 0, 5.9); put(3, 0, 3.4); put(4, 0.95, 6.6);
  run(1);
  const marks = () => Array.from(G.players.slice(3), (d) => d.opp.id);
  assert.deepEqual(marks(), [1, 0, 2], 'CPU defenders first switch on the perimeter');

  put(0, 0, 9, 0, 2); put(3, 1.1, 10.8); put(4, 0, 7);
  run(1);
  assert.equal(T3.T.cover?.helper.id, 3, 'the switch partner is the only CPU able to help');
  assert.equal(T3.T.cover.next, undefined, 'the human defender does not participate in the rotation');
  assert.deepEqual(marks(), [0, 1, 2], 'the beaten defender takes the helper’s current mark, keeping each attacker covered');
  console.log('PASS: single-helper paint rotation after a switch preserves one defender per attacker.');
}

{
  const { G, T3, put, run } = tactics([3, 4, 5]);
  put(0, 0, 8, 0, 6); put(3, 1.65, 8.65); put(4, 1.4, 10.8); put(5, -4, 9);
  run(1);
  assert.equal(T3.T.cover?.helper.id, 4, 'a fast human drive through an open lane draws help even with the defender slightly ahead to the side');
  console.log('PASS: 3V3 calls paint help when the human has a clear driving lane next to the on-ball defender.');
}

{
  const { G, T3, Gm, api, put, run } = tactics([1, 2, 3, 4, 5]);
  const P = G.players, b = G.ball, H = api.HOOP;
  put(0, 6.6, 10); put(1, 1.3, 9.5); put(2, -6, 7);
  put(3, 1.05, 10.05); put(4, -5.3, 8); put(5, 0, 11.2);
  P.forEach(p => { p.hasBall = false; });
  T3.T.nextPick = 99;
  Gm.K.rbAi0 = 1;
  const step = api.step;
  let inputs;
  api.step = (o, dt) => { inputs = o; return step(o, dt); };
  Object.assign(b, { state: 'shot', holder: -1, x: 5, y: 10.5, z: 4, vx: -5, vy: 2, vz: 0,
    shot: { t: 0.2, T: 1, d: 7, made: false, pts: 3, shooter: 0, kind: 'shot' } });
  run(1);
  assert.equal(T3.T.board.defend.id, 5, 'inside defender pursues the first rebound');
  assert.equal(T3.T.board.seal?.p.id, 3, 'second defender seals the nearby crash threat');
  assert.equal(T3.T.board.foe?.id, 1, 'seal is based on the nearby opponent');
  assert(inputs[3].a3 && !inputs[5].a3, 'the boxer and chaser do different jobs');
  assert(P[3].opp.id !== 1, 'the defender boxes out a different player than his matchup');
  assert(!inputs[4].sprint && !inputs[2].sprint && inputs[2].mx < 0.5, 'other players do not all sprint toward the rim');
  const before = H.y;
  Object.assign(b, { state: 'loose', shot: null, x: -2, y: 10.8, z: 2.5, vx: -7.5, vy: -1, vz: 0.5, wasShot: true, noPick: 0.15 });
  run(1);
  assert.equal(T3.T.board.defend.id, 4, 'a long rebound is reassigned to the defender nearest the predicted bounce');
  assert(T3.T.board.spot.x < b.x - 1 && T3.T.board.spot.y < before);
  console.log('PASS: defense splits coverage into chase and box-out, then switches chase on a long rebound.');
}

{
  const { G, api, put, run } = tactics();
  const [p, q, , shoot, rival] = G.players, b = G.ball, H = api.HOOP;
  put(p.id, 2, 10.4); put(q.id, -6, 8); put(shoot.id, 6.6, 11); put(rival.id, 2.55, 9.65);
  G.off = 1;
  G.players.forEach(o => { o.hasBall = false; });
  p.face = 0;
  Object.assign(b, { state: 'shot', holder: -1, x: 6, y: 11.2, z: 3.5, vx: -5, vy: 1, vz: 1,
    shot: { t: 0, T: 1, d: 7, made: false, pts: 3, shooter: shoot.id, kind: 'shot' } });
  const offRim = (p, T) => Math.abs(Math.atan2(Math.sin(p.face - Math.atan2(T.y - p.y, T.x - p.x)), Math.cos(p.face - Math.atan2(T.y - p.y, T.x - p.x))));
  const early = Math.hypot(rival.x - H.x, rival.y - H.y);
  run(10, { 0: { a3: true, mx: 0.35 } });
  assert(p.box && offRim(p, H) < 0.4, 'box-out faces the rim even with sideways input');
  assert(Math.hypot(rival.x - H.x, rival.y - H.y) > early + 0.14, 'contact pushes the opponent behind away from the rim');
  Object.assign(b, { state: 'loose', x: 4.5, y: 9.6, z: 2.4, vx: 0, vy: 0, vz: 0.5, wasShot: true, noPick: 0.3 });
  run(10, { 0: { a3: true, my: 0.3 } });
  assert(p.box && offRim(p, b) < 0.4, 'as the ball comes off the rim, box-out turns to the live ball');
  console.log('PASS: a manual 3V3 box-out faces the rim, seals the opponent behind, and turns to the loose ball.');
}

function driveCoverage(helpIQ) {
  const { G, T3, api, put, run } = tactics([3, 4, 5]);
  put(0, 0, 9, 0, 2); put(3, 0, 7); put(4, 1.7, 10.8); put(5, -3, 8);
  put(1, 7, 12); put(2, -6, 5);
  G.players[1].r.three = 0.99; G.players[2].r.three = 0.55;
  G.players[4].tendency.help = helpIQ;
  const step = api.step;
  let effort;
  api.step = (inputs, dt) => {
    const { mx, my } = inputs[4];
    effort = Math.hypot(mx, my);
    return step(inputs, dt);
  };
  run(1);
  assert.equal(T3.T.cover?.helper.id, 4, 'nearest helper leaves the strong shooter to defend the paint');
  assert(T3.T.cover.spot.y > G.players[0].y);
  assert.equal(G.players[4].opp.id, 0);
  assert.equal(G.players[5].opp.id, 1, 'second helper covers the most dangerous open player');
  assert.equal(G.players[3].opp.id, 2);
  api.step = step;
  put(0, 0, 5); put(3, 0, 7);
  run(1);
  assert.equal(T3.T.cover, null);
  assert.deepEqual(Array.from(G.players.slice(3), (d) => d.opp.id), [0, 1, 2], 'recover the man assignments after the drive ends');
  return effort;
}
{
  assert(driveCoverage(0.95) > driveCoverage(0.25), 'help IQ scales the movement input sent to the shared engine');
  console.log('PASS: beaten defenders switch on the perimeter; drives trigger paint-first help, a second rotation, and recovery.');
}

{
  // 真实突破：侧翼约 7 米已经甩开防守人起速冲框，补防要在收球起步前到筐前并贴上持球人
  const { G, T3, put, run } = tactics([3, 4, 5]);
  put(0, 4.2, 6.6); put(3, 4.4, 7.3); put(4, 1.5, 10.5); put(5, -3, 9);
  put(1, -6.5, 11); put(2, 6.8, 12);
  G.players[3].stun = 0.5; G.players[3].stunK = 'daze';
  const h = G.players[0], rim = { x: 0, y: 12.425 };
  const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  Object.assign(G.ball, { x: h.x, y: h.y });
  let helped = null, takeoff = null, pressed = false, minRim = Infinity, minBall = Infinity;
  for (let i = 0; i < 300 && G.phase === 'live' && G.ball.state !== 'shot'; i++) {
    const dx = rim.x - h.x, dy = rim.y - h.y, L = Math.hypot(dx, dy) || 1;
    const inp = { mx: dx / L, my: dy / L, sprint: true };
    if (!pressed && L < 6.5) { inp.a2 = true; pressed = true; }
    run(1, { 0: inp });
    const C = T3.T.cover;
    if (C && !helped) helped = { helper: C.helper, lane: L };
    if (!takeoff && h.action && ['dunk', 'layup'].includes(h.action.type) && h.z > 0.05) takeoff = h.action.type;
    if (helped) {
      const dR = len(helped.helper, rim);
      if (!takeoff) minRim = Math.min(minRim, dR);
      else minBall = Math.min(minBall, len(helped.helper, h));
    }
  }
  assert(helped, 'help triggers on a beaten drive');
  assert(helped.lane > 5, 'help reacts while the finisher is still far out, not at the rim');
  assert(takeoff, 'the drive ends in a finish');
  assert(minRim < 3, 'helper reaches the rim area before the takeoff');
  assert(minBall < 2.5, 'helper closes on the ball handler during the finish');
  console.log('PASS: a real wing drive draws help that reaches the rim area before the finish.');
}

{
  const { G, T3, put, run } = tactics([1, 2]);
  put(0, 0, 5); put(1, -6.5, 10); put(2, 4, 6);
  put(3, 0, 6.3); put(4, -3, 7); put(5, 5.5, 10);
  const [h, shooter, slasher] = G.players;
  shooter.r.three = 0.97; shooter.r.lay = 0.6;
  slasher.r.three = 0.45; slasher.r.dunk = 0.9;
  shooter.m3 = { m: 'spot', on: false, P: {}, at: G.time, corner: true };   // 本回合抽到的无球模式
  slasher.m3 = { m: 'cut', on: false, P: {}, at: G.time - 1 };
  T3.T.nextPick = 99;
  run(1);
  assert(shooter.vx < 0 && shooter.vy > 0, 'shooter spots up in the corner');
  assert(slasher.cutUntil > G.time && slasher.vx < 0 && slasher.vy > 0, 'slasher still cuts to the rim');
  h.post = true;
  put(0, 3, 6); put(1, -6.5, 10); put(2, 0, 8);
  run(1, { 0: { post: true, mx: 0, my: 0 } });
  assert(slasher.cutUntil === 0 && slasher.vx < 0 && slasher.vy < 0, 'on isolation both mates clear to the weak side at separate depths');
  console.log('PASS: 3V3 shooters spot up in the corner, slashers cut, and both clear the lane for isolation.');
}

for (const [passIQ, separation, blockedLane, expectPass] of [[0.9, 1.6, false, true], [0.2, 1.6, false, false], [0.9, 1.6, true, false], [0.9, 0.85, false, false]]) {
  const { G, T3, put, run } = tactics();
  const h = T3.holder();
  h.ctrl = 'cpu'; h.tendency.pass = passIQ;
  T3.T.acquired = G.time - 1;
  put(0, 0, 5); put(1, 4, 5); put(2, -6, 10);
  put(3, 0, 8); put(4, 4, 5 + separation); put(5, blockedLane ? 2 : -5, 5);
  run(1, { 1: { pass: true } });
  assert(G.players.find((q) => q.id === 1).callT >= 0, 'an off-ball A tap raises a hand to call for the ball');
  assert.equal(T3.T.pass?.to.id === 1, expectPass);
  if (expectPass) assert(G.floats.some((f) => f.pid === 1 && f.text === '要球'));
  else {
    assert.equal(T3.T.request?.p.id, 1, 'a denied first look leaves time for a passing window to open');
    G.time = T3.T.request.until + 1 / 60;
    run(1);
    assert(!T3.T.request && G.floats.some(f => f.pid === 1 && f.text === '暂不传球'), 'declines the call when no window opens');
  }
}
console.log('PASS: a CPU honors an open call according to pass IQ, vetoes a blocked lane, and signals a declined call.');

{
  const { G, T3, put, run } = tactics();
  put(0, 0, 5); put(1, 3, 6); put(2, -5, 6);
  put(3, 0, 10); put(4, 4, 10); put(5, -4, 10);
  T3.holder().stun = 0.12;
  run(1, { 0: { pass: true, passKind: 'bounce', mx: 1 } });
  assert.equal(G.ball.state, 'held');
  run(9);
  assert.equal(T3.T.pass?.kind, 'bounce', 'one tap is buffered through contact with its direction and type');
  assert.equal(T3.T.pass?.to.id, 1);
  run(30);
  assert.equal(T3.holder().id, 1);
  console.log('PASS: a 3V3 pass tap buffers through contact without a second press.');
}

{
  function delivery(kind, accuracy) {
    const { G, Gm, T3, api, put, run } = tactics();
    put(0, -1, 5); put(1, kind === 'alley' ? 2.25 : 5, kind === 'alley' ? 10.85 : 7); put(2, -5, 7);
    put(3, 0, 11); put(4, 5, 11); put(5, -4, 11);
    Object.assign(G.ball, { x: -1, y: 5, z: 1.25 });
    T3.holder().tendency.accuracy = accuracy;
    run(1, { 0: { pass: true, passKind: kind, mx: kind === 'alley' ? 0.55 : 1, my: kind === 'alley' ? 0.84 : 0 } });
    const P = T3.T.pass;
    assert.equal(P?.kind, kind);
    let low = Infinity, high = 0;
    while (T3.T.pass) {
      run(1);
      low = Math.min(low, G.ball.z); high = Math.max(high, G.ball.z);
    }
    assert.equal(T3.holder()?.id, 1);
    const r = T3.holder(), quality = r.passQuality;
    Gm._dbg.startShot(r, api.zeroInp(), 'a1');
    assert(r.action.catchShot, 'clean catch opens the catch-and-shoot window');
    const shot = { power: r.action.V.p, green: r.action.V.g, t: r.action.t };
    api.scoreBy(1, 2, 'shot');
    assert.equal(G.stats[0].ast, 1, 'the passer earns an assist on a prompt score');
    return { duration: P.duration, error: P.error, quality, low, high, shot };
  }
  const chest = delivery('chest', 0.95), poor = delivery('chest', 0.3);
  assert(chest.duration < poor.duration && chest.error < poor.error && chest.quality > poor.quality);
  assert(chest.shot.power > poor.shot.power && chest.shot.green > poor.shot.green && chest.shot.t > poor.shot.t);
  const bounce = delivery('bounce', 0.95), skip = delivery('skip', 0.95), lob = delivery('lob', 0.95), alley = delivery('alley', 0.95);
  assert(bounce.low < 0.25 && skip.duration < chest.duration && lob.high > chest.high + 1 && alley.high > chest.high + 1);
  console.log('PASS: five pass types have distinct trajectories; accuracy improves speed, catch-and-shoot and assist opportunities.');
}

function waitAlley(T3, run, id, takeoff = true) {
  let pressed = false;
  for (let n = 0; n < 180 && T3.T.pass; n++) {
    const P = T3.T.pass;
    const tap = takeoff && !pressed && P.t >= 0 && P.duration - P.t <= P.oop.lead;
    if (tap) pressed = true;
    run(1, tap ? { [id]: { k3: { X: true } } } : {});
  }
  assert(!T3.T.pass, 'a 3V3 lob resolves without waiting indefinitely');
}

{
  const { T3, put, run } = tactics();
  put(0, -2, 6); put(1, 1, 11); put(2, -6, 5);
  put(3, -5, 8); put(4, 5, 8); put(5, -5, 12);
  run(1, { 0: { pass: true, passKind: 'alley', mx: 0.5, my: 0.87 } });
  waitAlley(T3, run, 1);
  assert(['layup', 'dunk'].includes(T3.holder()?.action?.type), 'an accurate lob at the rim starts a shared finish');
  console.log('PASS: a clean alley-oop catch at the rim starts a shared finish.');
}

{
  const { api, T3, put, run } = tactics();
  put(0, -5, 6); put(1, 5, 4); put(2, -1, api.HOOP.y - 3.65);
  put(3, 0, 7); put(4, 5, 10); put(5, 4, 12);
  run(1, { 0: { pass: true, passKind: 'alley', mx: 1, my: 0.7 } });
  assert(!T3.T.pass, 'no lob to a stationary receiver outside the finish lane');
  run(1);
  put(2, -0.7, api.HOOP.y - 1.75);
  run(1, { 0: { pass: true, passKind: 'alley', mx: 0.63, my: 0.78 } });
  assert.equal(T3.T.pass?.to.id, 2, 'aim the alley at Jokic');
  waitAlley(T3, run, 2);
  assert.equal(T3.holder()?.id, 2);
  assert(['layup', 'dunk'].includes(T3.holder()?.action?.type), 'a clean Jokic catch inside the lane starts an airborne finish');
  console.log('PASS: stationary Jokic outside the lane is rejected; nearer the rim, his timed catch finishes.');
}

{
  const { G, T3, put, run } = tactics();
  put(0, -5, 6); put(1, -6, 4); put(2, -1, 9.95);
  put(3, -2.55, 8.38); put(4, 5, 10); put(5, 4, 12);
  Object.assign(G.ball, { x: -5, y: 6, z: 1.25 });
  run(1, { 0: { pass: true, passKind: 'alley', mx: 0.71, my: 0.71 } });
  assert.equal(T3.T.pass?.to.id, 2);
  let passedOver = false;
  while (T3.T.pass) {
    run(1);
    const d = G.players[3], b = G.ball;
    if (Math.hypot(d.x - b.x, d.y - b.y) < 0.25 && b.z > d.z + d.h + 0.35) passedOver = true;
  }
  assert(passedOver && T3.holder()?.id === 2, 'a standing defender cannot intercept a high alley directly overhead');
  console.log('PASS: an alley-oop clears a standing defender when it passes above his reach.');
}

{
  const { G, T3, put, run } = tactics();
  put(0, -2, 6); put(1, 1, 11); put(2, -6, 5);
  put(3, -5, 8); put(4, 5, 8); put(5, -5, 12);
  const receiver = G.players[1];
  receiver.r.dunk = receiver.r.sdunk = 0.25;
  run(1, { 0: { pass: true, passKind: 'alley', mx: 0.5, my: 0.87 } });
  waitAlley(T3, run, 1);
  const a = receiver.action;
  assert.equal(a?.type, 'layup');
  for (let i = 0; i < 240 && !a.released; i++) run(1);
  assert(a.released, 'the timed catch releases its layup without a second timing press');
  assert(a.alley && !Number.isFinite(a.tapAt));
  console.log('PASS: a player without dunk ability uses an airborne alley layup, with no second timing press.');
}

{
  for (const recovery of [2, 4, 'out']) {
    const { G, T3, put, run } = tactics();
    put(0, -1, 5); put(1, 5, 7); put(2, -5, 7);
    put(3, 0, 11); put(4, 5, 11); put(5, -4, 11);
    G.players[1].stun = 2;
    run(1, { 0: { pass: true, mx: 1 } });
    assert.equal(T3.T.pass?.to.id, 1);
    while (T3.T.pass) run(1);
    assert.equal(G.ball.state, 'loose');
    assert.equal(G.stats[0].tov, 0, 'a missed catch has not yet changed possession');
    if (recovery === 'out') {
      Object.assign(G.ball, { x: 7.8, z: 0.2 });
      run(1);
      assert.equal(G.phase, 'check');
    } else {
      put(recovery, G.ball.x, G.ball.y);
      for (let i = 0; i < 40 && !T3.holder(); i++) run(1);
      assert.equal(T3.holder()?.id, recovery);
    }
    assert.equal(G.stats[0].tov, recovery === 2 ? 0 : 1, 'only an actual loss counts, at most once');
  }
  console.log('PASS: a missed catch counts as a turnover only after an opposing recovery or out-of-bounds.');
}

{
  const { G, Gm, T3, api, run } = fixture({ human: 1, target: 5, settle: false });
  // 这里测规则和计分，其他球员站定，避免一次意外抢断打乱预置球权。
  G.players.forEach(p => { p.ctrl = 'p1'; });
  assert.equal(G.players.length, 6);
  assert.equal(G.phase, 'check');
  assert.equal(T3.holder(), null, 'the defender holds the check ball');
  assert.equal(G.ball.state, 'pass');
  assert.equal(G.players[G.ball.lastTouch].tm, 1, 'a defender checks the ball');
  assert.equal(G.shotClock, 14);
  settleCheck(G, T3);
  assert.equal(T3.holder().id, 1);
  assert(Gm.isThree(T3.holder().x, T3.holder().y));
  run(60);
  api.scoreBy(1, 2, 'lay');
  assert.deepEqual([...G.score], [2, 0]);
  run(62);
  assert.equal(G.phase, 'check');
  assert.equal(G.off, 1);
  settleCheck(G, T3);
  assert(!G.needClear && Gm.isThree(T3.holder().x, T3.holder().y));
  assert.equal(G.shotClock, 14);
  run(60);
  T3.holder().hasBall = false;
  const rebounder = G.players[1];
  Object.assign(rebounder, { x: 0, y: 11 });
  G.ball.wasShot = true;
  api.pickup(rebounder);
  assert.equal(G.stats[1].dreb, 1);
  assert.equal(G.off, 0);
  assert(G.needClear);
  run(1, { 1: api.zeroInp() }); // Release the rebound input before pressing shoot.
  run(1, { 1: { ...api.zeroInp(), a1: true } });
  assert.equal(G.illId, 1, 'Starting a shot inside the arc marks it illegal');
  api.scoreBy(1, 2, 'lay');
  assert.deepEqual([...G.score], [2, 0], 'Uncleared make does not score');
  assert.equal(G.off, 1);
  run(60);
  T3.holder().hasBall = false;
  Object.assign(rebounder, { x: 0, y: 8 });
  api.pickup(rebounder);
  assert(G.needClear, 'A live-ball turnover inside the arc also needs clearance');
  api.scoreBy(1, 2, 'dunk');
  assert.deepEqual([...G.score], [2, 0], 'Finishes without a shot-start marker must clear too');
  run(60);
  T3.holder().hasBall = false;
  Object.assign(rebounder, { x: 0, y: 8 });
  api.pickup(rebounder);
  assert(G.needClear);
  Object.assign(rebounder, { x: 0, y: 4.5 });
  run(1);
  assert(!G.needClear);
  api.scoreBy(1, 3, 'shot');
  const scored = G.time, pop = G.spops.at(-1);
  assert.deepEqual([pop.pid, pop.k, pop.n, pop.tot], [1, 'pts', 3, 5], '普通 3V3 仍记录三分弹标');
  // 制胜球字样出现时会慢放。按比赛时间核对终场等待，另以 3 秒实时时间限制卡死。
  for (let i = 0; i < 180 && G.phase === 'dead'; i++) run(1);
  assert(Math.abs(G.time - scored - 1) < 2 / 60, '终场死球应保留一秒比赛时间');
  assert.deepEqual([...G.score], [5, 0]);
  assert.equal(G.phase, 'over');
  assert.equal(G.winner, 0);
  T3.stop();
  console.log('PASS: six slots, checks, change of possession, illegal makes, clear arc and 2/3 point scoring.');
}

{
  const { G, T3, run } = fixture({ human: 0, clock: 3 });
  run(60);
  const before = G.shotClock;
  T3.holder().stun = 0.12;
  run(1, { 0: { pass: true, mx: -1, my: 0 } });
  assert.equal(G.ball.state, 'held', 'brief contact delays but does not swallow a pass');
  run(9);
  assert.equal(G.ball.state, 'pass');
  for (let i = 0; i < 60 && T3.T.pass; i++) run(1);
  assert.equal(T3.holder().id, 1);
  assert(G.shotClock < before, 'An offensive pass does not reset the shot clock');
  G.shotClock = 0.001; run(1);
  assert.equal(G.phase, 'check');
  assert.equal(G.off, 1);
  assert.equal(G.shotClock, 3);
  console.log('PASS: directional passing and shot-clock turnover.');
}

{
  const { G, api, T3, run } = fixture({ human: 0, clock: 24 });
  run(60);
  T3.holder().hasBall = false;
  G.shotClock = 0.005;
  Object.assign(G.ball, { state: 'shot', holder: -1, x: api.HOOP.x, y: api.HOOP.y, z: api.HOOP.z,
    vx: 0, vy: 0, vz: 0, shot: { t: 0, T: 0.025, made: false, shooter: 0, kind: 'shot' } });
  run(1);
  assert.equal(G.shotClock, 0);
  assert.equal(G.ball.state, 'shot');
  run(1);
  assert.equal(G.phase, 'live', 'An in-time shot that misses must remain live for a rebound');
  assert.equal(G.ball.state, 'loose');
  assert.equal(G.stats[0].tov, 0);
  run(20);
  assert.equal(G.phase, 'live');
  const rebounder = G.players[3];
  if (!T3.holder()) api.pickup(rebounder);
  assert.equal(G.off, T3.holder().tm);
  assert(G.stats[T3.holder().id].reb > 0);
  assert(G.shotClock >= 14);
  console.log('PASS: a shot released before expiration stays live through a miss and rebound.');
}

{
  const { G, Gm, T3, api, run } = fixture({ human: 2, replay: true });
  run(155);
  api.scoreBy(T3.holder().id, 3, 'shot');
  for (let i = 0; i < 150 && !G.replay; i++) run(1);
  assert.equal(G.replay.q.pid, 2);
  assert(G.time - G.lastMakeAt >= Gm.replayFlow.makeBeat);
  assert.equal(G.phase, 'dead', 'do not show the next check ball before the replay');
  const replay = G.replay;
  assert.equal(replay.view, null, 'show the live court until the wipe covers it');
  for (let i = 0; i < 30 && !replay.view; i++) run(1);
  assert.equal(Gm.replayFlow.cover(replay), 1, 'cut to replay behind the closed wipe');
  assert.equal(replay.view.players.length, 6);
  const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
  const skip = main.match(/^  const REPLAY_MIN = .*;$|^  function skipReplay\(\).*/gm).join('\n');
  const ctx = vm.createContext({ G, screen: 'play', paused: false });
  vm.runInContext(skip + '\nskipReplay();', ctx);
  assert.equal(G.replay.skip, false);
  run(60);
  vm.runInContext('skipReplay()', ctx);
  assert.equal(G.replay.skip, true);
  run(1);
  assert.equal(G.replay, replay, 'skip starts the camera return rather than ending immediately');
  assert.equal(replay.returnT, 0);
  assert.equal(replay.view, null);
  run(18);
  assert(replay.returnT > 0 && replay.returnT < 1);
  assert.equal(Gm.replayFlow.cover(replay), 0, 'no wipe or logo on the way out');
  run(24);
  assert.equal(G.replay, null);
  run(75);
  assert.equal(G.off, 1);
  assert.equal(G.score[0], 3);
  console.log('PASS: a 3V3 three-pointer waits, wipes in, and returns to the live camera when skipped.');
}

for (const [human, block] of [[0, false], [-1, false], [-1, true]]) {
  const slots = ['kyrie', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, id) => ({
    arch, role: id < 3 && human < 0 ? 'cpu' : 'human'
  }));
  const { G, Gm, T3, api, run } = fixture({ slots, replay: false });
  const p = G.players[0], d = G.players[3];
  G.phase = 'live';
  for (const q of G.players) Object.assign(q, { x: q.id % 2 ? -6 : 6, y: 2 + q.id });
  Object.assign(p, { x: 0.5, y: api.HOOP.y - 2.5, face: Math.PI / 2, vx: 0, vy: 4, speed: 4 });
  if (human < 0) {
    // 电脑要读到真实起跳并留有前冲路线。只改变防守人是否起跳，保留站防对照。
    Object.assign(d, { x: p.x + 0.9, y: p.y + 1.4, face: -Math.PI / 2 });
    Gm.K.t3JpP1 = 0;   // 这里只测拉杆出手，不让电脑空中分球
  }
  assert.equal(T3.holder(), p);
  assert(Gm._dbg.startFinish(p, api.zeroInp(), 'lay', 'a1'));
  const a = p.action;
  for (let i = 0; i < 70 && a.inSteps; i++) run(1);
  if (block) Gm._dbg.startBlock(d, api.zeroInp());
  for (let i = 0; i < 30 && a.t < 0.1; i++) run(1);
  if (human >= 0) run(1, { 0: { ...api.zeroInp(), a1: true } });
  for (let i = 0; i < 60 && !a.released; i++) {
    const hold = human >= 0 && a.t + 1 / 60 < a.ideal;
    run(1, { 0: { ...api.zeroInp(), a1: hold } });
  }
  if (human < 0 && !block) {
    assert(a.clutchT == null && a.released);
    assert.notEqual(G.lastShot.name, '拉杆上篮');
    continue;
  }
  assert(a.clutchT != null && a.released, 'Timed double clutch should release for ' + (human < 0 ? 'CPU' : 'human'));
  assert.equal(G.lastShot.name, '拉杆上篮');
}
console.log('PASS: human and CPU 3V3 players use the shared timed double-clutch layup.');

{
  const { G, run } = fixture();
  let stepped = 0;
  for (let i = 0; i < 60 * 360 && G.phase !== 'over'; i++) {
    const live = G.phase === 'live';
    run(1);
    if (live && G.phase === 'check' && G.banner && G.banner.text === '踩线出界') stepped++;
  }
  assert.equal(stepped, 0, 'CPU ball handlers should not carry the ball out of bounds');
  assert.equal(G.phase, 'over', 'A full CPU-only game should finish from live gameplay');
  assert(G.score[G.winner] >= 21);
  assert(G.stats.some((s) => s.fga > 0));
  console.log('PASS: CPU-only game finished ' + G.score.join('–') + ' in ' + G.time.toFixed(1) + 's of simulation.');
}

{
  const { G, T3, run } = fixture();
  const h = T3.holder();
  h.x = 7.8; h.vx = 3; run(1);
  assert.equal(G.phase, 'live', 'A CPU ball handler pushed past the sideline stays in play');
  assert(Math.abs(T3.holder().x) <= 7.5);
  const p = T3.holder();
  p.ctrl = 'p1'; p.stun = 0; p.action = null; p.x = 7.8; run(1);
  assert.equal(G.phase, 'check');
  assert.equal(G.banner.text, '踩线出界');
  console.log('PASS: CPU ball handlers stay inside the lines; a human who walks out is still called.');
}
