// 经理人三对三。用收球前一帧的站位重进结算，再跑主循环。录像本身不存声音和现实时间。
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const read = name => fs.readFileSync(__dirname + '/../js/' + name + '.js', 'utf8');
const main = read('main');
const loop = main.slice(main.indexOf('  function advanceMatch('), main.indexOf('  function frame(ts)'));
const DT = 1 / 60, sounds = [];
const speeds = [0.25,0.5,1,2,4];
// 普通比赛每个物理步仍是 1/60 秒，画面刷新率不应改变比赛速度。
for (const speed of speeds) for (const fps of [24,30,60,90,120,144]) {
  let ticks = 0;
  const managerMatch = { speed }, G = { winner:-1 };
  const frame = vm.runInNewContext(loop + '\nadvanceMatch', {
    DT, G, GM:{rimSlowActive:()=>false}, managerMatch, acc:0,
    localAlleyPace:()=>false, tickMatch(){ ticks++; }
  });
  for (let i=0; i<fps*4; i++) frame(1/fps);
  assert(Math.abs(ticks-240*speed)<=1, speed+'× '+fps+'fps 实际步数 '+ticks);
  if (speed<1) {
    for (const extra of [{intro:{}},{replay:{}},{winner:0}]) {
      const before=ticks;
      Object.assign(G,extra);
      for(let i=0;i<60;i++)frame(DT);
      assert.equal(ticks-before,60,'入场、精彩回放和结算不叠加手动慢放');
      Object.assign(G,{intro:null,replay:null,winner:-1});
    }
    const before=ticks;
    managerMatch.speed=1;
    frame(DT);
    assert.equal(ticks-before,1,'退出慢放不补跑');
  }
}
function framesToStep(frame, speed) {
  for(let i=0;i<Math.max(1,1/speed);i++)frame(DT);
}
let saved, seed = 83;
const c = vm.createContext({ setTimeout() {}, clearTimeout() {}, Math:Object.create(Math),
  localStorage: { getItem: () => saved ?? null, setItem: (k, v) => { saved = v; } } });
