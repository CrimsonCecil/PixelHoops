// node qa/brain-first-option.cjs [--profile C1.json] [--form weekly.json] [--root dir]
// 只设战术和回合初态。第一拍比较投传突，随后看实际运招、移动、接稳和记账。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const arg = name => process.argv[process.argv.indexOf(name) + 1];
const root = process.argv.includes('--root') ? path.resolve(arg('--root')) : path.join(__dirname, '..');
const {stage,start} = require(path.join(root, 'qa/brain-teamwork.cjs'));
const {game, T3, manager} = PH, {G} = game, {T} = T3;
if (process.argv.includes('--form'))
  require(path.join(root, 'js/form.js')).apply(PH, JSON.parse(require('node:fs').readFileSync(arg('--form'), 'utf8')));

// 12 月 28 日普里查德一场，第 5337 帧。右侧运球，巴特勒刚传来，史密斯从身后追，约翰逊在收口。
// 录像没有保存视线、战术或随机种子。保留位置、速度、朝向、体力和来球，重新读防守。
const tape = [
  [4.367,9.873,-5.903,-.197,9.551,73.13], [3.448,6.188,-1.788,-1.25,-2.531,89.197],
  [-5.387,7.841,-.607,-.966,4.149,88.96], [5.274,10.667,-6.143,-2.401,-9.066,75.717],
  [3.341,8.352,-4.819,-.014,-9.422,84.871], [-1.744,10.685,6.633,2.529,6.647,83.456]
];
const lineup=['pritchard','butler','cardwell','drusmith','keshadjohnson','giannis'];
const dist = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
function trial({core=0, key='pritchard', side=1, seed0=721, scene='single', attack='auto'}={}) {
  const keys = [key,...lineup.slice(1)];
  // 同阵容弧顶接回球，巴特勒在弱侧还有一步多的空间。防守对照每次只移动一名防守人。
  const at = scene==='tape' ? tape :
    [[0,5.625],[-6,8.7],[5,9],[0,6.975],[-5.6,10.7],[4.4,10]];
  if (scene==='trap') at[4]=[1.25,6.625];
  if (scene==='drop') at[3]=[0,9.25];
  if (scene==='open') at[4]=[-2.6,10.8];
  return stage({keys,attack,side,seed0,at,run() {
    assert(manager.plan({...T.manager.plan,core}));
    assert.equal(T.manager.plan.core,core);
    const P=G.players,h=P[0],origin={x:h.x,y:h.y};
    // 分开检查刚接稳、已开始下球但第一拍尚未落地、运球已有一段时间。
    const replay=scene==='tape', fresh=scene==='fresh', from=P[replay ? 1 : 2];
    const time=G.time-(replay ? .8 : fresh ? 0 : .1);
    for (const p of P) {
      Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y});
      if (replay) {
        const [,,,,face,stam]=at[p.id];
        Object.assign(p,{face:side>0 ? face : Math.PI-face,stam});
      }
    }
    const fromSpot=replay ? {x:4.661*side,y:7.751} : {x:from.x,y:from.y};
    T.lastPass={from,to:h,at:time,kind:'chest',fromSpot};
    Object.assign(h,{gotT:time,passCatchT:time,catchT:time,gaCatch:time,catchHold:fresh,
      catchDribbled:replay,gaUsed:!fresh,gather:fresh,passQuality:.7});
    T.brain.reset();
    game.seed(seed0);
    const guards=()=>P.filter(p=>p.tm!==h.tm && !p.stun && !p.off && dist(p,h)<1.83).length;
    const r={core,key,side,seed0,scene,attack,guards:guards(),travel:0};
    for (let f=0;f<240 && G.phase==='live' && G.off===0;f++) {
      const a=h.action, pass=T.pass, held=h.hasBall, count=guards();
      T3.tick(1/60,{});
      if (!f) {
        const c=T.brain.last[h.id];
        r.first=c.route||c.kind;
        for (const o of c.options) if (!o.blocked && (o.kind==='pass'||o.kind==='handle'))
          r[o.kind]=Math.max(r[o.kind]??-Infinity,o.value);
      }
      if (held) r.travel=Math.max(r.travel,dist(h,origin));
      if (h.action!==a && h.action?.type==='move') r.move??={f,kind:h.action.kind};
      if (!pass && T.pass?.from===h) Object.assign(r,{sent:f,to:T.pass.to.id,pressure:count});
      if (pass?.from===h && T.pass!==pass) {
        r.caught=pass.to.hasBall && T.lastPass?.from===h && T.lastPass.to===pass.to;
        break;
      }
      // 投篮被犯规且未进，按引擎规则不会增加出手数。核实真实出手和哨声分别记账。
      if (G.lastShot?.who===h.id && h.action?.shootingFoul && !G.stats[h.id].fga) {
        assert.equal(G.ball.state,'shot');
        r.shot=G.lastShot.zone;
        for(let j=0;j<80 && G.phase==='live';j++) T3.tick(1/60,{});
        assert.equal(G.phase,'foul');
        assert.equal(G.stats[h.id].fga,0);
        r.fouled=true;
        break;
      }
      if (G.lastShot?.who===h.id && G.stats[h.id].fga) {
        r.shot=G.lastShot.zone;
        break;
      }
      if (!h.hasBall && !T.pass) break;
    }
    return r;
  }});
}
function immediate(r) {
  assert(r.first==='pass' && r.sent===0 && !r.move && r.to===1 && r.caught,
    '应直接送给巴特勒并接稳 '+JSON.stringify(r));
}
function creates(r) {
  assert(r.guards===1 && r.handle>r.pass && r.first==='handle' && r.move?.f===0 &&
    r.travel>1 && (r.shot || r.caught && r.sent>10), '单防下应实际运开，再按防守投传 '+JSON.stringify(r));
}
const paired=[];
for (const side of [1,-1]) {
  for (const seed0 of [83,721,3311,988]) {
    const auto=trial({side,seed0,core:-1}), named=trial({side,seed0});
    immediate(auto);
    assert(auto.pass>auto.handle,'均衡发起仍比较两种可行选择');
    creates(named);
    paired.push(named);
  }
  const fresh=trial({side,scene:'fresh'});
  immediate(trial({side,scene:'fresh',core:-1}));
  assert(fresh.first==='angle' && fresh.handle==null && fresh.move?.f>0 && fresh.move.f<10 &&
    fresh.travel>1 && (fresh.shot || fresh.caught),'接稳后先下球，合法窗口再做变向 '+JSON.stringify(fresh));
  immediate(trial({side,core:1}));
  immediate(trial({side,key:'strus'}));
  creates(trial({side,key:'holiday'}));
  immediate(trial({side,attack:'cut'}));
  immediate(trial({side,scene:'open'}));
  const drop=trial({side,scene:'drop'});
  assert(drop.first==='shot' && !drop.move && drop.shot==='three','领防沉退应直接出手三分 '+JSON.stringify(drop));
  const trap=trial({side,scene:'trap'}), balanced=trial({side,scene:'trap',core:-1});
  immediate(trap);
  immediate(balanced);
  assert(trap.guards===2 && trap.pressure===2 && trap.pass===balanced.pass,
    '真包夹时不能用主攻偏好压低解围收益 '+JSON.stringify(trap));
  const original=trial({side,scene:'tape',core:-1}), named=trial({side,scene:'tape'});
  immediate(original);
  assert(named.first==='angle' && named.travel>.25 && named.sent>0 && named.sent<15 &&
    named.caught && named.to===1,'侧翼尝试推进，收口后仍能回传 '+JSON.stringify(named));
  console.log('镜像',side,'录像站位回传帧',original.sent,named.sent,'包夹时接稳',trap.caught,'沉退出手',drop.shot);
}
const shots=paired.filter(r=>r.shot);
assert(shots.length>0,'点名后要能打到本人实际出手');
console.log('单防对照',paired.length,'均衡直接接稳',paired.length,'点名后实际运招',paired.length,
  '出手',shots.map(r=>r.shot),'再传接稳',paired.filter(r=>r.caught).length);

