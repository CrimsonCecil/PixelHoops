// 真人传球：用实际手柄和球队步骤，覆盖按键、镜头坐标、远近消歧与输入缓冲。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dt = 1 / 60;
const cfg = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const scripts = ['tune', 'tape', 'render', 'input', 'roster', 'measurements', 'r2k', 'r5', 'game', 'b5', 'team5', 'team3'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), { filename: name + '.js' }));
const rooms = fs.readFileSync(path.join(__dirname, '../js/rooms.js'), 'utf8');
const cleanSource = rooms.slice(rooms.indexOf('  function cleanInput('), rooms.indexOf('  function syncHostPing(')) + '\ncleanInput;';

function setup(five, mates, { own = [0, 5], view = null, cam = '2k', side = 0, face = Math.PI } = {}) {
  const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
  const ctx = vm.createContext({ navigator: { getGamepads: () => [pad] }, performance: { now: () => 0 }, addEventListener() {}, setTimeout() {} });
  ctx.window = ctx;
  for (const s of scripts) s.runInContext(ctx);
  const { game, input, T3, T5 } = ctx.PH, G = game.G, T = five ? T5.T : T3.T;
  if (cfg) ctx.PH.TUNE.load(cfg);
  const clean = vm.runInContext(cleanSource, ctx);
  game.seed(13);
  if (five) T5.start({ home: 'BOS', away: 'GSW', human: side });
  else T3.start({ slots: ['curry','lebron','klay','joe','kobe','shaq'].map((arch, i) => ({ arch, role: i === side * 3 ? 'human' : 'cpu' })), local: side * 3, replay: false });
  const [p, m, n, ...extras] = G.players.filter(q => q.tm === side);
  if (five) {
    T.cam.preset = cam;
    T5.setCtl(p, 'auto'); T.phase = 'live'; T.off = side;
    if (view) T.view = view;
  }
  Object.assign(G, { phase: 'live', intro: null, off: side, needClear: false, shotClock: 20 });
  for (const q of G.players) Object.assign(q, { hasBall: false, x: q.tm === side ? -3 : -6, y: q.tm === side ? 2 - q.slot : 3 + q.id * 0.65,
    z: 0, vx: 0, vy: 0, vz: 0, action: null, stun: 10, cd: 0 });
  extras.forEach((q, i) => Object.assign(q, { x: own[0], y: Math.max(0.2, own[1] - 4.7 + i * 0.8) }));
  for (const [q, spot] of [[p, own], [m, mates[0]], [n, mates[1]]]) Object.assign(q, { x: spot[0], y: spot[1] });
  Object.assign(p, { hasBall: true, stun: 0, face });
  const secure = () => Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1.2, dead: false, wasShot: false });
  secure();
  const tick = () => {
    if (five) T5.tick(dt);
    else {
      const o = input.read3(p.hasBall, G.off === p.tm);
      if (view && (o.k3.A || o.k3.B || o.k3.Y)) o.passView = view;
      T3.tick(dt, { [p.id]: clean(o) }); input.endTick();
    }
  };
  const point = (x, y) => { pad.axes[0] = x; pad.axes[1] = -y; };
  const fire = (down, id = 0) => { pad.buttons[id].pressed = down; };
  const dest = () => (five ? T.ps : T.pass)?.to;
  const untilPass = (frames = 24) => { for (let i = 0; i < frames && !dest(); i++) tick(); return dest(); };
  return { G, T, m, n, p, point, fire, tick, dest, untilPass, secure, clean, tune: ctx.PH.TUNE };
}

