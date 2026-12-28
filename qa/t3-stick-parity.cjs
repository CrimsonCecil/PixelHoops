// node qa/t3-stick-parity.cjs [--profile C1.json] [--root 目录]
// 录下电脑提交给共用物理的实际移动指令，原样交给真人位。路线由当次 AI 决定。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const option = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k)+1] : null;
const root = path.resolve(option('--root') || path.join(__dirname, '..'));
const pad = { index:0, connected:true, axes:[0,0,0,0], buttons:Array.from({length:16}, () => ({pressed:false})) };
const events = {}, ctx = vm.createContext({performance:{now:()=>0}, setTimeout(){}, clearTimeout(){},
  addEventListener:(k,f)=>{ events[k]=f; }, navigator:{getGamepads:()=>[pad]}});
ctx.window = ctx;
for (const name of ['tune','ptype','render','input','roster','measurements','r5','r2k','game','b5','team3','brain3'])
  vm.runInContext(fs.readFileSync(path.join(root,'js',name+'.js'),'utf8'),ctx,{filename:name+'.js'});
const {game,T3,TUNE,input:I}=ctx.PH, {G,t5:A}=game, {T}=T3, dt=1/60;
if (option('--profile')) TUNE.load(JSON.parse(fs.readFileSync(option('--profile'),'utf8')));

function start(brain,id,arch,mode,helper=-1) {
  T3.stop(); game.seed(417);
  const keys=['trae','strus','portis','caruso','jjj','nurkic'];
  keys[id]=arch;
  const slots=keys.map((arch,i)=>({arch,role:(i===id || i===helper) && mode==='cpu'?'cpu':'human'}));
  T3.start({slots,local:3,teamControl:mode==='team',clock:24,target:21,diff:1,brain,replay:false});
  assert.equal(!!T.brain,brain);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,shotClock:20,chk:null,intro:null,banner:null,needClear:false,freeze:0});
  // 留出无碰撞跑道，只让测试对象由 AI 操控，其余位置按同一段输入走。
  const ps=G.players, pts=[[0,3],[-5.9,3],[5.9,3],[0,8],[-5.9,12],[5.9,12]];
  if (id===1) { pts[1]=[0,8]; pts[3]=[0,12]; }
  if (id===4) { pts[0]=[-5.9,3]; pts[1]=[0,3]; pts[3]=[-5.9,10]; pts[4]=[0,8]; }
  for (const p of ps) Object.assign(p,{x:pts[p.id][0],y:pts[p.id][1],vx:0,vy:0,z:0,vz:0,speed:0,
    face:-Math.PI/2,stam:100,stun:0,action:null,cd:0,hasBall:false,opp:ps[(p.id+3)%6],prev:A.zeroInp(),off:false});
  const h=ps[0];
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false,noPick:0});
  A.pickup(h);
  const marks=new Map(ps.slice(3).map((p,i)=>[p,ps[i]]));
  Object.assign(T,{marks,defTeam:1,acquired:29,nextPass:31,nextPick:35,cover:null,pass:null,pick:null,handoff:null});
  Object.assign(h,{gotT:29,gather:false,gaUsed:true,dribDead:false,catchDribbled:true});
  G.needClear=false; game.seed(721);
  assert.equal(ps[id].ctrl,mode==='cpu'?'cpu':'p1');
  return ps[id];
}
// 手柄的纵轴取负后，-0 与键盘的 0 都是回中。
const move = o=>({mx:o.mx+0,my:o.my+0,sprint:!!o.sprint,a3:!!o.a3});
function tick(id,inputs) {
  const step=A.step;
  let sent;
  A.step=function(os,...rest) {
    assert(!sent);
    sent=move(os[id]);
    return step.call(this,os,...rest);
  };
  try { T3.tick(dt,inputs); } finally { A.step=step; I.endTick(); }
  assert(sent && G.phase==='live');
  return sent;
}
function play(brain,id,arch,tape) {
  const p=start(brain,id,arch,tape?'human':'cpu'), x=p.x, y=p.y, frames=[];
  for (let f=0;f<36;f++) {
    const inputs=G.players.map(()=>A.zeroInp());
    Object.assign(inputs[0],{mx:f<16?1:-1,sprint:true});
    // 在设备死区之后的真人输入边界回灌，方向、加速与防守键足以复现普通移动。
    if (tape) Object.assign(inputs[id],tape[f].sent);
    const sent=tick(id,inputs);
    assert(!p.action && !p.stun && G.players[0].hasBall);
    const frame={sent,x:p.x,y:p.y,vx:p.vx,vy:p.vy,stam:p.stam,face:p.face,stance:!!p.stance};
    if (tape) assert.deepEqual(frame,tape[f],JSON.stringify({brain,id,arch,f}));
    frames.push(frame);
  }
  assert(Math.hypot(p.x-x,p.y-y)>.25,'对照必须有实际移动');
  return frames;
}

