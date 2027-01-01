// node qa/brain-patience.cjs [--profile file] [--root dir]
// 经理人 3V3。只还原获得控制时的场上状态，随后由六名电脑球员完成这次进攻。
'use strict';
const assert = require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const root=path.resolve(opt('--root',path.join(__dirname,'..')));
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require(path.join(root,'js',name+'.js'));
const {manager:m}=PH;
if(opt('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(opt('--profile'),'utf8')));
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
// 浏览器中可取从此处到 module.exports 前的纯函数段，外层需传入 assert，并按上面的方法初始化 seed 与三人阵容。
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function trial({arch='robwilliams',def='kgeorge',depth=4.45,pace=4,x=0,y=1.45,spread=true,attack='auto',sd=721,clock=14}={}){
  const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3,H=A.HOOP;
  T3.stop();m.cancel();game.seed(seed=sd);
  const keys=[arch,'portis','strus',def,'jjj','nurkic'];
  assert(m.plan({core:-1,attack,defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,clock:24,target:21,brain:true,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  assert(T.brain&&T.manager);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  assert(G.players.every((p,i)=>p.arch.key===keys[i]));
  const P=G.players,h=P[0],line=H.y-depth,marks=new Map();
  // 两名接应人各有一人跟防。调整两翼的纵深，保留真实的弱侧补防和接应。
  const [wing,wy,mark,my]=spread?[6.1,6.3,5.55,6.9]:[5.6,9.1,5.12,9.6];
  const at=[[0,line],[-wing,wy],[wing,wy],[x,line+y],[-mark,my],[mark,my]];
  P.forEach((p,i)=>{
    const [x,y]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy:0,speed:0,stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,vy:pace,speed:pace});
  for(const p of P){
    const gaze=p===h?H:p.tm?p.opp:h;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(seed=sd);
  const r={arch,actions:[],passes:[],active:0,idle:0,advance:0,width:0,retreat:0};
  const baseline=G.lastShot;
  let current=0,closest=depth,initial=true;
  for(let f=1;f<=clock*60+150&&G.phase==='live'&&G.off===0;f++){
    const p=T3.holder(),px=p?.x,py=p?.y,acts=P.map(q=>q.action),pass=T.pass;
    T3.tick(1/60,{});
    current=p&&p.hasBall&&!p.action&&!p.stun&&Math.hypot(p.x-px,p.y-py)<.005?current+1:0;
    r.idle=Math.max(r.idle,current);
    if(initial&&p===h&&h.hasBall&&!['layup','dunk','shot'].includes(h.action?.type)){
      const d=dist(h,H);
      closest=Math.min(closest,d);
      r.retreat=Math.max(r.retreat,d-closest);
      r.advance=Math.max(r.advance,depth-d);
      r.width=Math.max(r.width,Math.abs(h.x));
      r.active+=Math.hypot(h.x-px,h.y-py)>.01;
    }else initial=false;
    if(T.pass&&T.pass!==pass)r.passes.push({f,from:T.pass.from.id,to:T.pass.to.id});
    if(pass&&pass!==T.pass&&pass.to.hasBall&&T.lastPass?.to===pass.to&&T.lastPass.from===pass.from)r.passes.at(-1).caught=f;
    for(const q of P)if(q.tm===0&&q.action&&q.action!==acts[q.id]){
      const a=q.action;
      r.actions.push({f,id:q.id,k:a.type,v:a.mv||a.v||a.V?.name});
    }
    if(G.lastShot&&G.lastShot!==baseline){
      if(!r.resolved){
        // 扣篮直接结算，不一定经历飞行态。记录触筐/出手结算时的实际最近防守人。
        r.resolved=f;
        const shooter=P[G.lastShot.who];
        const nearest=P.slice(3).sort((a,b)=>dist(a,shooter)-dist(b,shooter))[0];
        r.nearest={arch:nearest.arch.key,gap:dist(shooter,nearest),z:nearest.z};
      }
      if(G.ball.state==='shot')r.release??=f;
      else break;
    }
  }
  const s=G.lastShot!==baseline&&G.lastShot;
  if(s)Object.assign(r,{ft:G.ft?.id===s.who?G.ft.total:0,who:s.who,name:s.name,made:G.score[0]>2,blocked:s.blocked,contest:s.effectiveContest??s.contest,
    fga:G.stats[s.who].fga,completed:G.ball.state!=='shot'});
  if (s?.dropped) {
    assert.equal(s.reason,'空中对抗脱手');
    assert(G.ball.state==='loose' && !G.ball.wasShot && !s.blocked && !r.ft && !r.made);
    assert.equal(G.stats[s.who].tov,0,'未决定球权的脱手不能先记失误');
    assert.equal(r.fga,0,'脱手不能增加出手次数');
    r.dropped=true;
  }
  return r;
}
module.exports={trial};
if(require.main!==module)return;

// 固定站位、阵容和起步，另跑相邻种子。脱手与正常离手两支都须真实出现并核对记账。
const attacks=[721,722].map(sd=>trial({arch:'jgreen',sd}));
const lost=attacks.find(r=>r.dropped);
assert(lost && lost.resolved<300 && lost.idle<24 && lost.actions[0].k==='move' &&
  lost.actions.some(a=>a.k==='dunk') && lost.retreat<.5 && lost.width>1.5 && lost.who===0 && lost.contest<.4);
const rows={
  open:trial({x:-2.4,y:-1.8}),
  big:trial(),guard:attacks.find(r=>!r.dropped),
  give:trial({spread:false}),urgent:trial({clock:1.65}),
  free:trial({arch:'curry',depth:7.4,pace:0,y:4,attack:'iso',spread:false}),
  close:trial({arch:'curry',depth:7.4,pace:0,y:1.4,attack:'iso',spread:false}),
};
console.table(Object.fromEntries(Object.entries(rows).map(([name,r])=>[name,{
  arch:r.arch,actions:r.actions.map(q=>q.f+' '+(q.v||q.k)).join('/'),
  pass:r.passes.map(q=>q.f+'→'+q.caught).join('/'),shooter:r.who,attempt:r.resolved,
  retreat:+r.retreat.toFixed(2),width:+r.width.toFixed(2),advance:+r.advance.toFixed(2),idle:r.idle,active:r.active,
  defender:r.nearest?.arch,gap:+r.nearest?.gap.toFixed(2),contest:+r.contest?.toFixed(2),ft:r.ft,made:r.made,blocked:r.blocked,
}])));

for(const [name,r] of Object.entries(rows)){
  // 被追防侵犯而未中，技术统计不计 FGA，必须已结算为这名出手人的两次罚球。
  const settled=r.ft ? r.ft===(r.made?1:2)&&r.fga===+r.made&&!r.blocked : r.fga===1;
  // 出球后球在飞行时双方仍在移动，接球人还不能执行下一招。分别核对实接和实际持球时间。
  const flight=r.passes.reduce((frames,p)=>frames+(p.caught ? p.caught-p.f : 0),0);
  assert(r.completed && settled && r.resolved && r.resolved-flight<300 &&
    r.actions.some(a=>a.id===r.who && ['shot','layup','dunk'].includes(a.k) && a.f<300),
    name+' 要在五秒内启动实际终结，扣除球在途时间后还须结算出手或罚球');
  assert(r.idle<24,name+' 活球时不可原地停等');
}
const {open,big,guard,give,urgent,free,close}=rows;
const finish=r=>r.actions.find(a=>a.id===0&&['layup','dunk'].includes(a.k));
assert(finish(open)?.f<30&&open.advance>1.4&&open.retreat<.25&&open.who===0&&!open.blocked,
  '领防已过，罗威应直接冲筐');
assert(big.retreat>.7&&big.width>1.5&&big.advance>1.5&&big.active>45,
  '正面堵路，罗威应真实退运换角度后再攻击');
assert(finish(big)?.f>finish(open).f+25&&big.who===0&&!big.blocked&&big.contest<.4,
  '重组后应得到合适的终结机会');
assert(guard.actions[0]?.k==='move'&&guard.width>1.5&&guard.retreat<.5&&
  finish(guard)?.f<finish(big).f-15&&guard.who===0&&!guard.blocked&&guard.contest<.4,
  '同一站位，格林可变向过人，不必和内线同步退运');
const pass=give.passes[0];
assert(give.retreat>.7&&pass?.from===0&&pass.f>15&&pass.caught>pass.f&&pass.to===give.who&&pass.caught<give.resolved,
  '翼侧接应调整后，罗威应重组、出球，队友接稳后出手');
assert(urgent.resolved<1.65*60&&urgent.retreat<.3&&urgent.who===0,'读秒不能退运耗尽时间');
assert(free.actions[0]?.k==='shot'&&free.actions[0].f<=3&&free.release<40&&free.who===0&&!free.blocked&&free.contest<.25,
  '库里外线真空位应直接投');
assert(close.actions[0]?.k==='move'&&close.width>.8&&close.release>free.release&&close.who===0&&!close.blocked&&close.contest<.3,
  '同一点位换成近防，库里应先创造空间再投');
console.log('经理人进攻节奏回归通过');
