// node qa/brain-handles.cjs [--profile file]
// 运动中的一对一。只摆回合初态，之后全部由真实经理人引擎接管。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
const profile = process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);

function begin(keys, n, attack) {
  T3.stop();
  m.cancel();
  game.seed(seed=n);
  assert(m.plan({core:-1,attack,defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=keys.map(arch=>({arch,role:'cpu'}));
  T3.start({...config,clock:24,target:21,replay:false,brain:true,slots},bench);
  assert(T.brain && T.manager);
  assert.deepEqual(G.players.map(p=>p.arch.key),keys);
  game.seed(seed=n);
}

// 同一点位只换持球人，或只换防守落点。两名接应人各带一名防守。
function trial({arch='holiday', attack='iso', big='robwilliams', pace=0, baseline=0, help=0, chase=null, shoulder=0, x=0, y=1.52, vx=0, vy=0, clock=14, trap=false, depth=5.85, side=0, tired=false, dead=false}={}) {
  begin([arch,big,'strus','kgeorge','jjj','nurkic'],721,attack);
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:clock,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null});
  const P=G.players, h=P[0], line=A.HOOP.y-depth;
  const at=[[side,line],[-5.6,9.1],[5.6,9.1],[side+x,line+y,vy],[-5.12,9.6],trap?[-.8,line+1.1]:[5.12,9.6]];
  if (chase) at[5]=[side+chase.x,line+chase.y,chase.vy];
  if (help) at[5]=[help,line+1.53];
  const marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vy=0]=at[i], opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy,speed:Math.abs(vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3) marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:dead,dribDead:dead,stam:tired?8:82});
  Object.assign(h,{vx:baseline,vy:pace,speed:Math.hypot(baseline,pace)});
  if (chase) Object.assign(P[5],{vx:chase.vx,speed:Math.hypot(chase.vx,chase.vy)});
  Object.assign(P[3],{vx,speed:Math.hypot(vx,vy)});
  for(const p of P){
    const gaze=p===h?A.HOOP:p.tm===0?h:p.opp;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
    if (p===P[4]) p.face+=shoulder;
  }
  game.seed(seed=721);
  const r={arch,attack,x,y,vx,vy,depth,side,moves:[],commands:0,frames:[],acts:[]}, br=T.brain, step=br.step;
  let f=0, last=null;
  const ring=()=>Math.hypot(h.x-A.HOOP.x,h.y-A.HOOP.y);
  br.step=p=>{
    if (baseline && br.guardEyes?.[4]?.seen[h.id]) r.saw??=f;
    const input=step(p);
    if(p!==h)return input;
    const c=br.last[p.id],cmd=input[p.id];
    r.first??=c.kind;
    if(c.kind==='finish'){
      assert(cmd.a2 && cmd.finishPick===c.finishPick,'终结指令沿用获选脚步');
      r.pick={f,v:cmd.finishPick.v};
    }
    r.frames.push({f,x:h.x, y:h.y, v:h.speed, z:G.ball.z, dir:cmd.a3?[cmd.dx,cmd.dy]:null});
    if(c.kind==='handle'){
      assert(cmd.a3 && cmd.rsNoFin && !cmd.a1&&!cmd.a2&&!h.dribDead&&!h.gather);
      r.commands++;
      if(!r.why)r.why=c.why;
    }
    return input;
  };
  for(;f<240&&G.phase==='live'&&h.hasBall;f++){
    const a=h.action;
    T3.tick(1/60,{});
    const b=h.action;
    if(b!==a && b?.type==='layup' && b.v==='floater'){
      assert.equal(r.pick?.v,b.v);
      assert.equal(r.pick.f,f);
      r.float={style:b.sty,travel:Math.hypot(b.wp[0].x-b.wp[0].fx,b.wp[0].y-b.wp[0].fy),tk:b.tk};
    }
    if(b!==a&&b&&b.type!=='move')r.acts.push({f,t:b.type,v:b.v,steps:b.wp?.length,sx:b.wp?.map(w=>+w.x.toFixed(2))});
    if(last && b!==a){
      last.dx=+(h.x-last.x).toFixed(2);
      last.dy=+(h.y-last.y).toFixed(2);
      last.duration=f-last.f;
      last=null;
    }
    if(b!==a && b?.type==='move' && b.kind!=='uu'){
      last={f,k:b.kind,m:b.mv||b.kind,s:Math.sign(b.ix||0),x:+h.x.toFixed(2),y:+h.y.toFixed(2),h:b.h0,z:b.h1,combo:b.cb,drag:!!b.dragStep};
      r.moves.push(last);
    }
    if(b?.type==='fake')r.fake=true;
    if(T.pass?.from===h){r.result='pass';r.to=T.pass.to.id;}
    if(b?.released)r.result=b.type;
    assert(Math.abs(h.x)<=7.5 && h.y>=0 && h.y<=14);
  }
  if(!r.result)r.result=h.hasBall?'held':'loose';
  r.time=f;
  if (r.result==='pass' && (help || chase)){
    for(let t=0;t<65 && T.pass && G.phase==='live';t++)T3.tick(1/60,{});
    r.caught=P[r.to]?.hasBall;
  }
  r.d=+ring().toFixed(2);
  r.fga=G.stats[0].fga;
  r.tov=G.stats[0].tov;
  return r;
}

