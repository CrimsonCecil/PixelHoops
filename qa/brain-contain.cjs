// node qa/brain-contain.cjs [--profile file] [--json]
// 从经理人真实洗球开始，跟到首次传球或投篮结算。控制组不指定对位、不重写坐标和球员属性。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {game,T3,manager:m} = PH, {G,t5:A} = game, {T} = T3, hoop = A.HOOP, dt = 1/60;

const dist = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
function opening(off,def,s) {
  T3.stop(); m.cancel(); game.seed(s);
  assert(m.plan({core:2,attack:'iso',defense:'auto',switchRule:'auto'}));
  const {config,bench} = m.begin();
  // 复现杜伦对卢尼的录像阵容。后卫组固定两侧站位，让自动对位始终由第三人领防。
  const wings = off==='duren' ? ['luka','reaves'] : ['reaves','ad'];
  const slots = ['hart','siakam',off,...wings,def].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,local:0,clock:24,target:21,brain:true,replay:false},bench);
  assert(T.brain && T.manager && G.phase==='check' && G.chk.o===2 && G.chk.d===5);
  for (let i=0;i<120 && G.phase==='check';i++) T3.tick(dt,{});
  const h=G.players[2], d=G.players[5];
  assert(G.phase==='live' && T3.holder()===h && d.opp===h && h.arch.key===off && d.arch.key===def);
  assert(Math.abs(h.x)<.01 && Math.abs(d.x)<.01 && d.y>h.y && G.players.every(p=>p.ctrl==='cpu'));
  const t0=G.time, stats=G.stats[h.id], lastShot=G.lastShot;
  const r={off,def,seed:s,moves:[],screen:false,early:false,abandon:false,pass:false,quick:false,drop:false};
  let prev=null, first=null, finish=null;
  for (let i=1;i<=300;i++) {
    T3.tick(dt,{});
    const t=G.time-t0, a=h.action;
    if (T.pass?.from===h) { r.pass=true; break; }
    if (!finish && h.hasBall) {
      const len=dist(h,hoop)||1, ux=(hoop.x-h.x)/len, uy=(hoop.y-h.y)/len;
      const ahead=p=>(p.x-h.x)*ux+(p.y-h.y)*uy;
      const side=p=>Math.abs((p.x-h.x)*uy-(p.y-h.y)*ux);
      r.screen ||= !!T.pick?.hit || !!d.scrHit;
      if (t<=1.15+1e-8 && !r.screen) {
        // 协防尚未到达时，不应让仍在正面追球的领防人提前回去找远端队友。
        const ready=G.players.some(p=>p.tm!==h.tm && p!==d && !p.off && !p.stun &&
          ahead(p)>.05 && dist(h,p)<1.9 && side(p)<1.2);
        if (!a && !d.stun && d.opp!==h && ahead(d)>=0 && dist(d,h)<2 && !ready) r.abandon=true;
        if (len<6.8 && ahead(d)<=-.25) r.early=true;
      }
      if (a && a!==prev) {
        first ||= a.type;
        if (a.type==='move' && !String(a.mv||h.lastMove).startsWith('uu')) r.moves.push(a.mv || h.lastMove);
        if (['dunk','layup','shot'].includes(a.type)) {
          finish=a.type;
          r.at=+t.toFixed(3); r.ahead=+ahead(d).toFixed(3); r.side=+side(d).toFixed(3);
          // 即使领防还在前方，偏在侧面任人无招绕行速扣也计入。
          r.quick=first==='dunk' && !r.screen && t<=1.50+1e-8;
          r.drop=first==='shot' && t<=.35+1e-8;
        }
      }
    }
    prev=a;
    if (G.phase!=='live' || !finish && !h.hasBall ||
        finish && G.ball.state!=='shot' && (stats.fga && !a ||
          G.lastShot!==lastShot && G.lastShot?.who===h.id && G.lastShot.made!=null)) break;
  }
  r.first=first; r.finish=finish; r.fga=stats.fga||0; r.fg=stats.fg||0; r.tpa=stats.tpa||0; r.dunk=stats.dunk||0;
  if (r.dunk) assert(r.fg>0 && G.score[0]>=2,'扣篮得分要与比赛计分一致');
  return r;
}
const rows=[],summary=[],problems=[];
function check(ok,reason) { if (!ok) problems.push(reason); }
function group(off,def,n) {
  const list=Array.from({length:n},(_,i)=>opening(off,def,73421+i*283));
  rows.push(...list);
  const count=f=>list.filter(f).length;
  const x={off,def,n,early:count(q=>q.early),abandon:count(q=>q.abandon),
    quick:count(q=>q.quick),quickMade:count(q=>q.quick&&q.dunk),moves:count(q=>q.moves.length),
    combos:count(q=>q.moves.length>=2),quickThree:count(q=>q.drop&&q.tpa),fg:count(q=>q.fg),
    fga:count(q=>q.fga),pass:count(q=>q.pass),active:count(q=>q.pass||q.fga||q.finish||q.moves.length)};
  summary.push(x);
  return x;
}
const bigs=['kevonlooney','bwallace'].map(d=>group('duren',d,12));
for (const b of bigs) {
  check(b.quick<=6,b.def+' 允许无运招直接起扣过多');
  check(b.quickMade<=4,b.def+' 允许无运招直接扣进过多');
  check(b.early<=5,b.def+' 被快速过肩过多');
  check(b.abandon<=3,b.def+' 过早放弃领防');
  check(b.active>=10,b.def+' 杜伦进攻停滞');
}
const total=(arr,key)=>arr.reduce((s,q)=>s+q[key],0);
check(total(bigs,'fg')>=1 && total(bigs,'fga')>=6,'杜伦仍须保留实际出手和得分');
const guards=['kevonlooney','white'].map(d=>group('kyrie',d,8));
const shooters=['kevonlooney','white'].map(d=>group('curry',d,8));
check(total(guards,'moves')>=12 && total(guards,'combos')>=5,'保留控卫实际变向和连续运招');
check(total(guards,'fg')>=1,'控卫保留得分');
check(total(shooters,'quickThree')>=10,'射手有空位时仍能迅速投出三分');
// 碰撞后临时重获领防，硬直中送出的跳封会在换人后才执行。
const originalStep=A.step;
try {
  A.step=function(inputs,...rest){
    for (const p of G.players) if (p.ctrl==='cpu' && p.tm!==G.off && p.stun>0)
      assert(!inputs[p.id].a1,'硬直期间不得预存防守跳封');
    return originalStep.call(this,inputs,...rest);
  };
  for (const seed of [139012,75402]) opening('duren','kevonlooney',seed);
} finally { A.step=originalStep; }
T3.stop();
if (process.argv.includes('--json')) console.log(JSON.stringify({summary,problems,rows},null,2));
else console.table(summary);
assert(!problems.length,problems.join(' / '));
if (!process.argv.includes('--json')) console.log('PASS 经理人领防、终结和持球风格，共 '+rows.length+' 个开局');
