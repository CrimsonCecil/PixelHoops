// 3V3 真人手柄要球：冷却、等待安全线路、长按和洗球。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({length:16}, () => ({ pressed:false, value:0 })) };
const ctx = vm.createContext({ navigator: { getGamepads: () => [pad] }, performance: { now: () => 0 }, addEventListener() {}, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune','ptype','tape','render','input','roster','measurements','r5','r2k','game','b5','team5','team3']) {
  const file = path.join(__dirname, '../js', name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: name + '.js' });
}
const { game, T3, TUNE, input } = ctx.PH, { G } = game, { T } = T3, dt = 1/60;
if (process.argv[2]) TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
function scene(arch = 'jokic', clear = false) {
  pad.buttons[0].pressed = false;
  input.flush(); T3.stop(); game.seed(13);
  T3.start({ slots: [arch,'kessler','gp2','lebron','durant','giannis'].map((arch,i)=>({arch,role:i ? 'human' : 'cpu'})), local:1, replay:false, clock:24 });
  const [h, want, , defender] = G.players;
  const spots = [[-2,6.25],[3.2,clear ? 5 : 8.5],[-5,9.3],[-5.5,10],[3.2,clear ? 7.65 : 11.15],[5.9,11.3]];
  Object.assign(G,{ time:8, phase:'live', intro:null, off:0, needClear:clear, shotClock:18 });
  G.players.forEach((p,i)=>Object.assign(p,{x:spots[i][0],y:spots[i][1],z:0,vx:0,vy:0,action:null,stun:0,cd:0,hasBall:!i}));
  Object.assign(G.ball,{ state:'held', holder:0, x:h.x, y:h.y, z:1.2, dead:false });
  Object.assign(T,{ acquired:G.time, nextPass:G.time+1.4, nextPick:99 });
  const step = down => {
    pad.buttons[0].pressed=down;
    T3.tick(dt,{[want.id]:input.read3(want.hasBall, G.off === want.tm)}); input.endTick();
  };
  const closeLane = () => { defender.x = (want.x+h.x)/2; defender.y = (want.y+h.y)/2; };
  const openLane = () => { defender.x=-5.5; defender.y=10; };
  return {h,want,step,closeLane,openLane};
}

for (const arch of ['jokic','kobe','fox','kat']) {
  const f=scene(arch);
  f.step(true);
  assert.equal(T.pass?.to.id,f.want.id,arch+'：刚接球且普通 AI 传球还在冷却，应该回应安全的真人要球');
  const event=G.tape.passes.find(p=>p.via==='call');
  assert.equal(event?.to,f.want.id,'录像记录实际应答对象');
  assert.equal(G.tape.inputs[event.input].buttons,'A','录像能追溯真人要球按键');
}
{
  const f=scene('kobe'); f.closeLane();
  f.step(true);
  assert.notEqual(T.pass?.to,f.want,'持球人能够出手也不能直接穿过堵在线路上的防守人');
  assert.equal(T.request?.p,f.want,'能接球的人仍在等线路打开');
}
{
  const f=scene(); f.closeLane(); f.h.stun=1.0;
  f.step(true); f.step(false);
  assert.equal(G.ball.state,'held','线路关闭时不强塞');
  G.time+=.86; f.h.stun=0; f.openLane(); f.step(false);
  assert.equal(T.pass?.to.id,f.want.id,'点按一次，0.7 秒后恢复动作且线路打开仍会回应');
}
{
  const f=scene('fox'); f.closeLane(); f.h.stun=2.8;
  for(let i=0;i<110;i++) f.step(true);
  assert.equal(T.request?.p.id,f.want.id,'持续按住的真人要球仍在等待安全窗口');
  assert.equal(G.ball.state,'held');
  f.h.stun=0; f.openLane(); f.step(true);
  assert.equal(T.pass?.to.id,f.want.id,'长按无需再点一次就能回应');
}
{
  const f=scene(); f.closeLane(); f.h.stun=2;
  f.step(true); f.step(false); G.time=T.request.until+dt;
  f.step(false);
  assert.equal(T.request,null,'松开且始终没有安全窗口，请求会过期');
  assert.equal(G.ball.state,'held');
}
{
  const f=scene('kat',true);
  f.step(true);
  assert.equal(T.pass?.to.id,f.want.id,'接球人已在三分线外时，可以应答顺便洗球');
}
console.log('PASS: 3V3 真人要球：刚接球、不同类型持球人、等待线路、按住、过期和洗球。');
