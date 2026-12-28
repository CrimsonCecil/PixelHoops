// 经理人半场传球。先给六人初始位置与速度，此后只读实战信号，不指定传球、跑位或结果。
// node qa/brain-pass.cjs [--old] [--json] [--profile file] [--case scene] [--report]
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), crypto = require('node:crypto');
const flag = key => process.argv.includes('--'+key);
const opt = key => flag(key) ? process.argv[process.argv.indexOf('--'+key)+1] : null;
const old = flag('old'), pick = opt('case'), profile = opt('profile');
const hash = file => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
global.window = global;
let random = 83;
Math.random = () => (random = (Math.imul(random,1664525)+1013904223)>>>0) / 2**32;
const store = new Map();
global.localStorage = {getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3',...(!old?['brain3']:[]),'manager','managercoach','managerrotation']) require('../js/'+name+'.js');
const {manager:m,game,T3} = PH, {G,t5:A} = game, {T} = T3;
if (profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile,'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
const versions={team:hash(require.resolve('../js/team3.js')),brain:old?null:hash(require.resolve('../js/brain3.js')),
  game:hash(require.resolve('../js/game.js')),profile:profile?hash(profile):null};
const cases={};
function stage(name,offense,at,target=1) {
  cases[name]={keys:offense.concat(['kgeorge','jjj','nurkic']),at,target};
}
// 弧顶向左翼。只换一名球员，或只移动他的防守人。
const wing=(defender,receiver='curry',passer='haliburton')=>[[passer,receiver,'portis'],
  [[0,5.25],[-5.65,8.38],[5.6,8.4],[.48,6.39],defender,[5.04,9.02]]];
const half=[-4.04,9.92], open=[-2.6,10.8];
stage('wing',...wing(half));
stage('weak',...wing(half,'robwilliams'));
stage('closed',...wing([-5.12,9.07]));
stage('deny',...wing([-2.76,6.77]));
stage('chest',...wing(open));
stage('lowPass',...wing(open,'curry','kessler'));
// 低位背身，绕前，弱侧再补一人。弱侧协防者原来对位同一名射手。
const post=(mark,help=[5.06,9.02])=>[['haliburton','jokic','markkanen'],
  [[0,5.25],[-2,11],[5.6,8.4],[.8,6.7],mark,help]];
stage('behind',...post([-.5,12.28]));
stage('front',...post([-1.6,9.2]));
stage('help',...post([-.5,12.28],[-2.72,10.5]));
// 同样的高速切入，只换传球人或护框位置。近侧传球与斜侧冲筐分开。
const cut=(passer='haliburton',mark=[4.8,9.8])=>[[passer,'jgreen','portis'],
  [[0,6.8],[1.8,9.4,-1.9,4],[-5.7,8.5],[-1.4,7.6],mark,[-5.22,9.16]]];
stage('cut',...cut());
stage('cutLow',...cut('kessler'));
stage('cutDeny',...cut('haliburton',[1.12,8.22]));
const rim=(passer='haliburton',mark=[3.55,8.4])=>[[passer,'carter','portis'],
  [[-4.9,7.025],[.75,9.775,-.92,3.6],[-6.5,11.7],[-4.9,8.845],mark,[-5.9,10.8]]];
stage('alley',...rim());
stage('alleyLow',...rim('kessler'));
stage('rimHelp',...rim('haliburton',[-.2,11.85]));

// 同一绕前中锋和同一传球线，只改变第二名协防人的位置。对照组保留 front 原样。
stage('frontHelp',...post([-1.6,9.2],[-.94,12.17]));
// 守方正向前抢低平球。以实时纵深核对球是否从头顶通过，避免把接球前已退到侧面的防守人算作越过。
const jumpingLane=help=>[['haliburton','jokic','markkanen'],
  [[0,6.9],[-1,11.5],[5.6,8.4],[1.2,7.8],[-0.7,9.1,0,-1.7],help]];
stage('over',...jumpingLane([5.06,9.02]));
stage('overHelp',...jumpingLane([.25,12.1]));
// 防守距接应者 1.78m，未挡住传球线；斯特鲁斯是有投射能力的对照，非前面的非射手。
const near=[-4.37,9.62];
stage('gravity',...wing(near,'curry'));
stage('regular',...wing(near,'strus'));
// 防守人已经收去另一侧。是否大空位看实际接稳的距离，不能用传球前的距离代替。
stage('wide',...wing([1.5,11.3]));
// 接球时尚有空间，出手时对方能贴上来。先换接球人，再让同一个防守人提前赶到。
const closing = [-3.27,10.808,-2.52,-2.57];
stage('attackCatch',...wing(closing,'jgreen'));
stage('shootCatch',...wing(closing,'markkanen'));
stage('earlyClose',...wing([-3.9,10.165,-2.52,-2.57],'jgreen'));
const rd = v => Number.isFinite(v)?+v.toFixed(3):undefined;
const xy = p => [rd(p.x),rd(p.y)];
const gap = (p,defs) => rd(Math.min(...defs.map(q=>Math.hypot(q.x-p.x,q.y-p.y))));
const view = (c,base) => c && ({kind:c.kind,to:c.to==null?undefined:c.to-base,pass:c.pass,why:c.why,
  target:c.target&&xy(c.target),options:c.options?.filter(o=>o.kind==='pass').map(o=>({
    to:o.to-base,pass:o.pass,value:rd(o.value),blocked:o.blocked,line:rd(o.passLine),limit:rd(o.passLimit),
    space:rd(o.receiveSpace),why:o.why}))});
// 取球与运动中绕前人处于同一纵深的瞬间。纵深沿传球方向算，同时插值双方坐标，不能用全程最高点。
function overMark(p) {
  const [x,y]=p.origin, [u,v]=p.delivery||p.receiver;
  const len=Math.hypot(u-x,v-y),dx=(u-x)/len,dy=(v-y)/len;
  let last;
  for(const [f,bx,by,bz,gx,gy,top] of p.crossing) {
    const along=(bx-gx)*dx+(by-gy)*dy, lateral=(by-gy)*dx-(bx-gx)*dy;
    if(last?.along<0 && along>=0){
      const w=-last.along/(along-last.along), mix=(a,b)=>rd(a+w*(b-a));
      return {f:mix(last.f,f),lateral:Math.abs(mix(last.lateral,lateral)),ball:mix(last.bz,bz),
        head:mix(last.top,top),above:mix(last.bz-last.top,bz-top)};
    }
    last={along,lateral,bz,f,top};
  }
}
// 步态接收的是体能和动作限制处理后的实际冲刺标志。运招动画本身不算冲刺。
const gait = PH.gait.tick;
let runner, sprint;
PH.gait.tick = function(p,dt,fast,...rest) {
  if(p===runner)sprint=!!fast;
  return gait.call(this,p,dt,fast,...rest);
};
function trial(name,seed,tm,mirror){
  const test=cases[name], {at}=test, clock=14, base=tm*3;
  const keys=tm?[...test.keys.slice(3),...test.keys.slice(0,3)]:test.keys;
  T3.stop();m.cancel();game.seed(random=seed);
  m.plan({core:-1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  T3.start({...config,clock,brain:!old,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  assert(T.manager); assert.equal(!!T.brain,!old,'经理人进攻引擎没有按指定模式启动');
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:tm,score:[2,2],shotClock:clock,tape:null,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null});
  const P=G.players, O=P.filter(p=>p.tm===tm), D=P.filter(p=>p.tm!==tm), h=O[0], marks=new Map();
  assert.deepEqual(P.map(p=>p.arch.key),keys);
  [...O,...D].forEach((p,i)=>{
    const [ax,y,av=0,vy=0]=at[i], x=mirror*ax,vx=mirror*av;
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp:i<3?D[i]:O[i-3],post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3) marks.set(p,p.opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1-tm,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  for(const p of P){
    const gaze=p===h?A.HOOP:p.tm===tm?h:p.opp;
    p.face=Math.atan2(gaze.y-p.y,gaze.x-p.x);
  }
  game.seed(random=seed);
  const passes=[],actions=[],stats=O.map(p=>G.stats[p.id]);
  const row={name,seed,tm,mirror,passes,actions,attributes:{vision:rd(h.tendency.vision),accuracy:rd(h.tendency.accuracy),
    passIQ:rd(h.tendency.passIQ),three:rd(O[test.target].r.three)},result:'cap'};
  let current,record,run=0;
  row.sprintFrames=0;
  row.sprintTop=0;
  for(let f=0;f<1080;f++){
    const prev=O.map(p=>p.action),owner=T3.holder();
    const receiver=passes[0]?.catch!=null && passes.length===1 && O[passes[0].to];
    runner=receiver && owner===receiver && !receiver.action ? receiver : null;
    sprint=false;
    const space=runner&&gap(runner,D);
    T3.tick(1/60,{});
    if (receiver && receiver===owner && receiver===O[1])
      row.inside=Math.min(row.inside??Infinity,game.distHoop(receiver));
    const play=runner&&T.brain?.last?.[runner.id];
    const jumper=play?.options?.find(o=>o.kind==='shot');
    if(jumper&&!row.read)row.read={space,frame:f,kind:play.kind,blocked:jumper.blocked,estimate:rd(jumper.likelyGap)};
    if(sprint && runner.hasBall && !runner.action && actions.some(a=>a.i===passes[0].to&&a.type==='move')){
      row.sprintFrames=Math.max(row.sprintFrames,++run);
      row.sprintTop=Math.max(row.sprintTop,rd(runner.speed));
    }else run=0;
    const ps=T3.badges.ps,ball=G.ball,read=T.brain?.last?.[h.id];
    if(read&&!row.initial) row.initial=view(read,base);
    if(owner===h && read?.kind==='pass'&&!row.want) row.want={f,...view(read,base)};
    // 接稳只认目标本人本帧的接球记录。碰到、掉地后重新捡回、对方抢断分别处理。
    if(current&&ps!==current){
      const to=current.to;
      record.end=f;
      if(to.passCatchT>=30&&T.lastPass?.to===to&&T.lastPass.from===current.from&&T.lastPass.at===to.passCatchT) {
        record.catch=f;record.at=xy(to);record.gap=gap(to,D);record.quality=rd(to.passQuality);
        record.alleyFinish=!!to.action?.alley;
      } else record.failed=ball.state==='loose'?'loose':T3.holder()?.tm!==tm&&T3.holder()?'intercepted':ball.state;
      current=null;
    }
    if(ps&&ps!==current&&ps.from.tm===tm){
      current=ps;
      record={start:f,kind:ps.kind,from:ps.from.id-base,to:ps.to.id-base,origin:xy(ps.from),receiver:xy(ps.to),
        speed:rd(Math.hypot(ps.to.vx,ps.to.vy)),error:rd(ps.error),delivery:ps.delivery&&xy(ps.delivery),
        decision:view(T.brain?.last?.[ps.from.id],base),path:[]};
      passes.push(record);
      assert.equal(ball.state,'pass');
    }
    if(current){
      if(current.t>=0){
        record.release??=f;
        record.path.push([f,...xy(ball),rd(ball.z)]);
        if(current.bounced)record.bounce??=f;
        if(record.kind==='lob'&&record.to===1&&record.from===0){
          const mark=D[1];
          (record.crossing??=[]).push([f,...xy(ball),rd(ball.z),...xy(mark),rd(mark.h+mark.z)]);
        }
      }
    }
    O.forEach((p,i)=>{
      const a=p.action;
      if(a&&a!==prev[i]&&['move','shot','layup','dunk','alleyReach'].includes(a.type))
        actions.push({f,i,type:a.type,v:a.v||a.kind,d:rd(game.distHoop(p)),alley:!!a.alley,
          ...(a.type==='move'?{mv:a.mv,name:a.name,input:[rd(a.ix),rd(a.iy)],why:T.brain?.last?.[p.id]?.why}:{})});
    });
    if(!row.release&&ball.state==='shot'){
      const i=ball.shot.shooter-base;
      row.release={i,f,at:xy(O[i]),gap:gap(O[i],D),pts:ball.shot.pts};
    }
    row.frames=f+1;
    const fg=stats.some(s=>s.fg),fga=stats.some(s=>s.fga),block=D.some(q=>G.stats[q.id].blk);
    if(fg||block||fga&&ball.state!=='shot'){row.result=fg?'made':block?'block':'miss';break}
    if(G.phase!=='live'||G.off!==tm||stats.some(s=>s.tov)){
      row.result=G.shotClock<=0?'clock':stats.some(s=>s.tov)?'lost':G.off!==tm?'change':
        ['ft','foul'].includes(G.phase)?'foul':'dead';break;
    }
  }
  // 第一位接球人的本次持球，从实际接稳起，截止下一次传球。区分意图与引擎真实触发的招式。
  const first=passes[0];
  if(first?.catch!=null){
    const next=passes[1]?.start??Infinity;
    const seq=actions.filter(a=>a.i===first.to&&a.f>=first.catch&&a.f<next);
    let prev,streak=0,maxSame=0;
    for(const a of seq){
      if(a.type!=='move')break;
      const move=a.mv||a.v;
      streak=move===prev?streak+1:1;prev=move;
      maxSame=Math.max(maxSame,streak);
    }
    row.after={i:first.to,gap:first.gap,type:seq[0]?.type,delay:seq.length?seq[0].f-first.catch:null,maxSame};
  }
  row.box=stats.map(({fg,fga,tov,alleyCatch})=>[fg,fga,tov,alleyCatch||0]);
  row.points=G.score[tm]-2;
  for(const q of passes){
    if(q.crossing)q.over=overMark(q);
    if(q.catch!=null){
      assert(q.release>=q.start&&q.catch>q.release,'接稳前必须已离手');
      const z=q.path.map(point=>point[3]);
      if(q.kind==='bounce')assert(q.bounce>q.release&&q.bounce<q.catch&&Math.min(...z)<.55,'击地未到地面');
      if(q.kind==='alley')assert(Math.max(...z)>1.95&&row.box[q.to][3]>0,'空接须有高空轨迹和接稳统计');
    }
    assert(q.path.every(a=>a.every(Number.isFinite)));
  }
  return row;
}
const rows=[],summary={};
const tally=arr=>arr.reduce((out,k)=>(out[k]=(out[k]||0)+1,out),{});
for(const name of Object.keys(cases)){
  if(pick&&pick!==name)continue;
  const batch=[];
  for(const seed of [19201,7728])for(const tm of [0,1])for(const mirror of [1,-1])batch.push(trial(name,seed,tm,mirror));
  rows.push(...batch);
  // “首传”限定初始持球人首秒的出球，避免之后二次跑位掩盖初始选择。
  const first=batch.map(r=>r.passes[0]).filter(p=>p?.from===0&&p.start<60),to=first.filter(p=>p.to===cases[name].target);
  summary[name]={n:batch.length,instant:to.filter(p=>p.start<12).length,early:first.length,target:to.length,released:to.filter(p=>p.release!=null).length,
    caught:to.filter(p=>p.catch!=null).length,
    immediateCaught:to.filter(p=>p.start<12&&p.catch!=null).length,
    fourSame:batch.filter(r=>r.after?.maxSame>=4).length,firstShot:batch.filter(r=>r.after?.type==='shot').length,
    kind:tally(to.map(p=>p.kind)),result:tally(batch.map(r=>r.result))};
}
assert(rows.length,'没有所选场景');
if(flag('json'))console.log(JSON.stringify({versions,cases,summary,rows}));
else for(const [name,s] of Object.entries(summary))console.log(name,JSON.stringify(s));
assert(rows.every(r=>r.result!=='cap'),'回合未结算');
if(!old)assert(rows.every(r=>r.initial),'未观察到持球人的新引擎判断');
// 不把后续补位、接球失误或未传到的意图计作开局空位传球。只测相对差异，不以小样本命中率作门槛。
if(!old&&!pick&&!flag('report')){
  const first=(name,kind)=>rows.filter(r=>r.name===name).map(r=>r.passes[0])
    .filter(p=>p?.from===0&&p.to===cases[name].target&&p.start<12&&p.catch!=null&&(!kind||p.kind===kind)).length;
  assert(first('wing')>first('weak'),'同位置半空位应能区分库里和非射手');
  assert(first('chest','chest')>0,'翼侧普通传球须有真实离手与接稳');
  assert(first('chest')>Math.max(first('deny'),first('closed')),'同一射手，封线或贴身时应减少直接给球');
  // 绕前时高吊成功也是好决策，不能要求接稳总数下降。比较真实球路、目标与接稳。
  assert(first('behind','chest')>summary.behind.n/2&&first('behind','chest')>first('help'),
    '身后防守时优先直接平传并接稳，补位后减少硬塞');
  assert(first('front','lob')>0,'绕前且后面没有补防时须有高吊接稳');
  for(const r of rows.filter(r=>['front','frontHelp','over','overHelp'].includes(r.name))){
    assert(!r.passes.some(p=>p.start<12&&p.from===0&&p.to===1&&p.kind!=='lob'),
      '绕前封锁低平路线，不得硬塞或改为空接 '+r.name);
  }
  assert(first('cut','bounce')>0,'快速切入应有直接击地接稳');
  assert(first('cut')>first('cutDeny'),'快速切入遭封线时不能照传');
  assert(first('alley','alley')>first('rimHelp','alley'),'有协防护筐时应减少直接空接');
  assert(first('alley','alley')>first('alleyLow','alley')||first('cut','bounce')>first('cutLow','bounce'),
    '相同高速切入应能区分不同传球人的出球方式');
  const group=name=>rows.filter(r=>r.name===name);
  const direct=(r,kind)=>r.passes.find(p=>p.from===0&&p.to===1&&p.kind===kind&&p.start<12);
  const option=(r,kind)=>r.initial.options.find(o=>o.to===1&&o.pass===kind);
  // 防守人一同移动，不能只查球的最高点。双方进攻、两边镜像都须有越过绕前人并接稳的样本。
  for(const tm of [0,1])for(const mirror of [1,-1]){
    const lifted=group('over').filter(r=>r.tm===tm&&r.mirror===mirror).some(r=>{
      const p=direct(r,'lob'),cross=p?.over;
      return p?.catch!=null && p.release<cross?.f && cross.f<p.catch && cross.lateral<.55 && cross.above>.12;
    });
    assert(lifted,'高吊应实际越过上抢的绕前人并由内线接稳 '+tm+'/'+mirror);
  }
  for(const name of ['frontHelp','overHelp'])for(const r of group(name)){
    assert(option(r,'lob')?.blocked,'落点已有协防，须在决定传球前识别高吊风险');
    assert(!direct(r,'lob'),'不能用接球失败冒充没有强行高吊');
  }
  // 两名射手都可接，比较同样的平传线路和实际选择。
  let elite=0,regular=0;
  for(const r of group('gravity')){
    const peer=group('regular').find(s=>r.tm===s.tm&&r.mirror===s.mirror&&r.seed===s.seed);
    const a=option(r,'chest'),b=option(peer,'chest');
    assert(a&&b&&!a.blocked&&!b.blocked&&a.space<2&&b.space<2,'近防未封线，两名射手都应是有效接应');
    assert(a.value>b.value,'同一传球线和近防，顶级射手的接球威胁应更高');
    if(direct(r,'chest')?.catch!=null)elite++;
    if(direct(peer,'chest')?.catch!=null)regular++;
  }
  assert(elite>regular,'近防下顶级射手应实际获得更多直接平传并接稳');
  assert(first('attackCatch')>Math.max(first('shootCatch'),first('earlyClose')),
    '相同扑防下须识别持球突破机会，对方提前到达时不能照传');
  for(const r of group('attackCatch')){
    const catchFrame=r.passes[0]?.catch;
    assert(catchFrame!=null && r.after.i===1 && r.after.type==='move' && r.after.delay<=12,
      '迎着扑防接球后应实际运招');
    // 仍按实际深入五米内验收。若突分，则须由空位接应人接稳并在同一回合直接出手。
    assert(r.inside<5,'接到球后须带球实际深入五米内');
    const shot=r.actions.some(a=>a.i===1 && a.f>catchFrame && a.d<5 && ['shot','layup','dunk'].includes(a.type));
    if (!shot) {
      const kick=r.passes[1];
      assert(kick?.from===1 && kick.start>catchFrame && kick.catch>kick.start && kick.gap>2 &&
        r.release?.i===kick.to && r.release.f>kick.catch && r.release.f-kick.catch<50 && r.release.pts===3,
        '突分必须由外线队友在空位接稳并实际离手');
    }
  }
  assert(group('attackCatch').filter(r=>r.actions.some(a=>a.i===1 && a.d<5 &&
    ['shot','layup','dunk'].includes(a.type))).length>group('attackCatch').length/2,'同一扑防下仍应保留主攻');
  // 同一射手，领防已经扑到时要重新选择，仍留出空间时要真投。
  for(const r of group('wing')){
    assert(r.read && r.read.space<1.7 && r.read.blocked && r.read.kind!=='shot',
      '翼侧接球时领防已到，不能把未观察到的防守当成空位');
    assert(!r.release || r.release.i!==1 || r.release.f-r.read.frame>30,
      '不能绕过接球决策直接顶着领防离手');
  }
  for(const r of group('attackCatch')){
    assert(r.sprintFrames>=6 && r.sprintTop>=4,'过人后应有连续的实际冲刺，不计运招动画或方向输入');
  }
  for(const r of group('wide')){
    const p=direct(r,'chest');
    assert(p?.catch!=null&&p.gap>=4,'大空位须在真正接稳时仍有足够空间');
    assert(r.after.type==='shot'&&r.after.delay<=12&&r.release?.i===1&&r.release.pts===3,
      '大空位接球应先投并真实出手，不能先做运球动作或回传');
  }
  for(const name of ['gravity','wing','chest']){
    const near=group(name).filter(r=>r.after?.i===1&&r.after.gap<3&&r.passes[0].start<12);
    assert(near.length,'近防动作对照必须存在真实接稳样本 '+name);
    for(const r of near)assert(r.after.maxSame<4,'近防接球后不得连续四次同招 '+[r.name,r.seed,r.tm,r.mirror].join('/'));
  }
}
