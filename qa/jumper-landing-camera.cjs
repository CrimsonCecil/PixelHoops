// node qa/jumper-landing-camera.cjs
// 真实 5V5 出手。转播、2K 转镜和换边只应旋转整副骨架，不能改变脚印、步幅或髋高。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { load } = require('./replay-record.cjs');

function fixture() {
  const read = fs.readFileSync;
  try {
    // 只在测试 VM 内暴露现有转换。2K 机位跑完实际的角度计算，取出 wpk 后跳过画布绘制。
    fs.readFileSync = function(file, ...args) {
      const source = read.call(this, file, ...args);
      if (path.basename(file) === 'team5.js')
        return source.replace('PH.T5 = {', 'PH.T5 = { qaFlip: flipAll,');
      if (path.basename(file) === 'render5.js') {
        const proxy = /const wpk = \(p\) => \{[\s\S]*?\n    \};/;
        assert.match(source, proxy, '未找到 2K 镜头的球员坐标转换');
        return source.replace(proxy, '$&\n    return wpk;')
          .replace('PH.render5 = {', 'PH.render5 = { qaBroadcast: wp, qa2k: render2k,');
      }
      return source;
    };
    return load(null, () => .36, true);
  } finally { fs.readFileSync = read; }
}

const P = fixture(), { game, T5, render5 } = P, { G, t5: A } = game;
const joints = ['pelvis','chest','head','hipL','hipR','kneeL','kneeR','footL','footR','toeL','toeR','handL','handR'];
const dt = 1/60;
let frames = 0, views = 0, worst = 0;

function check(rig, q, angle, label) {
  const view = P.dishRig(q), c = Math.cos(angle), s = Math.sin(angle);
  for (const name of joints) {
    const [x,y,z] = rig[name], [u,v,h] = view[name];
    const error = Math.hypot(u-(x*c-y*s), v-(x*s+y*c), h-z);
    assert(error < 1e-6, label+' '+name+' 偏差 '+(error*1000).toFixed(3)+' mm');
    worst = Math.max(worst, error);
  }
  views++;
}

function cameras(p, label) {
  const rig = P.dishRig(p);
  for (const d of [-1,1]) {
    check(rig, render5.qaBroadcast(p,d), -d*Math.PI/2, label+' 转播 '+d);
    for (const phi of [0,.7,Math.PI]) {
      const camera = { ...T5.T, phase:'live', tipAt:null, dir:[d,d], c2:{phi} };
      const project = render5.qa2k(camera,dt);
      check(rig, project(p), (d<0 ? Math.PI : 0)-phi, label+' 2K '+d+'/'+phi);
    }
  }
  return rig;
}