for (const five of [false, true]) {
  const label = five ? '5V5' : '3V3';
  const sides = [[-3,5],[3,5]], stacked = [[0,7.5],[0.12,11]];
  for (const [btn, expected] of [[0,'按下即传'], [1,'击地'], [3,'高吊']]) {
    const f = setup(five, sides, { face: 0 });
    f.point(-0.23,0); f.fire(true,btn); f.tick();
    if (btn === 3) { f.fire(false,btn); f.point(1,0); }
    assert.equal((btn === 3 ? f.untilPass() : f.dest())?.id, f.m.id, label + ' ' + expected + '：轻推左，忽略面朝右；高吊不读之后摇杆改推右的方向');
  }
  {
    const f = setup(five, [[3,6],[4,9]]);
    f.point(-1,0); f.fire(true); f.tick(); f.fire(false);
    assert.equal(f.untilPass()?.id, undefined, label + '：指向没有队友的一侧，不偷偷反向传');
    f.point(0,0); f.fire(true); f.tick();
    assert(f.dest(), label + '：回中仍自动选人');
  }
  {
    const f = setup(five, stacked);
    f.point(0,1); f.fire(true); f.tick();
    assert.equal(f.dest()?.id, undefined, label + '：两人同向才需要识别短长');
    f.tick(); f.point(1,0); f.fire(false); f.tick();
    assert.equal(f.dest()?.id, f.m.id, label + '：短按松开立刻传近人，期间转杆不改目标');
  }
  {
    const f = setup(five, stacked);
    f.point(0,1); f.fire(true); f.tick(); f.point(-1,0);
    const holdTicks = Math.ceil(f.tune.get('passAimHold') / dt - 1e-8);
    for (let i = 0; i < holdTicks - 1; i++) { f.tick(); assert(!f.dest(), label + '：长按还没到门槛'); }
    assert.equal(f.untilPass(2)?.id, f.n.id, label + '：不松手也会传给按下时锁定的远人');
    if (!five) assert.equal(f.T.giveGo, null, '同向长按已用于选远人，不再触发传切');
  }
  {
    const f = setup(five, stacked);
    f.tune.set('passAimHold', 0);
    f.point(0,1); f.fire(true); f.tick();
    assert.equal(f.dest()?.id, f.m.id, label + '：关掉时长识别，同向按下直接传近');
  }
  {
    const f = setup(five, stacked);
    f.point(0,1); f.fire(true); f.tick();
    f.p.hasBall = false; Object.assign(f.G.ball, { state: 'loose', holder: -1, x: 6, y: -2, noPick: 1 });
    f.tick();
    f.p.hasBall = true; f.secure(); f.fire(false);
    assert.equal(f.untilPass()?.id, undefined, label + '：丢球时撤销长短按，不在下一次持球补传');
  }
  {
    const f = setup(five, sides);
    f.p.stun = 0.14;
    f.point(-1,0); f.fire(true); f.tick();
    assert.equal(f.dest()?.id, undefined, label + '：硬直时传不出球');
    f.point(1,0); f.fire(false);
    assert.equal(f.untilPass()?.id, f.m.id, label + '：缓冲在按下时锁人，恢复后不再读方向');
  }
  console.log('PASS: ' + label + ' 轻推、反向空区、短近长远、取消、硬直缓冲、锁定高吊。');
}

{
  const f = setup(false, [[3.4,9],[5.3,9.5]], { own: [3.4,5], view: [0.4, 0.48] });
  f.point(0,1); f.fire(true); f.tick();
  assert.equal(f.dest()?.id, f.n.id, '透视后的正上方与球场绝对 y 不是同一个人；客机发来的镜头轴参与选人');
  assert.deepEqual(Array.from(f.clean({ passView: [0.4, 0.48] }).passView), [0.4, 0.48]);
  for (const passView of [[4.1,1], [0,-1], [NaN,1], [0,1,2], ['0',1]]) assert(!f.clean({ passView }).passView);
}
{
  const f = setup(true, [[0,9],[2.6,9]], { own: [0,5] });
  for (const d of f.G.players.filter(p=>p.tm!==f.p.tm)) Object.assign(d,{x:0.5,y:9});
  f.point(0,1); f.fire(true); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '5V5 刻意指向被贴防的队友时，空位加分不能抢去目标');
}
for (const side of [0,1]) {
  // 转播镜头在上一帧画的是另一攻向。仍按画面所见选人。
  const d = side ? -1 : 1;
  const view = { d:-d, pr:(x,y) => ({ x:-d * y, y:-d * x, d:10 }) };
  const f = setup(true, [[-3 * d,5],[3 * d,5]], { cam:'broadcast', side, view });
  f.point(0,1); f.fire(true); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '机位翻转后一帧，选人和实际显示的球场方向仍一致');
}
console.log('PASS: 客机透视、5V5 方向优先于空位、转播镜头两侧逻辑翻转。');

