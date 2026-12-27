// node qa/brain-roll-pass.cjs [--profile file]
// 录像中的四个接应点。只还原可见站位、速度、朝向、体力和刚接球状态。
// 30Hz 录像不含随机数和完整视线历史，测相同情境的决策及实际接球，不倒推原始掷数。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./brain-teamwork.cjs');
const {game, T3} = PH, {G} = game, {T} = T3;
const tape = {
  5266: [[-6.653,8.92,-2.594,4.576,1.769,71.083],[4.063,8.94,-5.019,4.888,-10.217,81.621],
    [-3.466,6.328,-2.104,1.85,2.664,85.986],[-3.982,9.046,-3.751,1.425,9.472,86.194],
    [3.41,7.999,-.36,.739,-3.501,87.448],[-2.743,7.197,-2.459,-.74,-15.416,87.952]],
  5685: [[-4.809,6.295,.242,.022,1.225,86.498],[2.005,10.096,-.511,5.377,1.705,81.793],
    [-6.334,10.474,-.38,.907,-1.181,76.134],[-3.862,7.361,-.113,.031,-2.297,86.241],
    [1.197,10.422,-1.526,5.728,-4.449,86.48],[-5.521,10.601,.65,.331,3.32,78.631]],
  6196: [[-3.793,8.098,0,0,1.299,85.258],[3.664,11.17,-6.833,1.544,15.493,77.864],
    [-5.898,11.911,-.491,-.029,-1.068,83.848],[-2.076,10.046,-.797,-.814,10.273,84.991],
    [2.108,11.483,-6.352,2.68,9.144,84.152],[-4.701,12.015,.363,.031,-3.054,57.538]],
  7040: [[-5.138,10.64,.064,.1,.338,65.182],[2.86,10.455,-5.661,4.308,2.49,78.439],
    [-5.486,7.839,0,0,1.033,81.888],[-3.612,11.082,0,0,-2.858,76.083],
    [2.149,10.889,-5.548,4.313,-3.802,81.112],[-4.338,10.655,.06,-3.766,-7.852,73.673]]
};
function replay(frame, side, free=false, wing='kuminga'){
  const at=tape[frame].map(row=>row.slice());
  if(free) at[4].splice(0,4,5.8,6.5,0,0);
  const keys=['ajay',wing,'porzingis','mccollum','daniels','ejiofor'];
  const tick=T3.tick;
  let n=0, read, apex=0;
  T3.tick=function(...args){
    if(!n) for(const p of G.players){
      const [,,,,face,stam]=at[p.id];
      p.face=side===1?face:Math.PI-face;
      p.stam=stam;
      if(!p.id&&(frame===5685||frame===6196))
        Object.assign(p,{passCatchT:G.time,catchDribbled:false,gaUsed:false});
    }
    const r=tick.apply(this,args);
    if(!n++){
      const opt=T.brain.last[0].options.find(q=>q.pass==='alley'&&q.to===1);
      if(opt) read={blocked:opt.blocked,space:opt.receiveSpace,aim:opt.target};
    }
    if(T.pass?.kind==='alley'&&T.pass.from.id===0&&T.pass.to.id===1)
      apex=Math.max(apex,G.ball.z);
    return r;
  };
  try{
    const r=stage({at,side,keys,seed0:8921});
    return {frame,side,wing,free,read,apex,first:r.passes[0],action:r.actions[0]};
  }finally{T3.tick=tick}
}
function screen(side,exchange){
  const keys=exchange?['kuminga','ajay','markkanen','nurkic','kgeorge','jjj']:
    ['haliburton','klay','kuminga','kgeorge','strus','nurkic'];
  const at=exchange?[[0,6],[-3.6,6.35],[5.8,8.6],[.32,7.3],[-2.85,6.85],[5,9.1]]:
    [[0,4.65],[-6.8,9],[3,9],[0,6.6],[-6.1,10.9],[2.3,10.9]];
  const r=stage({side,keys,at,attack:exchange?'auto':'pick',seed0:6051});
  const hit=r.hits.find(e=>e.exchange===exchange&&!e.off&&e.roll>.8);
  const feed=hit&&r.passes.find(p=>p.from===hit.h&&p.to===hit.s&&p.f>hit.f&&p.f-hit.f<90);
  return {side,exchange,first:r.passes[0],hit,feed,action:r.actions[0]};
}
const held=[],open=[],weak=[],rolls=[],crossings=[];
for(const side of [-1,1]){
  for(const f of [5266,5685,6196,7040]){
    held.push(replay(f,side));
    open.push(replay(f,side,true));
  }
  weak.push(replay(6196,side,true,'strus'));
  for(const ex of [false,true])rolls.push(screen(side,ex));
  crossings.push({crash:crossing(side,false),clear:crossing(side,true)});
}
console.log(JSON.stringify({held,open,weak,rolls,crossings},null,2));
const caught=p=>p?.catch>p?.f;
const clean=r=>r.first?.from===0&&r.first.to===1&&r.first.type==='alley'&&caught(r.first)&&r.apex>2.6;
for(const r of held){
  if(r.frame===5266)assert(clean(r),'已甩开身后追防，须保留真空接并接稳');
  else{
    assert(r.read?.blocked,'篮侧防守人仍占着起跳点，应在出手前识别');
    assert(!r.first||r.first.f>=12||r.first.to!==1,'不能把危险空接换成贴防下的低平硬塞');
  }
}
assert(open.every(clean),'同一切入移开防守，空接需实际越过低段并接稳');
assert(weak.every(r=>r.read?.blocked&&r.first?.type!=='alley'),'同位置换成不同终结者，不能一律送空接');
for(const r of rolls){
  assert(r.hit&&r.feed?.type==='alley'&&caught(r.feed),'实撞、顺下、空接必须发生在同一次配合中');
  if(r.exchange)assert(r.first.ex&&r.first.catch<r.hit.f,'先接稳手递手再借掩护');
}

