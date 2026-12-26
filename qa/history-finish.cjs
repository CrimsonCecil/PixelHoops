// node qa/history-finish.cjs  3V3 抛投从选择到出手。单防不临时改跳传，协防仍能分球。
const assert = require('node:assert/strict');
// 在 t3-paint 启动比赛前，按首页顺序装入历史卡及赛季版。
global.window = global;
for (const name of ['tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k',
  'history-data','history-skills','history-looks','history']) require('../js/' + name + '.js');
const { stage, tick, gm, G, T, A } = require('./t3-paint.cjs');

function trial(seed, key, help) {
  const p = stage(seed, 'replay', key), y = A.HOOP.y - 3.42;
  assert.equal(p.arch.key, key);
  assert.equal(A.finishTend(p).floater, PH.RX.finish.hparketo01.floater);
  function place(q,x,y,vx=0,vy=0) {
    Object.assign(q, {x,y,vx,vy,speed:Math.hypot(vx,vy),face:Math.atan2(vy,vx),z:0,vz:0,stun:0,action:null});
  }
  place(p,0,y,0,4.8);
  place(G.players[0],-6,7); place(G.players[3],-5.5,7.8);
  place(G.players[2],6,7); place(G.players[4],5.5,7.8);
  if (help) {
    place(G.players[5],.12,y+1.75,2.65,.9);
    place(G.players[4],-.75,y+1.53);
  } else place(G.players[5],0,y+2.35,0,.8);
  Object.assign(G.ball,{x:p.x+.3,y:p.y+.2});
  tick();
  if (p.action?.v !== 'floater') return;
  for (let i=0; i<90; i++) {
    tick();
    if (T.pass?.from === p) return 'pass';
    if (G.lastShot?.who === p.id) {
      assert(p.sk.n <= 1, '一次终结不能重复发动专属');
      assert(gm.distHoop(p) < 3.42, '跑动抛投应向篮筐推进');
      return G.lastShot.name;
    }
    if (!p.hasBall) break;
  }
  return 'lost';
}

for (const key of ['hparketo01','y2009SAS_hparketo01']) {
  const sample = help => Array.from({length:16}, (_,i) => trial(i,key,help)).filter(Boolean);
  const solo = sample(false), help = sample(true);
  assert(solo.length >= 8 && solo.every(v => v === '抛投'), key + ' 单防抛投 ' + solo);
  assert(help.includes('pass'), key + ' 面对协防应保留空中分球');
  console.log('PASS', key, '单防抛投', solo.length, '夹击分球', help.filter(v => v === 'pass').length);
}