// 同一位球员实际洗球。临场点名不能等到下一次球权才生效，也不能挤掉明确叫挡。
function opening(seed,core,attack='auto') {
  start(lineup,attack,seed);
  assert(manager.plan({...T.manager.plan,core}));
  for(let f=0;f<150 && G.phase==='check';f++) T3.tick(1/60,{});
  const h=G.players[0], origin={x:h.x,y:h.y};
  assert(G.phase==='live' && T3.holder()===h && h.gather && !h.dribDead);
  const r={seed,core,attack};
  for(let f=0;f<30 && h.hasBall;f++) {
    T3.tick(1/60,{});
    const c=T.brain.last[0];
    r.first??=c.route||c.kind;
    if (h.action?.type==='move') r.move??=f;
    if (T.pass?.from===h) r.sent=f;
  }
  r.travel=dist(h,origin);
  return r;
}
// 保留四组录像对照，另覆盖不同叫挡节奏。要求出现实际运招且平衡和指定挡拆仍能借挡。
const starts=[83,721,3311,988,156,666,2094,3654].map(seed=>opening(seed,0));
const drive=starts.filter(r=>r.first==='angle' && r.move>0 && r.move<15 && r.travel>1 && r.sent==null);
assert(drive.length && starts.some(r=>r.first==='showPick'),'点名后仍能按回合选择单攻或借挡 '+JSON.stringify(starts));
for(const {seed} of drive) {
  assert.equal(opening(seed,-1).first,'showPick');
  assert.equal(opening(seed,0,'pick').first,'showPick');
}
console.log('实际洗球',starts.length,'主动起步后运招',drive.length,'自动叫挡',starts.filter(r=>r.first==='showPick').length);
