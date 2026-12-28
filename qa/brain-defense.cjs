// node qa/brain-defense.cjs [--profile file] [--json]
// 经理人实战。只改初始站位、阵容或防守策略。每对使用相同进攻与种子，旧防守仅关闭 defend。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = global;
let random = 83;
Math.random = () => (random = (Math.imul(random,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
const profile = process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);

const H = {x:0,y:12.425}, dist = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const cases = {};
function set(name, offense, at, policy='auto', stun=false) {
  cases[name] = {keys:[...offense,'kgeorge','jjj','nurkic'],at,policy,stun};
}
const guards = ['jgreen','curry','gobert'];
// 同一持球人先被追防、再被正面站住。两名协防人距离接近时，只调换两翼的射程。
const drive = [[0,8.7,.15,4.85],[-6.84,11.55],[6.84,11.55],[.12,7.35,0,3.25],[-2.38,10.93],[2.56,10.8]];
set('drive',guards,drive);
set('swap', ['jgreen','gobert','curry'],drive);
set('late',guards,[...drive.slice(0,5),[5.6,10.95]]);
set('stun',guards,[...drive.slice(0,5),[1.21,10.56]],'auto',true);
set('contain',guards,[...drive.slice(0,3),[.12,9.74,0,3.2],...drive.slice(4)]);
// 弱侧落位与守方策略。位置、速度相同，单独换接应球员。
const weak = [[0,5.64],[-6.84,11.55],[6.84,11.55],[.12,6.54],[-5.55,11.29],[5.55,11.29]];
set('shoot',guards,weak);
// 同一射手，另一名防守人已回到接球点附近。
set('covered',guards,[...weak.slice(0,5),[-6.65,10.74]]);
set('big',['jgreen','robwilliams','gobert'],weak);
set('rim',guards,weak,'rim');
set('arc',guards,weak,'arc');
// 教练没有指定绕前。只变低位防守与弱侧保护的位置，记录实际绕前持续时间和传球结果。
const post = (d,help)=>[[0,5.25],[-2,11],[5.6,8.4],[.8,6.7],d,help];
const offense = ['haliburton','jokic','markkanen'];
set('behind',offense,post([-.5,12.28],[5.06,9.02]));
set('front',offense,post([-1.6,9.2],[5.06,9.02]));
set('backup',offense,post([-1.6,9.2],[-.94,12.17]));
set('tag',['haliburton','jokic','gobert'],post([-1.6,9.2],[5.06,9.02]),'rim');
set('deny',['haliburton','jokic','curry'],post([-1.6,9.2],[5.06,9.02]),'arc');
// 领防人封住起传方向，给防守足够时间产生实际位移。先换战术，再换弱侧球员。
const edge = post([-1.6,9.2],[5.06,9.02]);
edge[3]=[-.3,6.11];
set('protect',['jgreen','jokic','curry'],edge,'rim');
set('stay',['jgreen','jokic','curry'],edge,'arc');
set('slide',['jgreen','jokic','gobert'],edge,'arc');
set('cut',guards,[[0,5.64],[-6.84,11.55],[3.75,9.36,-4.3,3.4],[.12,6.54],[-5.55,11.29],[4.9,8.75,-1.85,2.15]]);

// 两组仅换一位后卫。实际球员的预判、横移和抢断属性均由原引擎提供。
for (const defender of ['holiday','nash']) {
  for (const [name,slot] of [['shoot',4],['protect',5]]) {
    const original=cases[name],keys=original.keys.slice();
    keys[slot]=defender;
    cases[name+'-'+defender]={...original,keys};
  }
}

function run(name,tm,side,legacy) {
  const {keys,at,policy,stun} = cases[name], seed=56989, clock=14;
  const lineup=tm ? keys.slice(3).concat(keys.slice(0,3)) : keys;
  T3.stop();m.cancel();game.seed(random=seed);
  assert(m.plan({core:-1,attack:'auto',defense:tm?policy:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,clock,brain:true,replay:false,slots:lineup.map(arch=>({arch,role:'cpu'}))},bench);
  if (!tm) bench.foe.plan={...bench.foe.plan,defense:policy};
  assert.equal((tm?bench:bench.foe).plan.defense,policy);
  assert.equal(typeof T.brain.defend,'function');
  if (legacy) T.brain.defend=null;
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:tm,score:[2,2],shotClock:clock,tape:null,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null});
  const P=G.players,O=P.filter(p=>p.tm===tm),D=P.filter(p=>p.tm!==tm),h=O[0],marks=new Map();
  assert.deepEqual(P.map(p=>p.arch.key),lineup);
  [...O,...D].forEach((p,i)=>{
    const [ax,y,av=0,vy=0]=at[i], x=side*ax,vx=side*av;
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:82,stun:(stun&&i===5) ? .65 : 0,cd:0,z:0,vz:0,action:null,
      hasBall:false,opp:i<3?D[i]:O[i-3],post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if (i>=3) marks.set(p,p.opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1-tm,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for (const p of P) {
    const q=p.tm!==tm?p.opp:p===h?H:h;
    // 首帧比的是两位都看到球时谁来帮忙。完全背球的转身延迟由 brain-guard-turn 单测。
    const look=p.tm!==tm && ['drive','swap','late','stun','contain'].includes(name) ? h : q;
    p.face=Math.atan2(look.y-p.y,look.x-p.x);
  }
  game.seed(random=seed);
  const row={name,tm,side,legacy,keys,policy,help:null,reads:[],steps:[],front:0,tag:0,passes:[],catches:[],actions:[]};
  const stat=(k,team=O)=>team.reduce((sum,p)=>sum+(G.stats[p.id][k]||0),0);
  const gap=p=>Math.min(...D.map(q=>dist(p,q)));
  // 在引擎完成防守分工、进攻尚未发起动作时检查。挡拆延误可短时双人追球，出球后同帧会清除延误记录。
  const step=T.brain.step;
  T.brain.step=h=>{
    assert(D.every(p=>O.includes(p.opp)&&Number.isFinite(p.x+p.y+p.vx+p.vy)));
    if (T.show) assert(!T.cover&&!T.brain.coverage,'挡拆延误和补防重叠');
    else assert.equal(new Set(D.map(p=>p.opp)).size,3,name+' 对位重复');
    return step(h);
  };
  for(let f=0;f<clock*60+240;f++){
    const before=P.map(p=>p.action),pass=T.pass;
    T3.tick(1/60,{});
    if(f===0) {
      row.help=T.cover ? D.indexOf(T.cover.helper) : null;
      const cover=T.brain.coverage;
      row.reads=(cover?.reads||[]).map(r=>({id:r.id%3,kind:r.kind,danger:r.danger,cost:r.cost,
        spot:cover.orders[r.id]?.spot}));
      assert.equal(row.reads.length,legacy?0:2,name);
      assert(row.reads.every(r=>Number.isFinite(r.cost+r.danger)));
    }
    for (const r of T.brain.coverage?.reads||[]) {
      if (r.kind==='front') row.front++;
      if (r.kind==='tag') row.tag++;
    }
    if ([0,9,20,35].includes(f)) row.steps.push({f,gap:gap(O[1]),near:dist(D[1],O[1]),far:dist(D[2],O[2]),
      inside:dist(D[2],H),post:dist(D[1],H),guard:D.map(p=>[p.x,p.y])});
    if (T.pass&&T.pass!==pass) row.passes.push([f,T.pass.to.id%3,T.pass.kind]);
    if (pass&&!T.pass&&G.ball.state==='held'&&G.ball.holder===pass.to.id) row.catches.push([f,pass.to.id%3,gap(pass.to)]);
    for (const p of O) {
      const a=p.action;
      if(a&&a!==before[p.id]&&['shot','dunk','layup'].includes(a.type)) row.actions.push([f,p.id%3,a.type,gap(p)]);
    }
    if(stat('fg')||stat('fga')&&G.ball.state!=='shot'||stat('blk',D)||G.off!==tm||G.phase!=='live'||stat('tov')){
      Object.assign(row,{f,phase:G.phase,fg:stat('fg'),fga:stat('fga'),pts:G.score[tm]-2,tov:stat('tov'),blk:stat('blk',D)});
      assert.equal(stat('pts'),row.pts);
      assert(row.fg<=row.fga);
      return row;
    }
  }
  assert.fail(name+' 进攻未能结束');
}
const results=[];
for(const tm of [0,1]) for(const side of [1,-1]) {
  for(const legacy of [true,false]) {
    const v=Object.fromEntries(Object.keys(cases).map(name=>[name,run(name,tm,side,legacy)]));
    results.push(...Object.values(v));
    if (legacy) continue;
    assert.equal(v.drive.help,2,'两侧都能到位，优先由防非射手的人补防');
    assert.equal(v.swap.help,1,'调换接应人后应改由另一侧补防');
    assert.equal(v.late.help,1,'另一侧来不及时，先保护篮下');
    assert.equal(v.stun.help,1,'不能让硬直中的球员补防');
    assert.equal(v.contain.help,null,'领防人仍在身前');
    const read=(row,id)=>row.reads.find(q=>q.id===id);
    assert(read(v.shoot,1).danger>read(v.big,1).danger,'侧翼射程应改变接应威胁');
    assert(read(v.shoot,1).danger>read(v.covered,1).danger,'接应点已有人回防应降低威胁');
    assert.equal(read(v.cut,2).kind,'cut');
    assert.notEqual(read(v.behind,1).kind,'front');
    assert.notEqual(read(v.front,1).kind,'front','背后没人时不能一直绕前');
    assert.equal(read(v.backup,1).kind,'front','有队友保护时应能保持绕前');
    assert.equal(read(v.tag,2).kind,'tag');
    assert.notEqual(read(v.deny,2).kind,'tag','守外线时避免放空弱侧射手');
    const after=row=>row.steps.find(s=>s.f===9);
    assert(after(v.drive).near<after(v.swap).near,'协防决定应影响实际移动');
    assert(after(v.shoot).near<after(v.big).near,'实际跟防距离应随接应人变化');
    assert(after(v.arc).near<after(v.rim).near,'更换防守策略应调整站位');
    assert(after(v.tag).inside<after(v.deny).inside,'保护低位需要实际收缩');
    assert(v.protect.tag>=6&&v.slide.tag>=6,'弱侧应持续移动保护绕前队友');
    assert(after(v.protect).inside+.2<after(v.stay).inside,'同一射手，护筐时更靠近篮下');
    assert(after(v.slide).inside+.2<after(v.stay).inside,'同一战术，对非射手可收缩更多');
    const close=v['shoot-holiday'], guard=v['shoot-nash'];
    assert(read(close,1).spot.y<read(guard,1).spot.y,'预判型守卫应更靠近传球线');
    assert(after(close).guard[1][1]<after(guard).guard[1][1]-.05,'外线守卫实际移动必须体现站位选择');
    const help=v['protect-holiday'], stay=v['protect-nash'];
    assert.equal(read(help,2).kind,'tag','同一阵容下能及时回位的后卫应保护绕前队友');
    assert.equal(read(stay,2).kind,'shooter','回防能力不足时先守住威胁射手');
    assert(after(help).inside+.2<after(stay).inside,'防守人差异必须体现在实际协防深度上');
    assert(Object.values(v).some(r=>r.catches.length)&&Object.values(v).some(r=>r.fga),'需要真实接球和出手');
  }
}
function total(legacy) {
  const rows=results.filter(r=>r.legacy===legacy),sum=fn=>rows.reduce((s,r)=>s+fn(r),0);
  return {trials:rows.length,passes:sum(r=>r.passes.length),caught:sum(r=>r.catches.length),
    fg:sum(r=>r.fg),fga:sum(r=>r.fga),points:sum(r=>r.pts),blocks:sum(r=>r.blk),turnovers:sum(r=>r.tov)};
}
const summary={original:total(true),experiment:total(false)};
if(process.argv.includes('--json')) console.log(JSON.stringify({summary,results}));
else console.log('3v3 经理人防守回归通过',summary);
