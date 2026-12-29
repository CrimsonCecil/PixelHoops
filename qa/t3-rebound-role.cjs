// 3V3 单人 / 全队。借用前端的 matchInput，模拟键盘、手柄与触摸事件。
// 从两脚着地开始。只设置阵容、站位、来球，不写动作或触球结果。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const keys = new EventTarget(), touch = new EventTarget();
const pad = { connected:false, index:0, axes:[0,0,0,0], buttons:Array.from({length:16},()=>({pressed:false, value:0})) };
global.window = global;
global.addEventListener = keys.addEventListener.bind(keys);
Object.defineProperty(global, 'navigator', {value:{getGamepads:()=>[pad]}, configurable:true});
let seed = 83;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 2**32;
const storage = new Map();
global.localStorage = {getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,v)};
for (const name of ['tune','ptype','render','input','roster','measurements','r5','r2k','history-data','history-skills',
  'history','game','b5','team5','team3','brain3']) require('../js/'+name+'.js');
const {game, T3, T5, input} = PH, {G, t5:A} = game;
if (process.argv.includes('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--profile')+1], 'utf8')));
const matchInput = vm.runInNewContext('('+source('js/main.js').match(/function matchInput\(p, t3\) \{[^]*?\n  \}/)[0]+')', {PH,G});
const tb1 = source('index.html').match(/<button[^>]*id="tb1"[^>]*>/)[0].match(/data-tb="(\w+)"/)[1];
touch.getAttribute = () => tb1;
touch.classList = {add(){},remove(){}};
input.initTouch({querySelector:()=>new EventTarget(), querySelectorAll:()=>[touch]});
function press(code, down) {
  if (code==='Y') { pad.connected = true; pad.buttons[3].pressed = down; }
  else if (code==='tb1') touch.dispatchEvent(new Event(down?'touchstart':'touchend'));
  else keys.dispatchEvent(Object.assign(new Event(down?'keydown':'keyup'), {code}));
}

function prepare(off) {
  input.flush();
  pad.connected = false;
  Object.assign(G, {phase:'live', time:12, off, chk:null, shotClock:18, needClear:false});
  G.players.forEach((p,i) => Object.assign(p, {x:-5+i, y:4, hasBall:false}));
  Object.assign(G.ball, {state:'loose', holder:-1, shot:null, x:.62, y:9.75, z:3.15, vx:0, vy:0, vz:1.3,
    wasShot:true, noPick:.12, dead:false});
}
function run({code='KeyJ', off=1, teamControl=false, brain=true, side=1, plan='again', x=1.08, key='rodman', rival=1.15, height=3.15}={}) {
  T3.stop();
  game.seed(7);
  const ids = [key,'duren','gobert','ejiofor','rsheppard','lavine'];
  const slots = ids.map((arch,i)=>({arch, role:i===0?'human':'cpu'}));
  T3.start({slots,local:0,teamControl,brain,replay:false,target:21,clock:24});
  A.checkStep(2);
  prepare(off);
  const spots = [[0,9.6],[-5,5],[-5,7],[rival,9.85],[5,5],[5,7]];
  G.players.forEach((p,i)=>Object.assign(p,{x:spots[i][0]*side, y:spots[i][1], face:Math.PI/2}));
  const p=G.players[0], b=G.ball;
  Object.assign(b, {x:x*side, z:height, lastTouch:off?4:1});
  assert.equal(p.ctrl,'p1');
  assert.equal(!!T3.T.control,teamControl);
  assert(!T3.T.manager && !p.action && !p.z);
  const jumps=[], tips=[], land=[], presses=[];
  let prev=false, air=false, winner=-1;
  for (let i=0; i<140; i++) {
    // 轻点一帧、一直按住，或第一次落地后再轻点同一个键。没有方向、加速或技能输入。
    const down = plan!=='none' && (i===0 || plan==='hold' || (plan==='again' && land.length>0 && i===land[0]+1));
    if (down!==prev) { press(code,down); if (down) presses.push(i); prev=down; }
    const o=matchInput(p,true);
    assert.equal(o.a1, down);
    assert(!o.a2 && !o.a3 && !o.mx && !o.my && !o.sprint);
    const before=b.vz;
    T3.tick(1/60,{[p.id]:o});
    input.endTick();
    if (!air && p.action?.reb && p.z>0) { jumps.push(i); air=true; }
    if (air && !p.z) { land.push(i); air=false; }
    if (p.action?.tipSide && b.boardTip===p.id && b.boardTips>tips.length) {
      const rig=PH.dishRig(p), hand=p.action.tipSide>0?'R':'L';
      const radius=PH.render.BALL_R, gap=h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z);
      if (p.action.tipFinger) {
        assert(gap(rig['hand'+hand])>radius, '指尖点起时掌根未够到');
        assert(gap(rig['fg'+hand])<=radius+1e-7, '指尖必须实际碰球');
      } else assert(gap(rig['hand'+hand])<=radius+1e-7, '手掌必须实际碰球');
      assert(before<0 && b.vz>0 && b.state==='loose' && !p.hasBall, '点球必须让下落的球实际向上弹起');
      assert.equal(b.lastTouch,p.id);
      assert.equal(b.holder,-1);
      assert(G.stats.every(s=>!s.reb), '点球本身不记篮板');
      tips.push(i);
    }
    winner=G.stats.findIndex(s=>s.reb);
    if (winner>=0 || G.phase!=='live') break;
  }
  if (prev) press(code,false);
  assert.equal(G.stats.reduce((sum,s)=>sum+s.reb,0),1);
  if (winner===p.id) {
    assert(p.hasBall && b.holder===p.id, '篮板必须对应实际控球');
    assert.equal(G.stats[p.id][off?'dreb':'oreb'],1);
  }
  return {presses,jumps,tips,land,winner,airCatch:p.z>0 && p.hasBall};
}