// 录像「3V3 希罗等 12-07 11:55」最后一传：B 按下时左摇杆尚在从左往上扫。
// 用按键当刻的站位、镜头透视以及前后逻辑帧实际采样的手柄轴复现。
const replayAim = () => setup(false, [[-2.039,8.566],[1.841,9.265]], { own: [0.769,5.763], view: [-0.0303,0.5215] });
const leadIn = f => {
  for (const [x,y] of [[-1,.040],[-1,.337],[-.951,.660],[-.879,.704],[-.849,.727]]) { f.point(x,y); f.tick(); }
};
for (const [btn, name] of [[1,'B 击地'],[0,'A 胸前']]) {
  const f = replayAim();
  leadIn(f);
  f.point(-.763,.794); f.fire(true,btn); f.tick();
  for (const [x,y] of [[-.561,.820],[-.288,1],[.018,1],[.046,1]]) { f.point(x,y); f.tick(); }
  assert.equal(f.dest()?.id, f.n.id, name + '：转杆还在继续时应传给后续明确指向的右侧队友');
  const pass = f.G.tape.passes[0];
  assert.equal(pass.kind, btn === 1 ? 'bounce' : 'chest', '瞄准期间不改变传球类型');
  assert(pass.t - pass.requested <= .034, name + '：选人最多额外等两个逻辑帧');
  const pressed = f.G.tape.inputs[pass.input], aimed = f.G.tape.inputs[pass.aimInput];
  assert.equal(pressed.buttons, btn === 1 ? 'B' : 'A', '录像仍能找到最初按键');
  assert(aimed?.t > pressed.t && aimed.left[0] > pressed.left[0], '录像可单独追溯锁人时继续向右转的摇杆');
}
{
  const f = replayAim();
  f.point(-.763,.794);
  for (let i=0; i<5; i++) f.tick();
  f.fire(true,1); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '方向未在转动时，即使斜推也应立即传给原本指向的左侧队友');
  f.point(1,1); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '稳定方向传出后，改推摇杆不能反悔');
}
{
  const f = replayAim();
  leadIn(f);
  f.point(-.763,.794); f.fire(true,1); f.tick();
  f.point(-.288,1); f.tick(); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '方向在分界附近停住时，按实际角度选人，不沿旧转向猜测');
}
{
  const f = replayAim();
  leadIn(f);
  f.point(-.763,.794); f.fire(true,1); f.tick();
  f.point(0,1); f.fire(false,1); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '极短点按：松开时停止读方向，保留按住期间最后一次明确选择');
}
{
  const f = replayAim();
  leadIn(f);
  f.point(-.763,.794); f.fire(true,1); f.tick();
  f.p.hasBall = false; Object.assign(f.G.ball, { state: 'loose', holder: -1, x: 6, y: -2, noPick: 1 });
  f.tick(); f.p.hasBall = true; f.secure();
  f.point(0,1); f.fire(false,1);
  assert.equal(f.untilPass()?.id, undefined, '瞄准缓冲期间丢球，不到下一次持球补传');
}
{
  const f = replayAim();
  leadIn(f);
  f.T.clock = true; f.G.shotClock = .03;
  f.point(-.763,.794); f.fire(true,1); f.tick();
  assert.equal(f.dest()?.id, f.m.id, '进攻表来不及等待时，立即传给按下时选定的队友');
}
console.log('PASS: 复现录像快扫错传；稳定推杆、短按、丢球和压哨。');

