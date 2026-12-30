// 经理人 12-26 18:41。手递手前一帧和分球前一帧，回填录像中六人的运动状态。
// 防守指派、战术和随机种子未存，重建魔术师领防、奥尼尔上提。最后一次定位后让比赛自然结算。
const assert = require('node:assert/strict');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
const tick=()=>T3.tick(1/60,{});
const receive=[
  [3.774, 5.487, -3.723, -2.471, 3.823, 96.947],
  [-6.927, 11.916, 0, 0, 2.291, 97.701],
  [3.327, 6.15, 0, 0, -0.117, 97.905],
  [4.072, 7.005, -1.73, -4.723, 4.361, 97.835],
  [-5.451, 11.866, 1.917, -2.528, -0.77, 98.012],
  [2.622, 7.499, -0.457, 0.814, -7.372, 97.601]
], pressure=[
  [2.751, 4.925, 0, 0, 1.929, 97.584],
  [-5.706, 8.572, 1.736, -4.758, 5.062, 97.632],
  [2.788, 6.6, -1.624, 5.963, 1.784, 95.389],
  [3.752, 6.4, -2.031, -2.008, 4.106, 96.628],
  [-5.232, 10.13, 1.566, -4.451, -1.232, 97.954],
  [2.253, 5.61, 1.769, -2.946, -7.225, 97.534]
];

function replay({who='jerome', mirror=1, mark='trap', shotClock=17,probe}={}) {
  T3.stop(); m.cancel(); m.plan({core:2,attack:'pick',defense:'auto'});
  const {config,bench}=m.begin(); game.seed(seed=101);
  const slots=[who,'jbrown',probe?.roller || 'wilt','magicjohnson','jordan','shaq'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[3,2],shotClock,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players, h=M[0], s=M[2];
  function place(pos) {
    M.forEach((p,j)=>{
      const [x,y,vx,vy,face,stam]=pos[j];
      Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null});
    });
  }
  place(receive);
  for (const p of M) p.hasBall=false;
  Object.assign(G.ball,{x:s.x,y:s.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(s); G.needClear=false;
  Object.assign(s,{gather:false,dribDead:false,gotT:G.time-0.52,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  const marks=new Map([0,1,2].map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:s.gotT,defTeam:1,nextPass:G.time+.25,nextPick:G.time+3,cover:null,swap:null});
  const point=A.catchPt(h);
  s.hasBall=false; Object.assign(G.ball,point,{holder:-1,state:'pass'});
  T.pass={from:s,to:h,kind:'chest',fromSpot:{x:s.x,y:s.y},route:{spot:{x:h.x,y:h.y},exchange:true,handoff:-mirror},
    error:0,t:.22,duration:.22,faced:true,miss:0,ext:{...point,t:0,T:1/60}};
  tick();
  assert(h.hasBall);
  const stats={};
  for(let i=0;i<38;i++) {
    tick();
    if (h.action?.type==='shot' || !h.hasBall) return {early:h.action?.type || T.pass?.kind};
  }
  assert.equal(T.pick?.phase,'roll');
  place(pressure);
  if (mark==='open') Object.assign(M[4],{x:-6.1,y:12,vx:0,vy:0,speed:0});
  if (mark==='still' || mark==='closing') {
    const vy = mark==='still' ? 0 : -4.4;
    Object.assign(M[4],{y:10.2,vx:0,vy,speed:Math.abs(vy)});
  }
  if (mark==='drop') Object.assign(M[5],{x:0,y:10.9,vx:0,vy:0,speed:0});
  // 三条线路都打开，只更换传球手、接球人或指定的一个传球属性。
  // 随机种子在摆好站位后才变，避免改变之前的掩护、战术选择和防守指派。
  if (probe) {
    const put = (p,x,y,vx=0,vy=0) => Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy)});
    put(h,0,6.8); put(s,1.8,9.4,-1.9,4);
    put(M[3],-1.4,7.6); put(M[5],4.5,10.2);
    if (probe.change) Object.assign(h.tendency,probe.change);
    game.seed(seed=probe.seed);
  }
  const start=h.x;
  T.decisionTest=d=>{ if (d.player===0 && !stats.first) stats.first=d.reason; };
  for(let i=0;i<155;i++) {
    tick();
    if (T.pass?.from===h && !stats.pass) {
      stats.at=i; stats.across=(h.x-start)*mirror;
      stats.pass=T.pass.kind; stats.to=T.pass.to.id;
    }
    if (M[1].hasBall || s.hasBall) stats.catch ??= G.ball.holder;
    if (s.action?.type === 'dunk' || s.action?.type === 'layup') stats.finish=s.action.type;
    if (G.phase!=='live' || probe && stats.catch!=null) break;
  }
  T.decisionTest=null;
  return stats;
}
const base = replay(), mirror = replay({mirror:-1}), nash = replay({who:'nash'});
for (const r of [base,mirror,nash]) {
  assert(r.at > 0 && r.to === 2 && r.catch === 2 && r.finish, JSON.stringify(r));
}
assert(base.across > 0.8 && mirror.across > 0.8, '杰罗姆先挪出角度');
assert(nash.at < base.at && nash.across < 0.3, '纳什可以更早给球');
const open = replay({mark:'open'}), drop = replay({mark:'drop'});
assert(open.at === 0 && open.to === 1 && open.catch === 1, '侧翼真空位要及时传');
assert(drop.first && drop.to !== 2, '内线沉退不可硬塞');
const still = replay({mark:'still'}), closing = replay({mark:'closing'});
assert(still.at === 0 && still.to === 1 && still.catch === 1,'包夹下仍能安全解围');
assert(closing.at > 0 && closing.to === 2 && closing.catch === 2,'防守人位置不变，扑向线路时改读顺下');
console.log('PASS 手递手后包夹、镜像、换控卫、侧翼放空和内线沉退', {base,mirror,nash,open,drop});