c.window = c;
c.Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32;
for (const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) {
  let code = read(name);
  if (name === 'team3') code = code.replace('PH.T3 = {', 'PH.T3 = { claimPass,');
  if (name === 'render') code = code.replace('PH.render = {', 'PH.render = { camera3, drawPossessionTouch, useCanvas(c) { ctx = c; },');
  if (name === 'game') code = code.replace('_qa: {', '_qa: { blockFx, scoreT5, blockPresentation, bigPlay, managerTouch, reboundTipCue,');
  vm.runInContext(code, c, { filename: name + '.js' });
}
const { PH } = c, { game, T3, manager: m } = PH, { G, K, t5: A } = game;
for (let i = 0; i < 3; i++) m.choose(m.get().pack[0]);
const { config, bench } = m.begin();
const slots = ['flagg','jbrown','duren','trae','zion','bwallace'].map(arch => ({arch, role:'cpu'}));
PH.audio = { play: (name, level) => sounds.push([name,level]), vo() {} };
// 12-26 17:03，2 比 4。比赛时间、动作、收球位、出球位、球 xyz 和水平速度、六人 xyz 和朝向。
const plays = [
  [24.417,"pass",4,0,[-0.077,6.076,1.784,2.538,10.72],[[0.052,5.224,0,1.086],[-5.26,7.694,0,-2.864],[2.658,10.965,0,2.601],[-3.779,8.173,0,-0.824],[0.492,6.425,0,-3.181],[3.853,10.495,0,-3.058]]],
  [30.367,"dreb",2,5,[0.273,12.025,3.196,0.012,-1.712],[[0.607,10.663,0,1.804],[-4.628,8.096,0,1.438],[0.111,11.302,0.318,1.027],[-6.077,8.241,0,3.283],[-0.079,10.252,0,2.062],[-0.713,7.883,0,3.505]]],
  [41.5,"pass",1,5,[-1.531,7.463,1.451,-10.652,-6.595],[[1.634,10.165,0,-0.645],[-2.378,7.482,0,3.895],[1.131,10.922,0,4.908],[-3.19,6.046,0,3.054],[5.643,7.361,0,-0.559],[2.832,8.706,0,-1.68]]],
  [42.367,"pass",3,1,[-0.569,6.065,1.118,9.52,16.902],[[3.572,10.039,0,1.548],[-0.761,5.577,0,1.348],[-0.547,9.153,0,5.663],[-0.137,6.274,0,-0.433],[4.12,9.237,0,1.851],[-0.184,10.033,0,-3.359]]],
  [50.4,"oreb",0,0,[0.276,12.236,3.189,0.576,-0.341],[[0.234,12.065,0.319,1.455],[-4.111,8.658,0,1.377],[4.589,6.292,0,3.811],[-3.205,9.282,0,0.88],[0.867,10.109,0,2.487],[1.384,10.72,0.02,-4.065]]],
  [52.233,"strip",4,0,[2.585,12.76,0.81,-1.232,2.886],[[2.752,11.174,0,-2.08],[-6.925,11.909,0,2.26],[0.386,5.735,0,3.987],[-5.552,12.445,0,0.209],[2.464,12.806,0,5.801],[1.211,8.883,0,-8.161]]],
  [54.467,"pass",0,4,[4.661,10.165,1.192,-17.425,-9.23],[[4.448,10.207,0,-4.313],[-2.267,8.279,0,-1.295],[-0.558,11.824,0,3.016],[-3.362,6.175,0,-1.21],[5.499,10.242,0,-2.715],[-1.821,11.143,0,-3.306]]],
];
function setup(play, flip = false) {
  const [t, kind, toId, fromId, [x,y,z,vx,vy], players] = play;
  const side = i => flip ? (i + 3) % 6 : i;
  game.seed(7);
  T3.start({...config, slots, local:0, replay:false}, bench);
  const p = G.players[side(toId)], from = G.players[side(fromId)];
  Object.assign(G,{phase:'live', time:t, off:from.tm, needClear:false, intro:null, shotClock:12, banner:null});
  G.players.forEach((q,i) => {
    const [x,y,z,face] = players[side(i)];
    Object.assign(q, {x,y,z,face,hasBall:false,stun:0,action:null});
    assert(q.ctrl === 'cpu' && !q.ring);
  });
  Object.assign(G.ball,{x,y,z,vx,vy,state:kind === 'pass' ? 'pass' : 'loose', holder:-1, dead:false,
    wasShot:kind.endsWith('reb'), handleDrop:kind === 'strip', lastTouch:kind === 'strip' ? p.id : from.id});
  sounds.length = 0;
  return {p,from,kind};
}
function checkTip(p, level) {
  game._qa.reboundTipCue(p);
  assert.deepEqual(sounds.splice(0), [['reboundTip', level]], '点板按相同站位的收板音量播放');
  assert.equal(G.stats[p.id].reb, 0);
}
// 下面的反馈测试只验证已经成功的确权。飞行判定另用 t3-pass-contact 和本文件的实战争抢测试。
function claim({p, from, kind}) {
  if (kind === 'pass') { T3.T.pass = {from}; T3.claimPass(T3.T.pass, p); }
  else A.pickup(p);
}
// 截传和抢断用 D 扇形，篮板用 C 晶片。只存触点，回放重新绘制。
function checkTouch(r) {
  const saved = PH.TAPE.quantize(r), board = r.possession.endsWith('reb'), loose = r.possession === 'loose';
  const away = r.col === '#ff6b5e';
  assert(!r.parts);
  assert.equal(r.T, loose ? 0.1 : (board ? 0.32 : 0.275) * (0.79 + 0.07 * r.level));
  const draw = (burst, t, ball = {x:0,y:0,r:4}, heads = []) => {
    const rects = [];
    const canvas = {globalAlpha:0.8,fillStyle:'#123456',fillRect(x,y,w,h){
      assert([x,y,w,h].every(Number.isInteger));
      assert(w>0 && w<=9 && h>0 && h<=5 && Math.hypot(x,y)<=46);
      const dist = (cx,cy) => Math.hypot(Math.max(x-cx,cx-x-w,0),Math.max(y-cy,cy-y-h,0));
      assert(dist(0,0)>4 && dist(ball.x,ball.y)>ball.r+0.45);
      for (const p of heads) assert(dist(p.x,p.y)>0.205*p.s);
      rects.push([x,y,w,h,this.fillStyle,this.globalAlpha]);
    }};
    PH.render.useCanvas(canvas);
    PH.render.drawPossessionTouch({...burst,t},{x:0,y:0,s:30},ball,heads);
    assert.equal(canvas.globalAlpha,0.8);
    assert.equal(canvas.fillStyle,'#123456');
    return rects;
  };
  const first=draw(r,0), mid=draw(r,r.T/3), tail=draw(r,r.T*0.85);
  assert(first.length && mid.length && tail.length);
  if (loose) {
    assert.equal(first.length,2);
    assert.equal(first[0][4],r.col);
  } else {
    const radius = rects => Math.max(...rects.map(([x,y]) => Math.hypot(x,y)));
    assert(radius(mid)>radius(first)+8);
    assert.equal(mid.some(q=>q[2]>=7),board,'只有晶片有宽菱形');
    assert.equal(mid.some(([x])=>x*r.side < -13),board,'扇形只朝一侧远射');
    assert(mid.some(q=>q[4]===(away?'#ff695a':'#fff4cf')));
    const [bx,by]=mid[0], [hx,hy]=mid[Math.floor(mid.length/2)];
    const masked=draw(r,r.T/3,{x:bx,y:by,r:4},[{x:hx,y:hy,s:30}]);
    assert(masked.length>0 && masked.length<mid.length);
  }
  assert(tail.every(q=>q[5]<0.4));
  assert.deepEqual(draw(saved,0),first);
  assert.deepEqual(draw(r,-DT),[]);
  assert.deepEqual(draw(r,r.T),[]);
  const flipped=draw({...r,col:away?'#faf9f6':'#ff6b5e'},0);
  const geometry=rects=>rects.map(q=>q.slice(0,4));
  assert.deepEqual(geometry(first),geometry(flipped));
  assert.notDeepEqual(first,flipped);
}
function cue(p, kind, level, previous = null) {
  const marks = G.fx.rings.filter(r => r.possession), board = kind.endsWith('reb');
  // 掏球时已提示，拿稳球时不在新位置重画。
  if (kind === 'steal') {
    assert.equal(marks.length,previous ? 1 : 0);
    if (previous) assert.equal(marks[0],previous);
  } else {
    assert.equal(marks.length,1);
    const r=marks[0];
    assert.equal(r.pid,p.id);
    assert.equal(r.level,level);
    assert.equal(r.possession,kind);
    assert.equal(r.col,p.tm===0?'#faf9f6':'#ff6b5e');
    checkTouch(r);
  }
  assert.deepEqual(sounds.filter(([s]) => /^(intercept|reboundGood|reboundBad|grab$|rebound$|oreb$|steal$|possLost$)/.test(s)),
    [[(board ? 'rebound' : 'intercept') + (p.tm ? 'Bad' : 'Good'),level]]);
  assert(!G.fx.parts.length && !G.fx.led && !G.fx.shake && !p.flash);
  assert(G.fx.slowScale === K.stlPokeSlowK && G.fx.hit>0);
}
function run(play, flip, speed) {
  const event = setup(play,flip), {p,kind} = event, board = kind.endsWith('reb');
  if (board) checkTip(p, 2);
  let ticks = 0;
  const frame = vm.runInNewContext(loop + '\nadvanceMatch', {
    DT, G, GM:game, managerMatch:{speed}, acc:0, localAlleyPace:()=>false,
    tickMatch() { if (++ticks === 1) claim(event); else T3.tick(DT,{}); }
  });
  framesToStep(frame,speed);
  assert.equal(ticks,1);
  assert.equal(G.ball.holder,p.id);
  assert.equal(G.off,p.tm);
  assert.equal(T3.clearCueFor(G),kind === 'oreb' ? null : 'pending',
    '经理人双方在弧内换球权时都要提示，前场篮板除外');
  const name = kind === 'pass' ? 'intercept' : kind === 'strip' ? 'steal' : kind;
  cue(p,name,board ? 2 : 3);
  if (board) {
    assert.equal(G.stats[p.id][kind],1);
    assert.equal(G.stats[p.id].stl,0);
  } else if (kind === 'pass') assert.equal(G.stats[p.id].stl,1);
  const hold = G.fx.hit, slow = G.fx.slow;
  let frames = 0, collisions = 0;
  while (G.fx.slowScale != null && frames < 60) {
    // 锡安收球后在底线又撞到人。独立碰撞也会停表，不能算第二次抢断。
    const stopped = G.fx.hit > 0, before = G.time;
    if (stopped && G.fx.slow < slow) collisions++;
    frame(DT); frames++;
    if (stopped) assert.equal(G.time,before);
  }
  frames -= collisions;
  assert(Math.abs(frames * DT - hold - slow) <= 2 * DT);
  assert.equal(G.fx.slowScale,null);
  assert.equal(sounds.filter(([,level])=>level).length,1);
  const count = ticks; framesToStep(frame,speed);
  assert.equal(ticks-count,Math.max(1,speed));
  return [hold,slow,frames];
}
// #531 经理人种子 901，第 271 帧前。弗拉格胸传杜伦，锡安横穿球路。
// 固定传球离手后的现场。碰身、反弹、双方鱼跃与接球全部交给比赛循环处理。
function livePassRace() {
  const players = [  // x、y、z、朝向、vx、vy、体力、对位、动画、动画时间、跑步相位
    [4.56965,12.08546,0,-1.40185,1.0701,-4.4771,91.47419,5,'run',0.11667,18.18342],
    [-5.36474,7.63672,0,0.65896,0,0,99.70318,3,'idle',0.88333,9.197],
    [-0.80501,10.85123,0,-3.63789,-4.76496,2.57662,92.44446,4,'run',0.6,14.76534],
    [-3.80401,8.22933,0,5.47447,4.54582,-0.63883,99.64087,1,'run',0.25,10.23855],
    [0.47332,12.04645,0,3.04775,-5.58613,0.52577,99.65002,2,'run',0.3,13.13107],
    [2.34434,9.95145,0,-5.62585,0.16588,0.74081,99.29824,0,'idle',0.05,10.73773]
  ];
  T3.stop();
  const {from, p:to} = setup([4.51667,'pass',2,0,[0.52032,11.60528,1.29134,-19.64496,-2.78371],players]);
  const {T}=T3, off=G.off, stats=G.stats.map(s=>[s.stl,s.tov]);
  G.shotClock=20.41667;
  G.players.forEach((q,i)=>{
    const [,,,,vx,vy,stam,opp,anim,animT,runPh]=players[i];
    Object.assign(q,{vx,vy,stam,anim,animT,runPh,stance:i===3,speed:Math.hypot(vx,vy),opp:G.players[opp]});
  });
  T.pass={from,to,kind:'chest',faced:true,closed:true,
    x:4.05221, y:12.54561, z:1.10902, t:0.18333, duration:0.28905,
    tx:-1.06142, ty:11.18415, tz:1.152, ap:0.1671};
  game.seed(seed=1);  // 仅固定碰身这一拍开始的随机数，不依赖此前的进攻决策。
  const divers = new Set();
  for (let i=0;i<120;i++) {
    T3.tick(DT,{});
    const b=G.ball;
    if (!i) {
      assert(b.passTip && b.lastTouch===4 && b.noPick>0 && !b.wasShot);
      assert(T.pass===null && T.missedPass===from);
    }
    assert.deepEqual(G.stats.map(s=>[s.stl,s.tov]),stats);
    if (b.passTip) {
      assert.equal(b.state,'loose'); assert.equal(b.holder,-1);
      assert(!G.players.some(p=>p.hasBall)); assert.equal(G.off,off);
      for (const q of G.players) if(q.action?.type==='dive' && q.action.lift) divers.add(q.tm);
      continue;
    }
    const p=G.players[b.holder];
    assert(i>=13 && divers.size===2 && p?.tm===off);
    assert(b.state==='held' && p.hasBall && G.off===off && G.players.filter(q=>q.hasBall).length===1);
    assert(p.action?.type==='dive' && p.action.got && b.scoop?.id===p.id);
    const hand=PH.dishRig(p)['hand'+b.scoop.side];
    assert(Math.hypot(hand[0]-b.x,hand[1]-b.y,hand[2]-b.z)<=PH.render.BALL_R);
    console.log('PASS 经理人实战，散球',i,'帧，双方鱼跃，',p.arch.name,'扑到球');
    T3.stop(); return;
  }
  assert.fail('没有发生完整的散球争抢');
}
livePassRace();
for (const play of plays) {
  const timing = run(play,false,1);
  for (const flip of [false,true]) for (const speed of speeds) assert.deepEqual(run(play,flip,speed),timing);
  console.log(play[0],play[1],timing[2],'帧');
}
for (const flip of [false,true]) {
  const strip = setup(plays[5],flip);
  Object.assign(G.ball,{x:2.79,y:12.279,z:1.22});
  game._qa.managerTouch(strip.p,'steal',3);
  game._qa.bigPlay('steal',strip.p,2.79,12.279,0.7,2);
  assert.equal(G.fx.rings.length,1);
  const spot=G.fx.rings[0];
  assert.equal(spot.col,flip?'#faf9f6':'#ff6b5e');
  checkTouch(spot);
  Object.assign(G.ball,{x:2.585,y:12.76,z:0.81});
  assert.deepEqual([spot.x,spot.y,spot.z],[2.79,12.279,1.22]);
  assert(!G.fx.parts.length && !G.fx.slow && !sounds.length);
  for(let i=0;i<11;i++) if (A.teamPace(DT)) G.time+=DT;
  assert(spot.t>0 && spot.t<spot.T);
  claim(strip); cue(strip.p,'steal',3,spot);
  const free = setup(plays[1],flip);
  for (const q of G.players) if (q.tm !== free.p.tm) q.y = 4;
  checkTip(free.p, 1);
  claim(free); cue(free.p,'dreb',1);
  const fight = setup(plays[4],flip);
  const opponent = G.players.find(q=>q.tm !== fight.p.tm && q !== fight.p.opp);
  Object.assign(opponent,{x:fight.p.x+0.8,y:fight.p.y});
  checkTip(fight.p, 3);
  claim(fight); cue(fight.p,'oreb',3);
  const poke = setup(plays[5],flip);
  G.ball.poke = { from:poke.from.id, by:poke.p.id, t:G.time };
  game._qa.managerTouch(poke.p,'poke',2);
  const pokeSpot=G.fx.rings[0];
  checkTouch(pokeSpot);
  claim(poke); cue(poke.p,'steal',3,pokeSpot);
  assert.equal(G.stats[poke.p.id].stl,1);
  const miss = setup(plays[5],flip);
  G.ball.handleDrop = false;
  T3.T.missedPass = miss.from;
  claim(miss); cue(miss.p,'recover',2);
  assert.equal(G.stats[miss.p.id].stl,0);
  const self = setup(plays[5],flip);
  G.ball.poke = {from:self.from.id, self:true, t:G.time};
  claim(self); cue(self.p,'loose',1);
  assert.equal(G.stats[self.p.id].stl,0);
  const own = setup(plays[5],flip);
  G.ball.poke = {from:own.from.id, by:own.p.id, t:G.time};
  A.pickup(own.from);
  assert(!G.fx.rings.length && !G.fx.slow && !sounds.length);
}
// 补篮直接计前板并出手，不经过 pickup。
{
  const {p} = setup(plays[4]);
  const prev = [K.pbReq,K.pbPLo,K.pbPHi];
  [K.pbReq,K.pbPLo,K.pbPHi] = [0,1,1];
  // 原回放没有记录竖直速度。复原球正在下落，球员仍在上升的抢板过程。
  p.vz = 5.7;
  G.ball.vz = -1.5;
  T3.tick(DT,{});
  assert(!G.stats[p.id].reb && !G.fx.rings.some(r=>r.possession) && !sounds.some(([s])=>s.startsWith('rebound')));
  for (let i=0; i<12 && G.ball.state==='loose'; i++) T3.tick(DT,{});
  assert(G.ball.shot?.pb && G.ball.shot.shooter===p.id);
  [K.pbReq,K.pbPLo,K.pbPHi] = prev;
  cue(p,'oreb',2);
  assert.equal(G.stats[p.id].oreb,1);
  assert.equal(G.ball.state,'shot');
}
for (const flag of ['replay','dead','intro','tape']) {
  const e = setup(plays[1]);
  if (flag === 'dead') G.ball.dead = true;
  else if (flag === 'tape') PH.tapeView = {open:true};
  else G[flag] = {};
  claim(e); assert(!G.fx.rings.length && !G.fx.slow && !sounds.length,flag);
  assert.equal(T3.clearCueFor(G),null,flag);
  PH.tapeView = null;
}
// 重跑双方后场篮板。出球时继续提示，持球人到弧外或队友在弧外接稳才闪绿。
for (const flip of [false,true]) {
  const e = setup(plays[1],flip);
  claim(e);
  const flight = {...G,ball:{...G.ball,state:'pass',holder:-1}};
  assert.equal(T3.clearCueFor(flight),'pending','传球在途保留提示');
  assert.equal(T3.clearCueFor({...flight,ball:{...flight.ball,state:'loose'}}),null,'散球尚未确权');
  for (let i=0;i<300 && G.needClear;i++) {
    assert.equal(T3.clearCueFor(G),'pending');
    T3.tick(DT,{});
  }
  assert.equal(G.off,e.p.tm);
  assert(!G.needClear && T3.holder() && game.isThree(T3.holder().x,T3.holder().y));
  assert.equal(T3.clearCueFor(G),1,'出线时红弧立即切换为绿色');
  assert.equal(T3.clearCueFor({...G,time:G.time+0.4}),null,'短暂确认后恢复普通三分线');
  assert.equal(T3.clearCueFor({...G,off:1-G.off,time:G.time+0.1,poss:{t:G.time+0.1}}),null,'下一次球权不保留绿闪');
  const outside = setup(plays[1],flip);
  for (const obj of [outside.p,G.ball]) Object.assign(obj,{x:0,y:4.5});
  claim(outside);
  assert.equal(T3.clearCueFor(G),null,'已经在弧外拿到球无需提示');
}
// 通用高光没有 slowScale。另有制胜球近框慢放，只存在这次投篮上。
for (const kind of ['block','rim']) for (const speed of speeds) {
  const {p,from} = setup(plays[1]);
  let ticks = 0;
  const frame = vm.runInNewContext(loop + '\nadvanceMatch', {
    DT, G, GM:game, managerMatch:{speed}, acc:0, localAlleyPace:()=>false,
    tickMatch() {
      if (++ticks > 1) { A.teamPace(DT); return; }
      if (kind === 'block') game._qa.blockPresentation(p,G.ball,from,'swat',true);
      else Object.assign(G.ball,{state:'shot',shot:{rimSlow:0.4,rimSlowC:0}});
    }
  });
  framesToStep(frame,speed);
  assert.equal(ticks,1);
  const duration = kind === 'block' ? G.fx.hit + G.fx.slow : G.ball.shot.rimSlow;
  assert(duration > 0);
  let n = 0;
  while ((G.fx.slow > 0 || game.rimSlowActive(G)) && n < 120) { frame(DT); n++; }
  assert.equal(ticks,n+1);
  assert(Math.abs(n * DT - duration) <= 2 * DT);
  framesToStep(frame,speed); assert.equal(ticks,n+1+Math.max(1,speed));
}
console.log('PASS 经理人 7 次收球，双方互换、0.25/0.5/1/2/4 倍速、三档触点、球心留白、仅闪一次、存盘重绘、漏传、捅球、补篮、盖帽、近框慢放与回放隔离。');