for (const five of [false, true]) {
  const game = () => setup(five, [[3,5],[4,8]], { face: Math.PI/2 });
  const hold = (f,n) => { f.fire(true,2); for(let i=0;i<n;i++) f.tick(); };
  const name = five?'5v5':'3v3';
  for(const key of [0,1,3]) {
    const f = game();
    hold(f, 5);
    f.fire(false,2); f.tick();
    assert.equal(f.p.action?.type,'fake', name);
    f.fire(true,key); f.tick();
    assert.equal(f.p.action?.source,'fake', name+' 假动作中就接传球');
    assert(!f.p.uuFake && f.p.hasBall && !f.dest());
    assert(f.untilPass(),name+' 真正传出');
    assert.equal(f.G.stats[f.p.id].fga,0);
    assert.equal(f.T.cnt.jp || 0,0,'地面假投不算跳传');
    assert.equal((five?f.T.ps:f.T.pass).kind,({0:'chest',1:'bounce',3:'lob'})[key]);
  }
  for(const mode of ['center','turn','expired','keep','released','icon','override','cancel','switch']) {
    const f=game();
    hold(f,15);
    assert.equal(f.p.action?.type,'shot');
    if (mode==='icon') {
      f.fire(true,5); f.tick(); f.tick();
      assert(f.p.hasBall && f.p.action?.type==='shot',name+' 按住投篮开图标不提前出手');
      f.fire(true,1); f.fire(false,2); f.tick();
      assert.equal(f.p.action?.type,'airPass');
      assert(f.untilPass());
      continue;
    }
    f.point(-1,0); f.fire(true); f.tick(); f.fire(false);
    assert.equal(f.p.action?.type,'shot');
    assert(f.p.action.dishAim,name+' 保留尚未瞄准的按键');
    if (mode==='switch') {
      f.point(0,0); f.fire(true,1); f.tick();
      assert(f.untilPass());
      assert.equal((five?f.T.ps:f.T.pass).kind,'bounce',name+' 后按击地覆盖落空平传');
      continue;
    }
    if (mode==='override' || mode==='cancel') {
      f.point(0,0); f.fire(true,5); f.fire(mode==='override',1); f.tick();
      if(mode==='override') assert.equal(f.untilPass()?.id, (five ? f.m : f.n).id, name+' 图标优先于上一帧未选中目标的传球');
      else assert(f.p.action?.type==='shot' && !f.p.action.dishAim,name+' 开图标时取消旧瞄准');
      continue;
    }
    if (mode==='released') { f.fire(false,2); f.tick(); }
    if (mode==='expired') for(let i=0;i<8;i++) f.tick();
    if (mode!=='keep') f.point(mode==='turn'?1:0,0);
    f.tick(); f.fire(false,2); f.tick();
    if (mode==='center' || mode==='turn') {
      assert.equal(f.p.action?.type,'airPass',name+' '+mode);
      const selected=f.p.action.targetId;
      f.point(-1,0); f.fire(true,3);
      assert.equal(f.untilPass()?.id,selected,name+' 锁人后不改目标');
      if(mode==='turn') assert.equal(selected,f.m.id);
      assert.equal(f.G.stats[f.p.id].fga,0);
    } else {
      assert.equal(f.G.stats[f.p.id].fga,1,name+' '+mode);
      assert(!f.dest() && !f.T.qPass && !f.T.passQueue);
    }
  }
  console.log('PASS', name, '假投接平传/击地/高吊、图标、修正方向、回中、超时、保持空指向、出手优先级');
}

for (const again of [false,true]) {
  const f=setup(true,[[3,5],[4,8]],{face:Math.PI/2});
  f.fire(true,2);
  for(let n=0;n<17;n++) f.tick();
  f.point(1,0); f.fire(true); f.tick(); f.fire(false); f.point(0,0);
  const receiver=f.untilPass();
  assert(receiver);
  receiver.stun=0;
  if(again){f.fire(false,2); f.tick(); f.fire(true,2);}
  for(let n=0;n<60 && !receiver.hasBall;n++) f.tick();
  assert(receiver.hasBall);
  for(let n=0;n<4;n++) f.tick();
  assert.equal(receiver.action?.type==='shot',again,'5v5 须重新按投篮，接球人不继承原投手长按');
  assert.equal(f.G.stats[f.p.id].fga,0);
}
console.log('PASS 5v5 改传后的按住、松开和重新按投篮');
