// node qa/brain-roll-window.cjs --profile C1.json
// 01-01 20:15 两个存档。按 30Hz 画面还原位置、速度、朝向、体力和失衡。
// 不指定传球或起跳，不能恢复原始视线历史和随机数。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G} = game, {T} = T3;
const rows = [];
const frames = {
  2660: [
    [3.256, 6.789, 0, 0, 2.093, 77.012, 0],
    [-5.365, 7.675, 0, 0, 0.352, 94.962, 0],
    [0.674, 9.002, -3.656, 5.208, 2.18, 90.081, 0],
    [0.448, 8.228, -2.019, 6.368, 1.853, 91.636, 0],
    [-4.072, 9.303, -1.994, -0.864, 3.497, 94.944, 0],
    [2.642, 7.766, -2.881, -0.663, -1.053, 80.243, 0.627]
  ],
  2671: [
    [5.322, 7.273, 3.927, 1.416, 1.587, 76.894, 0],
    [-4.008, 6.76, 5.953, -3.569, -0.548, 93.403, 0],
    [-0.823, 10.767, -5.203, 3.663, 2.443, 87.385, 0],
    [-0.097, 9.972, -1.423, 5.923, 1.807, 89.149, 0],
    [-3.833, 9.032, 4.06, 1.253, 6.67, 92.73, 0],
    [2.145, 7.652, 0, 0, 0.648, 80.243, 0.26]
  ],
  4492: [
    [2.184, 10.814, -6.945, -2.077, -2.839, 25.787, 0],
    [5.648, 7.911, -0.155, -0.166, -11.922, 89.337, 0],
    [-2.967, 11.622, 0.895, -0.023, -0.733, 89.09, 0],
    [4.976, 12.026, -4.561, 0.212, -3.188, 34.495, 0],
    [1.067, 11.915, 1.651, -1.741, -7.061, 89.316, 0],
    [3.826, 9.772, 2.445, 0.727, -12.277, 89.143, 0]
  ],
};
function trial(frame,side,variant='free') {
  const keys=['lillard','avdija','zubac','delarrea','y2015DAL_dirk','y1997DAL_hgatlich01'];
  const at=frames[frame].map(a=>a.slice());
  if (variant==='shoot') keys[2]='klay';
  if (variant==='guard') at[4].splice(0,4,Math.sign(at[2][0])*.87,11.72,0,0);
  return stage({keys,at,attack:'auto',side,seed0:721,run(){
    for (const p of G.players) {
      const [,,,,face,stam,stun]=at[p.id];
      Object.assign(p,{face:side===1?face:Math.PI-face,stam,stun});
    }
    const q=G.players[2], row={frame,side,variant};
    rows.push(row);
    for (let f=0;f<90;f++) {
      T3.tick(1/60,{});
      if (!f) {
        const read=T.brain.last[0].options.find(o=>o.to===2 && o.pass==='alley');
        row.open=!!read && !read.blocked;
        if (read) row.aim=game.distHoop(read.target);
        if (frame===2671) break;
      }
      const pass=T.pass;
      if (pass && row.sent==null) {
        Object.assign(row,{sent:f,kind:pass.kind,to:pass.to.id});
        if (variant!=='free') break;
      }
      if (q.action?.type==='alleyReach') row.jump??=f;
      if (q.hasBall && row.catch==null)
        Object.assign(row,{catch:f,depth:game.distHoop(q),height:q.z,air:!!q.action?.alley});
      if (G.lastShot) {
        const s=G.lastShot;
        Object.assign(row,{shot:f,who:s.who,name:s.name,made:s.made});
        break;
      }
    }
    return row;
  }});
}
for (const side of [1,-1]) {
  for (const frame of [2660,4492]) {
    const r=trial(frame,side);
    assert(r.kind==='alley' && r.to===2 && r.sent<r.jump && r.jump<r.catch,'有传球、起跳和接稳');
    assert(r.air && r.depth<1.95 && r.height>.45 && r.who===2 && r.name==='空接','接稳后直接出手，排除落地再起');
    for (const variant of ['shoot','guard']) {
      const other=trial(frame,side,variant);
      assert(other.kind!=='alley' || other.to!==2,'换射手或篮下已有防守，不强送');
    }
  }
  const cross=trial(2671,side);
  assert(cross.open && cross.aim<1.95,'高速横切时保留筐边空接候选，允许自己投');
}
console.log(JSON.stringify(rows));