function trial(kind, lx, ly, sprint=false) {
  const label = kind+'/'+lx+'/'+ly+(sprint ? '/冲刺' : '');
  let input = {}, shot, recorded;
  T5.stop();
  game.seed(7);
  P.input.read5 = () => input;
  P.TAPE.record = (_, frame) => { recorded = frame.p[0]; };
  T5.start({home:'GSW',away:'BOS',human:0});
  const p = G.players[0];
  T5.setCtl(p,'manual');
  Object.assign(T5.T, {phase:'live',gclock:220,sclock:20,q:4});
  Object.assign(G, {phase:'live',off:0,needClear:false,time:5,shotClock:20,chk:null,intro:null,tips:null});
  for (const q of G.players) Object.assign(q, {
    x:q.id%2 ? 6 : -6, y:1+q.id*1.12, z:0, vz:0, vx:0, vy:0, speed:0,
    stun:q===p ? 0 : 30, cd:0, action:null, post:false, hasBall:q===p, gather:false
  });
  Object.assign(p, {x:0,y:P.render.HOOP.y-6,face:Math.PI/2,hand:p.arch.lefty ? -1 : 1});
  const forward = kind==='pullup';
  if (sprint) Object.assign(p,{x:-lx*2.1,y:P.render.HOOP.y-(forward ? 9.7 : ly<0 ? 4.3 : 6.4)});
  Object.assign(G.ball, A.catchPt(p), {holder:p.id,state:'held',dead:false,cT:0,lastTouch:p.id});
  if (sprint) {
    // 急停在出手时松杆，横漂和后仰则在起手时保留原方向。
    input={lx,ly:forward ? 1 : ly,rx:0,ry:0,RT:true};
    for (let i=0; i<30; i++) T5.tick(dt);
  }
  let count = 0, flipped = false;
  for (let i=0; i<120; i++) {
    input = {lx:shot ? 0 : lx, ly:shot ? 0 : ly, rx:0, ry:0, X:!shot || shot.t+dt<shot.ideal};
    T5.tick(dt);
    if (!shot && p.action?.type==='shot') shot=p.action;
    const land = p.pose.shotLand;
    if (!land) {
      if (count) break;
      continue;
    }
    if (!count) {
      assert(shot?.released && shot.v===kind, label+' 未打出目标投篮');
      if (lx || ly) assert(land.dx*lx+land.dy*ly>.08, label+' 缺少实际方向步幅');
      if (sprint) assert(['step','stride'].includes(land.follow) && Math.hypot(land.dx,land.dy)>.38,
        label+' 未触发大步收势');
    }
    count++; frames++;
    const rig = cameras(p,label+' 帧'+i);
    // 收步最明显时换边并转回，检查真实回放快照未被原地改写。
    if (!flipped && p.pose.shotPhase>1.38) {
      assert(recorded?.pose.shotLand, label+' 缺少换边前录像');
      const saved = JSON.stringify(recorded.pose.shotLand);
      const carry=p.followOffset && {...p.followOffset};
      if (sprint) assert(carry && Math.hypot(carry.x,carry.y)>.15,label+' 缺少真实收步距离');
      T5.qaFlip();
      if (carry) assert.deepEqual({...p.followOffset},{...carry,x:-carry.x,y:-carry.y},label+' 换边争板方向未转换');
      check(rig,p,Math.PI,label+' 换边');
      cameras(p,label+' 换边后');
      assert.equal(JSON.stringify(recorded.pose.shotLand),saved,label+' 换边改写了旧录像');
      const replay = Object.assign(Object.create(p),recorded,{action:null,ghosts:null});
      check(rig,replay,0,label+' 回放');
      T5.qaFlip();
      if (carry) assert.deepEqual({...p.followOffset},carry,label+' 换回后争板位置不一致');
      check(rig,p,0,label+' 换回');
      flipped = true;
    }
  }
  assert(flipped && count>=20 && !p.pose.shotLand,label+' 未完成收步与换边');
}

for (const args of [['set',0,0],['drift',1,0],['drift',-1,0],['fade',0,-1]]) trial(...args);
for (const args of [['pullup',0,0],['drift',1,0],['drift',-1,0],['fade',0,-1]]) trial(...args,true);
console.log('PASS 5V5 定点、双向横漂、后仰及冲刺四向 | '+frames+' 帧，'+views+' 次机位、换边与录像检查，最大偏差 '+(worst*1000).toFixed(4)+' mm');

// 机位球员通过原型链借用真实球员。屈肘和挥臂都必须在这个代理上保持原骨长和世界方向。
{
  const p=G.players[3], draw=P.render.displayRig;
  Object.assign(p,{anim:'block',action:{type:'block'},hasBall:false,z:1,face:.4,stun:0});
  Object.assign(p.pose,{aRp:2.8,aRe:.18,aRq:.16,blockLoad:.85});
  function verify(q,angle){
    const k=draw(p),r=draw(q),c=Math.cos(angle),s=Math.sin(angle);
    for(const j of ['elR','handR','fgR']){
      const [x,y,z]=k[j],[u,v,h]=r[j];
      assert(Math.hypot(u-x*c+y*s,v-x*s-y*c,h-z)<1e-6,j+' 盖帽换机位');
    }
  }
  for(const stage of ['load','hit']){
    if(stage==='hit'){
      delete p.pose.blockLoad;
      p.pose.blockSweep={side:'R',kind:'spike',dir:[.8,-.6,0],power:.95,t:.12,upper:[0,.2,.3],lower:[0,.2,.3],fingers:[0,.08,.1]};
    }
    for (const d of [-1,1]) {
      verify(render5.qaBroadcast(p,d),-d*Math.PI/2);
      for(const phi of [0,.7,Math.PI]){
        const project=render5.qa2k({...T5.T,phase:'live',tipAt:null,dir:[d,d],c2:{phi}},dt);
        verify(project(p),(d<0?Math.PI:0)-phi);
      }
    }
  }
  const prev=p.pose.blockSweep,frame=JSON.stringify(prev),hand=draw(p).handR;
  T5.qaFlip();
  assert.equal(JSON.stringify(prev),frame);
  const next=draw(p).handR;
  assert(Math.hypot(hand[0]+next[0],hand[1]+next[1],hand[2]-next[2])<1e-6);
  console.log('PASS 5V5 封盖蓄势、重扣、机位旋转和换边');
}