// 经理人近机位。对照相同触点、相同基础跟随，测相机真实行程，不能只看事件有没有写入。
const R=PH.render, U=PH.TUNE, hud={x0:149.47,x1:330.53,y1:17.23}; // 1366×768 浏览器实测
U.load({manager_cvLens:1.52,manager_cvHeight:5.4,manager_cvDist:10.2,manager_cvPitch:18.5,
  manager_cvSide:.4,manager_cvDepth:.45,manager_cvLag:.25,t3_camImpactOn:0});
function sample(base,q,t) {
  q.t=t; Object.assign(R.cam,base);
  R.actionCamera(G,null,hud);
  const c=R.cam;
  assert.equal(c.F,base.F);
  return Math.hypot(c.x-base.x,c.y-base.y,c.z-base.z);
}
for (const [kind,peak,duration] of [['Steal',.1,.34],['Block',.12,.48],['Dunk',.18,.64]]) {
  const ev=setup(plays[kind==='Steal'?0:1]), {p,from}=ev;
  if (kind==='Steal') claim(ev);
  else if (kind==='Block') game._qa.blockFx(p,G.ball,from,'lay');
  else game._qa.scoreT5(p.id,2,'dunk','双手暴扣');
  const q=G.fx.actionZoom[0];
  assert.equal(q.kind,kind); assert.equal(q.id,p.id);
  R.camera3(G,DT);
  const base={...R.cam};
  for(const pace of [3,6]){
    U.set('manager_camDollyPace',pace);
    U.set('manager_camDolly'+kind,18);
    const far={...base,y:base.y-20};
    assert(Math.abs(sample(far,q,peak*pace)-18)<.01,'远景可以走满 18 米');
    const d=sample(base,q,peak*pace);
    assert(d>6 && d<=18.001,kind+' 近景行程 '+d);
    const b=R.proj(G.ball.x,G.ball.y,G.ball.z), r=b.s*R.BALL_R;
    assert(b.y-r>=hud.y1+3-.01 && b.y+r<=R.H && b.x-r>=0 && b.x+r<=R.W);
    assert(sample(base,q,(duration-.05)*pace)>.01);
    assert(sample(base,q,duration*pace+1e-5)<1e-6);
  }
  for (const pace of [.5,1,1.5]) {
    U.set('manager_camDollyPace',pace);
    for (const meters of [0,1,3,4.5,6]) {
      U.set('manager_camDolly'+kind,meters);
      const d=sample(base,q,peak*pace);
      assert(Math.abs(d-meters)<.01,kind+' '+meters+' 米，实测 '+d);
      const b=R.proj(G.ball.x,G.ball.y,G.ball.z), r=b.s*R.BALL_R;
      assert(b.y-r>=hud.y1+3-.01 && b.y+r<=R.H && b.x-r>=0 && b.x+r<=R.W);
      assert(sample(base,q,duration*pace+1e-5)<1e-6);
    }
    assert(sample(base,q,(duration-.05)*pace)>.01);
  }
  U.set('manager_camImpactOn',0);assert.equal(sample(base,q,peak),0);
  U.set('manager_camImpactOn',1);
  if (kind!=='Steal') {
    const top=hud.y1; hud.y1=26;
    const limited=sample(base,q,peak*1.5);
    const feet=R.proj(p.x,p.y,p.z), hoop=R.proj(0,12.425,3.05);
    assert(limited<6 && limited>5.95 && Math.abs(feet.y-(R.H-3))<.05);
    assert(Math.abs(hoop.y-.23*hoop.s-(hud.y1+3))<.05,'上下同时贴边才缩短行程');
    hud.y1=top;
  }
}
// 追球途中，侧翼封盖和底线抢断的触点可以先落在屏幕外。不能推到一半又退回零。
Object.assign(hud,{x0:140,x1:340,y1:26});
for (const kind of ['Block','Steal']) {
  const {p}=setup(plays[1]), block=kind==='Block';
  Object.assign(p,{x:7,y:block?6:1,z:block ? .75 : 0,h:2,vx:0,vy:0});
  Object.assign(G.ball,{x:7,y:block?6.45:1,z:block?3.2:1,state:block?'loose':'held',holder:block?-1:p.id});
  const q={kind,id:p.id,x:G.ball.x,y:G.ball.y,z:G.ball.z,az:block?undefined:1.34};
  G.fx.actionZoom=[q]; R.camera3(G,DT);
  const base={...R.cam,x:block?1.2:.4,y:block?-4.37875:-9.2};
  U.set('manager_camDollyPace',.5);
  const peak=PH.CAM_IMPACT.dolly[kind].push*.5;
  let prev=0;
  for (let i=0;i<=20;i++) {
    const d=sample(base,q,peak*i/20);
    assert(d>=prev-.005 && d-prev<.55,kind+' 贴边跳切 '+prev+' → '+d);prev=d;
  }
  const ball=R.proj(q.x,q.y,q.z);
  assert(prev>3 && ball.x+R.BALL_R*ball.s<=R.W,'画外触点带回场内');
}
// 快进只分摊镜头用时。测试停止顿帧后的正常固定步，AI 和物理仍按倍速推进。
for (const speed of speeds) {
  const ev=setup(plays[0]); claim(ev);
  Object.assign(G.fx,{hit:0,slow:0,slowScale:null});
  const q=G.fx.actionZoom[0], start=G.time;
  const frame=vm.runInNewContext(loop+'\nadvanceMatch',{DT,G,GM:game,managerMatch:{speed},acc:0,
    localAlleyPace:()=>false,tickMatch:cameraDt=>T3.tick(DT,{},cameraDt)});
  for(let i=0;i<4;i++)frame(DT);
  assert(Math.abs(G.time-start-4*DT*speed)<1e-6);
  assert(Math.abs(q.t-4*DT*Math.min(1,speed))<1e-6);
}
// 真正扣篮计分后走到下一次洗球。加长镜头应延长展示，不增加比赛逻辑步或改变结算。
const cameraStep=vm.runInNewContext(main.slice(main.indexOf('  function dunkCameraStep('),main.indexOf('  function tickMatch('))+'\ndunkCameraStep',
  {G,GM:game,PH,DT});
