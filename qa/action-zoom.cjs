// 比较同一机位在触点处的真实投影：力量旋钮表示尺寸比例，选人方向、基础镜头和比赛时序不应变化。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => 0.36);
const { stage, play } = require('./winning-dunk-slow.cjs');
const { game, TUNE:T, render:R } = PH, G=game.G;
if (process.argv[2]) T.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));

function ordinary(enabled) {
  T.set('t3_camImpactOn',+enabled);
  const {p,tick,tm}=stage(PH,'ordinary',7), start=G.score[tm], trace=[];
  let contact=-1;
  // 触筐前的动作时长可变。触筐后按推镜本身的最长生命周期验收。
  const life=Math.ceil(PH.CAM_IMPACT.maxTime*60);
  for(let i=0;i<(contact<0 ? 105 : contact+life+1);i++) {
    tick(i);
    const b=G.ball, hit=G.fx.actionZoom?.find(q=>q.kind==='Dunk');
    if(hit && contact<0) { contact=i; assert(G.score[tm]>start && G.stats[p.id].dunk===1,'触筐入账帧才给推镜'); }
    if(G.score[tm]===start) assert(!hit,'起跳与途中不预告结果');
    trace.push([G.time,G.shotClock,b.state,b.x,b.y,b.z,p.x,p.y,p.z,G.score[tm]]);
  }
  assert(contact>0 && !G.fx.actionZoom?.length,'推镜有明确的结束帧');
  return trace;
}
assert.deepEqual(ordinary(false),ordinary(true),'开关不改球路、动作、得分或走钟');
for (const sample of ['t3','unreachable','uncleared']) {
  play(PH,sample,7,({G})=>assert(!G.fx.actionZoom?.length,'绝杀、没够到筐和未出线不加动作缩放'));
}

const nearly=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const base={x:0,y:0,z:2,F:410,ox:0,oy:0,yaw:0,ca:1,sa:0,fy:1,fz:0,uy:0,uz:1};
const anchor={x:1,y:9,z:2.5,id:0}, ball={...anchor,wasShot:false,dead:false,state:'loose'};
Object.assign(G,{phase:'live',ball,hero:null,cz:null,intro:null,cutin:null,replay:null});G.vopt.close=true;
G.players.forEach((p,i)=>Object.assign(p,{off:i!==0,ring:i===0,x:1,y:9,z:0,h:2}));
function camera(hits) {
  Object.assign(R.cam,base); G.fx.actionZoom=hits;
  const a=R.proj(anchor.x,anchor.y,anchor.z), v=R.proj(-1.3,4,1), active=R.actionCamera(G), b=R.proj(anchor.x,anchor.y,anchor.z), w=R.proj(-1.3,4,1);
  const scale=b.s/a.s;
  nearly(a.x,b.x);nearly(a.y,b.y);nearly(w.x-b.x,(v.x-a.x)*scale);nearly(w.y-b.y,(v.y-a.y)*scale);
  nearly(R.cam.x,base.x);nearly(R.cam.y,base.y);nearly(R.cam.z,base.z);
  return {scale,active};
}
for(const [mode,prefix] of [['cpu','l1_'],['t3','t3_'],['t5','t5_']]) {
  G.mode=mode; T.set(prefix+'camImpactOn',1);T.set(prefix+'camDollyOn',0);T.set(prefix+'camImpactTime',0.4);
  for(const [kind,pct] of [['Dunk',10],['Block',14],['Steal',8]]) {
    const key=prefix+'camImpact'+kind, duration=0.4*PH.CAM_IMPACT.pace[kind], q={...anchor,kind,t:0};
    assert.equal(T.meta(key).home,'cam'); assert.equal(T.meta(key).v,pct,key+' 注册默认值');
    assert.equal(T.get(key),pct,key+' 启动实值');
    nearly(camera([q]).scale,1);
    q.t=duration*.24;nearly(camera([q]).scale,1+pct/100);
    const middle=camera([{...q,t:duration*.65}]).scale;assert(middle>1 && middle<1+pct/100);
    nearly(camera([{...q,t:duration}]).scale,1);
    T.set(key,0);nearly(camera([q]).scale,1);T.set(key,pct);
    T.set(prefix+'camImpactOn',0);nearly(camera([q]).scale,1);T.set(prefix+'camImpactOn',1);
    T.set(key,60); T.set(prefix+'camImpactPace',6);
    const close=camera([{...q,t:duration*6*.24}]).scale;
    assert(close>1.2 && close<1.6,'近景先保护脚下空间');
    base.y=-6; // 把相机移远，留出 60% 放大的空间。
    nearly(camera([{...q,t:duration*6*.24}]).scale,1.6);
    nearly(camera([{...q,t:duration*6}]).scale,1);
    base.y=0;
    T.reset(prefix+'camImpactPace'); T.reset(key);
  }
}
G.mode='t3';
const q={...anchor,kind:'Block',t:.4*.8*.24};
nearly(camera([q,{...q,kind:'Steal',t:.4*.6*.24}]).scale,1.14);
T.set('t3_camImpactBlock',20); nearly(T.get('l1_camImpactBlock'),14);nearly(T.get('t5_camImpactBlock'),14);
T.set('t3_camImpactTime',0.6);nearly(camera([{...q,t:.6*.8*.24}]).scale,1.20);
T.set('t3_camImpactTime',0.4);
for(const flag of ['intro','replay','cutin']) { G[flag]={};nearly(camera([q]).scale,1);G[flag]=null; }
G.hero={winCue:true};nearly(camera([q]).scale,1);G.hero=null;
Object.assign(ball,{x:-4.31,y:8,z:2});
const limited=camera([q]);const b=R.proj(ball.x,ball.y,ball.z);
assert(limited.scale<1.2 && b.x-b.s*R.BALL_R>=Math.min(R.W,R.H)*.025-1e-7,'不把边线的活球裁出去');
G.mode='cpu';G.cz={};nearly(camera([q]).scale,1);
console.log('PASS: 入筐与绝杀、三个模式独立强度和时长、边缘留球、同帧不叠加、触点与传球投影保持一致。');