// 在设备层实按方向和加速，第一拍就应进入物理。反向键立刻改变，身体须先刹车。
function reverse(brain,arch,device) {
  const p=start(brain,3,arch,device==='cpu'?'cpu':'human'), frames=[];
  const key=(code,on)=>events[on?'keydown':'keyup']({code,preventDefault(){}});
  for (let f=0;f<72;f++) {
    const sign=f<33?1:-1;
    const cmd={mx:sign,my:0,sprint:true,a3:false};
    if (device==='cpu') {
      // 此处只隔离物理层，强制给 CPU 同一段折返指令。自然 AI 的输入由 play() 另测。
      const inputs=G.players.map(()=>A.zeroInp());
      Object.assign(inputs[3],cmd);
      assert(A.step(inputs,dt,null,null,true));
    } else {
      if (device==='keyboard') {
        if (!f) { key('KeyD',true); key('ShiftLeft',true); }
        if (f===33) { key('KeyD',false); key('KeyA',true); }
      } else { pad.axes[0]=sign; pad.buttons[7].pressed=true; }
      assert.deepEqual(tick(3,{3:I.read3(false,false)}),cmd);
    }
    assert(!p.action && !p.stun && G.players[0].hasBall);
    frames.push([p.x,p.vx]);
  }
  key('KeyA',false); key('ShiftLeft',false); pad.axes[0]=0; pad.buttons[7].pressed=false;
  const turned=frames.findIndex((v,i)=>i>=33 && v[1]<0);
  assert(frames[0][1]>0 && frames[33][1]>0 && frames[33][1]<frames[32][1]);
  assert(turned>33 && frames[turned-1][0]>frames[32][0]);
  return {frames,delay:turned-32};
}

function switchPlayer(brain) {
  const prev=start(brain,3,'holiday','team');
  // 先让下一位真实运行电脑决策，再按 A 切人。沿用 main.js 的同帧重新取样顺序。
  for (let i=0;i<6;i++) tick(3,{3:I.read3(false,false)});
  const next=G.players[4], vx=next.vx, vy=next.vy, x=vx>0?-.6:.6;
  pad.axes[0]=x;
  for (const b of [0,6,7]) pad.buttons[b].pressed=true;
  const first=I.read3(false,false);
  assert(first.a3 && T3.switchDefense(first.k3.A));
  I.rearm3();
  const p=T.control.p, cmd=I.read3(false,false);
  assert(prev.ctrl==='cpu' && p===next && p.ctrl==='p1' && !cmd.k3.A);
  assert.deepEqual([p.vx,p.vy],[vx,vy],'切人不能清掉当前的物理速度');
  assert.deepEqual(tick(p.id,{[p.id]:cmd}),{mx:x,my:0,sprint:true,a3:false});
  assert((p.vx-vx)*x>0,'接管首帧就应向当前摇杆施力');
  for (const b of [0,6,7]) pad.buttons[b].pressed=false;
  pad.axes[0]=0; T3.switchDefense(false);
  assert.deepEqual(tick(p.id,{[p.id]:I.read3(false,false)}),{mx:0,my:0,sprint:false,a3:false});
  pad.buttons[6].pressed=true;
  assert(tick(p.id,{[p.id]:I.read3(false,false)}).a3 && p.stance);
  pad.buttons[6].pressed=false;
}

module.exports={start,tick,A,T,G,game,dt};
if (require.main !== module) return;
for (const brain of [false,true]) {
  let count=0;
  for (const id of [3,4,1]) { // 主防、弱侧、进攻无球
    for (const arch of ['holiday','shaq','jgreen','clingan']) {
      const tape=play(brain,id,arch);
      play(brain,id,arch,tape);
      count+=tape.length;
    }
  }
  const quick=reverse(brain,'holiday','pad'), big=reverse(brain,'shaq','pad');
  assert.deepEqual(quick,reverse(brain,'holiday','keyboard'));
  assert.deepEqual(quick,reverse(brain,'holiday','cpu'));
  assert.deepEqual(big,reverse(brain,'shaq','cpu'));
  assert(big.delay>quick.delay,'同一冲刺和反向操作应体现制动差异');
  switchPlayer(brain);
  console.log('PASS', {brain,matchedFrames:count,reverseFrames:[quick.delay,big.delay]});
}