module.exports={trial,begin};
if(require.main!==module)return;

// 初始站位和面向一致。让领防横移，检查实际人物位置，而非向左向右的文字。
const guards=['harper','holiday','kyrie','curry','luka'];
const reads=[];
for(const arch of guards){
  const spaced=trial({arch,y:4.5});
  assert.equal(spaced.first,'shot','真空位不先做动作');
  assert.equal(spaced.result,'shot','必须真出手');
  assert.notEqual(trial({arch,y:-1.4}).first,'handle','越过领防不转回迎面挑战');
  for(const opts of [{trap:true},{dead:true},{tired:true},{clock:1.2}]){
    const r=trial({arch,...opts});
    assert.notEqual(r.first,'handle','夹击、停球、低体力和读秒保护');
    if(opts.dead)assert.equal(r.moves.length,0,'停球后不能重新运招');
  }
  for(const [y,vx,vy] of [[1.6,0,0],[1.25,0,0],[1.92,2.2,0],[1.92,-2.2,0],[1.79,0,-2.5],[1.58,0,2.5]]){
    const r=trial({arch,y,vx,vy});
    assert(r.moves.length<=r.commands,'真实动作必须有相应的运招指令');
    assert(r.moves.every(m=>m.duration>0),'招式要经过真实运动');
    reads.push(r);
  }
}
// 自动战术里挡拆和传球可以先赢，实际动作与后续仍要可追溯。
const auto=guards.flatMap(arch=>[1.25,1.6,1.92].map(y=>trial({arch,y,attack:'auto'})));
assert(auto.some(r=>r.moves.length),'自动战术应保留个人过人机会');
assert(auto.some(r=>r.result==='pass'),'自动战术应能转移球');
const at=(key,vx)=>reads.find(r=>r.arch===key&&r.vx===vx);
for(const arch of ['harper','holiday']){
  assert(at(arch,2.2).moves[0]?.dx<-.3 && at(arch,-2.2).moves[0]?.dx>.3,'领防换重心后应能攻另一侧');
  assert(reads.some(r=>r.arch===arch&&r.moves.some((m,i)=>i&&m.dx*r.moves[i-1].dx<-.10)),
    '需要真实左右反向位移 '+arch);
}
for(const arch of ['robwilliams','jalensmith']){
  const big=trial({arch,y:1.6});
  assert.equal(big.moves.length,0,'同站位低控球内线不模仿后卫连招');
}
const moves=reads.flatMap(r=>r.moves), varied=reads.filter(r=>new Set(r.moves.map(m=>m.k)).size>1);
for(const k of ['legs','behind','stepback'])assert(moves.some(m=>m.k===k&&Math.hypot(m.dx,m.dy)>.25),k+' 必须有动作与位移');
assert(varied.some(r=>['layup','dunk','shot'].includes(r.result)),'连招后要能实际终结');
assert([...reads,...auto].some(r=>r.moves.length && r.result==='pass'),'动作完成后要能传出球');
console.log('经理人运招与实际位移通过',{trials:reads.length+auto.length,actions:moves.length,varied:varied.length});