function afterDunk(pace,move,speed,enabled=true){
  const {p}=setup(plays[1]);
  U.set('manager_camImpactOn',+enabled); U.set('manager_camDollyOn',+move);
  U.set('manager_camDollyPace',pace); U.set('manager_camImpactPace',pace);
  game._qa.scoreT5(p.id,2,'dunk','双手暴扣');
  const q=G.fx.actionZoom[0], trace=[];
  assert.equal(G.phase,'dead');
  const frame=vm.runInNewContext(loop+'\nadvanceMatch',{DT,G,GM:game,managerMatch:{speed},acc:0,localAlleyPace:()=>false,
    tickMatch:cameraDt=>{
      if(cameraStep(cameraDt))return;
      T3.tick(DT,{},cameraDt);
      if(G.phase==='dead')trace.push([G.time,G.phaseT,G.score[p.tm],G.stats[p.id].dunk,G.shotClock]);
    }});
  for(let n=0;n<350 && G.phase==='dead';n++)frame(DT);
  assert.equal(G.phase,'check');
  frame(DT);
  assert(!G.fx.actionZoom?.length,'洗球后不能重播上一球');
  return {trace,age:q.t};
}
for(const speed of [1,4]){
  const base=afterDunk(1,true,speed);
  assert.deepEqual(afterDunk(6,true,speed,false),base,'关闭时不得延长展示');
  for(const [pace,move,seconds] of [[3,true,1.92],[6,true,3.84],[6,false,2.4]]){
    const run=afterDunk(pace,move,speed);
    assert.deepEqual(run.trace,base.trace);
    assert(Math.abs(run.age-seconds)<DT*2,'扣篮展示实际 '+run.age+' 秒，目标 '+seconds);
  }
}
console.log('PASS 经理人三种动作独立行程、时长、快进和慢放、贴边出画、记分牌留白、长镜头洗球衔接。');