// 统计实际发起且接稳的传球，避免只检验候选分值。明确机会仍有差异，不能按全队固定轮次抛球。
function mix(who,change,roller) {
  const types = {alley:0,bounce:0,chest:0};
  for (let i=0;i<64;i++) {
    const r = replay({who,probe:{change,roller,seed:101+1000002*i}});
    assert(r.to===2 && r.catch===2 && r.pass in types, JSON.stringify({who,i,r}));
    types[r.pass]++;
  }
  assert(types.bounce>0,who+' 近身顺下保留击地');
  return types.alley;
}
const lob = {nash:mix('nash'),jerome:mix('jerome'),herro:mix('herro'),carter:mix('carter'),
  accuracy:mix('jerome',{accuracy:.53}), vision:mix('jerome',{vision:.5}),
  iq:mix('jerome',{passIQ:.55}), pass:mix('jerome',{pass:.3}), duren:mix('jerome',null,'duren')};
assert(lob.nash>lob.jerome && lob.jerome>lob.herro && lob.herro>lob.carter && lob.carter>0,JSON.stringify(lob));
for (const strong of [lob.nash,lob.jerome]) assert(strong/64>=.60 && strong/64<=.70,JSON.stringify(lob));
assert(lob.carter/64<=.30,JSON.stringify(lob));
for (const key of ['accuracy','vision','iq','pass','duren']) assert(lob[key]<lob.jerome,JSON.stringify(lob));
console.log('PASS 同站位每组 64 次，实际空接次数',lob);

// 同一机会关闭自主顺下空接，强传手应改走地面线路。
PH.TUNE.set('l1_t3AlleyRoll',0);
const low = replay({who:'nash',probe:{seed:101}});
assert(low.to===2 && low.catch===2 && low.pass==='bounce',JSON.stringify(low));
PH.TUNE.reset('l1_t3AlleyRoll');

// 可追加 --profile C1.json。防守人的移动时机随配置改变，球刚过肩的低段仍须检查。
const profile = process.argv.indexOf('--profile');
if (profile>=0) {
  PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[profile+1],'utf8')));
  const trap = replay({who:'nash'}), wing = replay({who:'nash',mark:'open'});
  assert(trap.at>0 && trap.to===2 && trap.catch===2 && trap.finish,JSON.stringify(trap));
  assert(wing.to===1 && wing.catch===1,JSON.stringify(wing));
  console.log('PASS 指定配置下的贴身包夹与侧翼空位',{trap,wing});
}