// 约基奇短传马尔卡宁，取自挡拆回合第 120 帧传球前。保持六人站位不动，只改变努尔基奇的速度。
function crossing(side,away) {
  const at=[
    [4.701,8.127,2.608,2.967,1.495,78.813],[-5.907,9,1.644,-4.531,-1.223,87.796],
    [3.527,9.287,-5.641,3.088,2.529,81.784],[2.074,8.178,-1.43,2.764,1.444,42.903],
    [-5.846,11.446,.491,-3.478,-6.246,99.815],[2.635,8.748,2.153,2.614,-.29,99.812]
  ];
  if(away)at[5].splice(2,2,-3,-3);
  const keys=['jokic','klay','markkanen','kgeorge','strus','nurkic'];
  const tick=T3.tick;
  let f=0,stun=0,read;
  T3.tick=function(...args){
    if(!f)for(const p of G.players){
      p.face=side===1?at[p.id][4]:Math.PI-at[p.id][4];
      p.stam=at[p.id][5];
    }
    const r=tick.apply(this,args);
    if(!f)read=T.brain.last[0].options.find(x=>x.to===2&&x.pass==='alley');
    if(f++<10)stun=Math.max(stun,G.players[2].stun);
    return r;
  };
  try{
    const r=stage({side,keys,at,seed0:6051});
    return {side,away,stun,blocked:read?.blocked,first:r.passes[0],attempt:G.stats[2].fga};
  } finally {T3.tick=tick;}
}
for(const {crash,clear} of crossings){
  assert(crash.stun>0&&crash.blocked&&(!crash.first||crash.first.f>=10||crash.first.to!==2),
    '交叉碰撞会使马尔卡宁起跳受阻，不能向他硬塞');
  assert(!clear.stun&&!clear.blocked&&clear.first?.to===2&&clear.first.type==='alley'&&caught(clear.first)&&clear.attempt,
    '同一站位防守人让路时，短空接须接稳并真实出手');
}

// 同速跟随的长人能提前占住起跳点。只换同一站位的防守者，或只把他的速度改成远离落点。
function parallel(side, arch, leaving=false) {
  const at=[
    [-1.967,5.422,-4.201,5.298,2.354,81.651],
    [-5.59,7.881,1.404,-0.898,-0.681,89.534],
    [4.557,9.983,-6.577,1.514,2.867,86.499],
    [-0.743,7.399,-2.407,2.424,-2.081,89.132],
    [-5.557,9.153,2.372,-4.371,-1.074,89.211],
    [4.498,10.992,-6.361,1.588,-3.386,86.312]
  ];
  if(leaving) at[5].splice(2,2,-at[2][2],-at[2][3]);
  const keys=['daniels','mccollum','ejiofor','kuminga','ajay',arch];
  const tick=T3.tick;
  let n=0, blocked;
  T3.tick=function(...args){
    if(!n) for(const p of G.players){
      const row=at[p.id];
      p.face=side===1?row[4]:Math.PI-row[4];
      p.stam=row[5];
    }
    const r=tick.apply(this,args);
    if(!n++) blocked=T.brain.last[0].options.find(q=>q.pass==='alley'&&q.to===2)?.blocked;
    return r;
  };
  try{
    const r=stage({side,keys,at,seed0:93802361});
    return {side,arch,leaving,blocked,first:r.passes[0]};
  } finally {T3.tick=tick;}
}
for(const side of [-1,1]){
  const big=parallel(side,'porzingis'), small=parallel(side,'nash'), away=parallel(side,'porzingis',true);
  console.log({big,small,away});
  assert(big.blocked&&(!big.first||big.first.f>0||big.first.type!=='alley'),'跟跑的护筐人可以先到起跳点，不能抢传空接');
  for(const r of [small,away]) assert(!r.blocked&&r.first?.to===2&&r.first.type==='alley'&&caught(r.first),
    '失去护筐高度或横移离开后，空接必须实际接到');
}
