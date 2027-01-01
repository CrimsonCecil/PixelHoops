// node qa/brain-arc-side.cjs [--profile C1.json] [--form player-form.json]
// #711 经理人 AI，种子 8097 第 7418 帧。保留空间、速度、朝向和持球时间。
// 固定站位对照，双方从可决策状态重开，不延续领防之前的掏球动作和两队的观察记忆。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const form=process.argv.indexOf('--form');
if (form>=0) require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const {game,T3}=PH,{G}=game,{T}=T3;

// x,y,vx,vy,face,stam,yaw,neckYaw。换人只改阵容，不改任何能力或倾向。
const arc=[
  [4.98925, 7.16824, 2.86233, 5.15647, 1.36467, 87.58745, -0.35161, -1.04873],
  [-0.04649, 5.76708, -1.60445, -0.05991, 4.64933, 87.70733, 0, 1.36],
  [-4.99785, 8.21662, 4.65617, 5.23436, 7.12636, 86.15179, 0, -0.75023],
  [3.59131, 6.57347, 0.96925, 0.80297, 0.2659, 83.18268, 0.18342, -0.28385],
  [-1.2349, 7.95278, 0.09264, -0.45844, -3.49645, 86.93369, 0, 1.36],
  [0.35804, 6.60705, 0.43476, -0.02772, 6.08253, 91.22682, 0.0, -0.61303],
];
// #711 盲测，种子 154986 第 5000 帧。背后换手刚结束，领防失衡，补防正向侧翼移动。
const paint=[
  [-5.526028, 9.30603, 5.060473, 1.163909, 6.668915, 75.771929, -0.053442, -1.36],
  [-6.704319, 11.594606, -1.944021, -0.840343, -2.596586, 89.369858, 0, 0.804617],
  [5.290056, 7.617135, 1.83854, 1.412314, -11.91117, 93.892503, 0.0, 1.354838],
  [-6.636374, 9.793685, 0, 0, -8.437991, 84.243396, 0, 1.36],
  [4.246054, 8.263994, 2.705781, 2.89283, 0.818796, 93.836116, 0, -1.36],
  [-4.87002, 12.071141, 4.149129, -1.561344, 6.202716, 92.341344, 0.0, -0.755379],
];
function play(arch,dx=0,scene=arc){
  const inside=scene===paint;
  const keys=[arch,'y1985GSW_hshortpu01','y1971SFW_hlucasje01','haliburton','randle','sadams'];
  const at=scene.map(q=>q.slice(0,4));
  at[inside?5:3][0]+=dx;
  return stage({keys,at,seed0:inside?154986:8097,run(){
    const [h]=G.players;
    Object.assign(G,{score:inside?[13,6]:[9,9],shotClock:inside?18.75:20.75,lastShot:null});
    T.acquired=G.time-(inside ? .5:20/60);
    const end=G.time-(inside?0:.05);
    Object.assign(h,{gotT:T.acquired,lastMove:'behind',lastMv:inside?'behind':'btbx',lastMoveT:end,mvEndT:end,cd:inside ? .026127:0});
    if(inside) Object.assign(G.players[3],{stun:.187854,stunK:'daze'});
    G.players.forEach((p,i)=>{
      const [,,,,face,stam,yaw,neckYaw]=scene[i];
      Object.assign(p,{face,stam});
      Object.assign(p.pose,{yaw,neckYaw});
    });
    const result={arch,dx,moves:[]};
    for(let f=0;f<150;f++){
      T3.tick(1/60,{});
      const a=h.action;
      if (a?.type==='move'&&a.kind!==result.moves.at(-1)) result.moves.push(a.kind);
      if (a?.type==='shot') result.gather??=f;
      if (a?.type==='layup'||a?.type==='dunk') result.finish??=a.v;
      if (T.pass||!h.hasBall||G.lastShot) {
        const s=G.lastShot;
        Object.assign(result,{f,pass:T.pass?.to.id,shot:s?.name,contest:s?.contest,d:game.distHoop(h),three:G.stats[0].tpa,attempt:G.stats[0].fga});
        break;
      }
    }
    return result;
  }});
}

const on=play('curry'),sealed=play('curry',2),space=play('curry',-2),drive=play('jgreen'),rim=play('gobert');
const runner=play('curry',0,paint),roller=play('jgreen',0,paint);
console.log(JSON.stringify({on,sealed,space,drive,rim,runner,roller},null,2));
if(process.argv.includes('--observe')) process.exit(0);
assert(on.moves.length&&on.gather>0&&on.three===1&&on.contest<.5,'侧面防守失位，有横向空间，应先变向再出手三分');
assert(sealed.three===0&&sealed.d<6,'外肩被封且内侧空，须根据防守改走内侧');
assert(space.three===1&&space.gather===0&&space.contest<.5,'已放空时直接急停，不应先做多余运招');
assert(drive.three===0&&drive.d<6,'突破偏好者保留攻筐路径');
assert(rim.three===0&&rim.pass!=null,'无持球三分能力的内线不模仿外线强投');

// 不要求命中。比对真实离手动作、出手位置和干扰，避免把未释放的候选计为中投。
assert(runner.attempt===1&&runner.three===0&&runner.shot==='急停跳投'&&runner.d>4.35&&
  runner.contest<.5&&!runner.finish,'侧面有补防时应保留空隙急停，不再收进追防范围强抛');
assert(roller.d<4&&roller.three===0,'突破型球员仍能沿空侧突入再选择终结或传球');