for (const code of ['KeyJ','Space','KeyI','Y','tb1']) for (const off of [0,1]) {
  for (const teamControl of [false,true]) for (const brain of [false,true]) {
    const opts = {code, off, teamControl, side:off?1:-1, brain};
    // 仍从地面出发。按键和方向相同，球员伸手高度及队友接应决定谁拿到活球。
    for (const key of ['daniels','horford']) {
      const setups=[{height:3,x:.62,rival:1.25},{height:3.3,x:.50,rival:1.45},{height:3.5,x:.50,rival:1.70}];
      const trials=setups.map(s=>run({...opts,key,...s}));
      assert(trials.some(q=>q.tips.length===1 && q.jumps[0]<q.tips[0] && q.winner>=0),key+' 应有单键点板');
      if (key==='daniels') assert(trials.some(q=>q.tips.length && q.winner===0 && q.jumps.length===2 && q.airCatch),'无徽章也能点起再收板');
    }
    const r=run(opts);
    assert.equal(r.presses.length,2);
    assert.equal(r.jumps.length,2);
    assert.equal(r.tips.length,1);
    assert(r.jumps[0]<r.tips[0] && r.tips[0]<r.land[0] && r.land[0]<r.presses[1] && r.presses[1]<=r.jumps[1]);
    assert(r.winner===0 && r.airCatch, '侧手点起，落地再按，第二跳空中自己拿下');
    // 六人站位、弹高、按键时机完全相同，只把球从侧手移回正面。
    const direct=run({...opts, x:.16, plan:'tap'});
    assert(direct.jumps.length===1 && !direct.tips.length && direct.winner===0 && direct.airCatch, '正手能稳接就直接摘板');
  }
}
for (const code of ['KeyJ','Y','tb1']) for (const plan of ['tap','hold','none']) {
  const r=run({code, plan});
  assert.equal(r.jumps.length,Number(plan!=='none'), '一次按压不会自动二跳');
  assert.equal(r.tips.length,r.jumps.length);
}
console.log('PASS 3V3 单人和全队，攻防两端 J / 空格 / I / Y / 触屏。只用篮板键先点再抢，正手直接收板');
console.log('PASS 松开再按才能二跳，长按不连跳，未按不代跳');
T3.stop();

// 同一输入设备在其他模式的常规起跳入口不同。只检查实际起跳，不要求其他模式沿用 3V3 点板规则。
for (const off of [0,1]) {
  for (const code of ['KeyJ','Space','Y','tb1']) {
    game.newGame({mode:'cpu',arch0:'rodman',arch1:'ejiofor'});
    prepare(off);
    const p=G.players[0];
    Object.assign(p,{x:0,y:9.6});
    press(code,true); game.tick(1/60); press(code,false);
    assert(p.ctrl==='p1' && p.action?.reb && p.z>0, '1V1 '+code);
  }
  for (const code of ['KeyI','Y']) {
    T5.start({home:'CLE',away:'BOS',human:0});
    prepare(off);
    Object.assign(T5.T,{phase:'live',time:12,off,gclock:180,phaseT:1});
    const p=T5.T.ctl;
    Object.assign(p,{x:0,y:9.6});
    press(code,true); T5.tick(1/60); press(code,false);
    assert(p.ctrl==='p1' && p.action?.reb && p.z>0, '5V5 '+code);
    T5.stop();
  }
}
console.log('PASS 1V1 J / 空格 / Y / 触屏，5V5 I / Y 实际起跳');
