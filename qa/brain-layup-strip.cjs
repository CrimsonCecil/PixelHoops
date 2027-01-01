// node qa/brain-layup-strip.cjs [--root .] [--profile tune.json] [--n 12]
// 只设初始站位和球权。每帧均经 T3.tick，自动防守时仅给进攻人按键。
// --trace --off gp2 --def daniels --mode auto --dx .05 --dy .95 --sd 7152 可打印逐帧动作。
// --compare 仅用于读取基线，不要求旧代码已能自动切帽。
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const arg=(k,d)=>process.argv.includes('--'+k)?process.argv[process.argv.indexOf('--'+k)+1]:d;
const root=path.resolve(arg('root',path.join(__dirname,'..'))),n=+arg('n',12),trace=process.argv.includes('--trace'),verify=!process.argv.includes('--compare');
global.window=global;
let seed=1;Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const name of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','history-data','history-skills','history-looks','history','game','b5','team3','brain3'])require(path.join(root,'js',name+'.js'));
const {game:gm,T3}=PH,{G,t5:A}=gm,{T}=T3,H=A.HOOP,rd=x=>Math.round(x*1000)/1000;
if(arg('profile'))PH.TUNE.load(JSON.parse(fs.readFileSync(arg('profile'))));
// #567 的换队组在设置防守朝向时，进攻人尚未搬到测试位置。保留原始输入复核 157 次机会。
// 正常换队固定为面向实际持球点，两个更新顺序必须从同一姿态起步。
const legacyFacing=process.argv.includes('--legacy-facing'),dt=1/60;
function run({off='peterson',def='caruso',reverse=false,side=1,depth=3.1,dx=.8,dy=1.15,pace=3.8,chin=false,help=false,at=-1,sd=7152,mode='auto',delay=0,detail=false,dunk=false}={}){
  T3.stop();gm.seed(seed=sd);
  const slots=[off,'klay','markkanen',def,'holiday','jjj'].map((arch,i)=>({arch,role:i===3&&mode==='auto'?'cpu':'human'}));
  if(reverse) slots.push(...slots.splice(0,3));
  T3.start({slots,clock:24,brain:true,target:21,replay:false});A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:+reverse,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const M=G.players,h=M[reverse?3:0],d=M[reverse?0:3],marks=new Map(),y=H.y-depth;
  const spots=[[0,y,pace],[-6.5,9],[6.5,9],[dx*side,y+dy],[-5.5,9],[5.5,9]];
  M.forEach((p,j)=>{
    const i=reverse?(j+3)%6:j;
    const [x,y,vy=0]=spots[i],opp=M[(j+3)%6];
    Object.assign(p,{x,y,vx:0,vy,speed:Math.abs(vy),stam:90,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,face:i===3?(legacyFacing?Math.atan2(h.y-y,h.x-x):Math.atan2(spots[0][1]-y,spots[0][0]-x)):i<3?Math.PI/2:-Math.PI/2});
    if(i>=3)marks.set(p,opp);
  });
  assert.equal(h.arch.key,off);assert.equal(d.arch.key,def);assert.equal(d.ctrl==='cpu',mode==='auto');
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false,poke:null});A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1-Number(reverse),nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  if(help){
    // 只交换原防守职责，脚下位置、速度和持球输入完全相同。实际是否补到由大脑决定。
    const wing=M[h.id+1],guard=M[d.id+1];
    marks.set(d,wing);marks.set(guard,h);d.opp=wing;guard.opp=h;
  }
  d.ai.stealCd=0; // 已开赛 30 秒，开场抢断冷却已经结束。
  if(chin) h.chinT=G.time+gm.K.rbChinT;
  gm.seed(seed=sd);
  const r={sd,off,def,mode,dx,dy,side,at,chin,delay,reverse};let a;
  for(let f=0;f<170;f++){
    const pre={step:!!a?.inSteps,t:rd(a?.t||0),z:rd(h.z),height:rd(G.ball.z),ballGap:rd(Math.hypot(d.x-G.ball.x,d.y-G.ball.y)),gap:rd(Math.hypot(h.x-d.x,h.y-d.y)),held:h.hasBall};
    const act=d.action, hold=!a||a.inSteps||a.t+1e-8<a.ideal;
    const ins={[h.id]:{...A.zeroInp(),my:1,[dunk?'a2':'a1']:f>=delay&&(dunk||hold)}};
    if(mode==='manual')ins[d.id]={...A.zeroInp(),a2:at==='rise'?r.plant===f-1:at===f};
    // 球散落后用正常跑动追球，等到场上真正捡起或出界才统计。
    if(G.ball.state==='loose') for(const p of M) if(p.ctrl!=='cpu'){
      const x=G.ball.x-p.x,y=G.ball.y-p.y,l=Math.max(.27,Math.hypot(x,y));
      ins[p.id]={...A.zeroInp(),mx:x/l,my:y/l,sprint:true};
    }
    T3.tick(dt,ins);
    if(T.cover?.helper===d&&T.cover.took&&d.opp===h)r.took??=f;
    if(!a&&h.action){r.start=f;a=h.action;r.kind=a.type;r.v=a.v;r.hand=a.hand}
    if(a&&d.ai.cutRead===a) r.legal??=f;
    if(a?.inSteps===false)r.plant??=f;
    if(h.z>.05)r.air??=f;
    if(d.action?.type==='steal'){ r.try??=f; r.arm??=d.action.swipe; r.swipeT??=d.action.swipeT; }
    if(d.action?.type==='block'&&!d.action.reb)r.jump??=f;
    if(d.action?.type==='steal'&&act!==d.action) r.attempts=(r.attempts||0)+1;
    // 预判举球时手掌可能在起手帧就碰到球。保留旧动作完成后当帧被清空的情况。
    const strike=act?.type==='steal'?act:d.action?.type==='steal'?d.action:null;
    if(strike?.liveSwipe&&strike.t>=strike.braceAt&&!strike.done&&d.pose.stealHand?.side===strike.ready.side&&h.hasBall){
      const palm=PH.dishRig(d)['hand'+strike.ready.side],b=G.ball;
      const gap=Math.hypot(palm[0]-b.x,palm[1]-b.y,palm[2]-b.z);
      if(gap<=PH.render.BALL_R)r.brush??={f,gap,z:b.z,threshold:strike.liftThreshold};
    }
    if(strike?.type==='steal'&&strike.done&&r.hit==null){r.hit=f;r.early=strike.cutDt===0;r.pre=pre;r.step=!!a?.inSteps;r.lift=strike.cutShooter===h.id&&strike.cutAt===G.time;r.inAct=a?.type;r.touched=!!strike.touched;r.struck=!!strike.poked;r.chinAt=G.time<h.chinT}
    if(strike?.type==='steal'&&!strike.done&&!d.action&&d.stun>0)r.bump=f;
    if((strike?.poked||strike?.touched)&&strike.reach&&r.hit===f){
      if(verify&&(a?.type==='layup'||a?.type==='dunk'))assert.equal(strike.reach.arm?1:-1,r.arm,'切上篮不能中途换手');
      const u=strike.reach,rig=PH.rig(d,u.pose,false),pt=rig[u.arm?'handR':'handL'];
      r.handGap=Math.hypot(pt[0]-G.ball.x,pt[1]-G.ball.y,pt[2]-G.ball.z);
      r.hz=rd(G.ball.z);
    }
    if(G.ball.poke?.by===d.id&&r.poke==null){r.poke=f;r.loose=G.ball.state==='loose'}
    if(G.floats.some(x=>x.pid===d.id&&x.prominent&&x.text==='切球破坏'))r.swipeLabel??=f;
    if(G.stats[d.id].blk&&!r.block){r.block=f;r.blockState={wasShot:G.ball.wasShot,poke:!!G.ball.poke,kind:G.ball.state,info:G.lastShot?.blocked,cut:!!G.lastShot?.stripBlock,owner:G.lastShot?.who===h.id,ina:G.stats[h.id].ina,lk:G.ball.lk?.id}}
    if(G.ball.state==='shot') r.release??=f;
    if(detail) console.log(f,JSON.stringify(pre),h.action?.type,d.action?.type,G.ball.state,G.ball.poke?.by);
    if(G.phase!=='live'||G.ball.state==='held'&&(r.block||r.poke||r.release!=null||!h.hasBall||f>delay+3&&!h.action))break;
  }
  const stat=key=>G.stats.reduce((s,p)=>s+(p[key]||0),0);
  Object.assign(r,{reb:stat('reb'),fga:stat('fga'),fg:stat('fg'),stl:stat('stl'),tov:stat('tov'),blk:stat('blk'),pf:stat('pf'),state:G.ball.state,holder:G.ball.holder,retained:M[G.ball.holder]?.tm===h.tm,phase:G.phase});
  return r;
}
if(require.main!==module){module.exports={run,gm,arg};return}
if(trace) console.log(run({help:process.argv.includes('--help-side'),reverse:process.argv.includes('--reverse'),off:arg('off','peterson'),def:arg('def','caruso'),mode:arg('mode','manual'),depth:+arg('depth',3.1),pace:+arg('pace',3.8),chin:process.argv.includes('--chin'),side:+arg('side',1),at:arg('at')==='rise'?'rise':+arg('at',7),delay:+arg('delay',0),dx:+arg('dx',.8),dy:+arg('dy',1.15),sd:+arg('sd',7152),detail:true}));
if(!trace){
  const rows=[], examples={}, group=(label,opts)=>{
    const cases=Array.from({length:n},(_,i)=>run({...opts,sd:7152+i*1289}));
    for(const t of cases){
      if(opts.dribble){
        assert(t.hit<opts.delay&&t.inAct==null,JSON.stringify(t));
        assert(!t.blockState?.cut);
        if(t.stl)assert(t.stl===1&&t.tov===1&&!t.blk&&!t.fga&&!t.reb,JSON.stringify(t));
      }else assert.equal(t.kind,'layup',JSON.stringify(t));
      if(t.attempts>1) throw Error('重复切球 '+JSON.stringify(t));
      const swat=t.blockState?.cut;
      if(swat){
        assert(t.struck&&t.handGap<=PH.render.BALL_R+.12,'触球帧的伸手骨架必须够到球 '+JSON.stringify(t));
        assert.equal(t.fga,1);assert.equal(t.blk,1);assert.equal(t.fg+t.stl+t.tov+t.pf,0);
        assert(t.blockState.info&&t.blockState.owner&&t.blockState.ina===1&&!t.blockState.poke&&!t.step&&t.hit===t.block,'向上举球时才应切成盖帽 '+JSON.stringify(t));
        assert(t.blockState.wasShot,'切成盖帽后应转入篮板流程 '+JSON.stringify(t));
        if(t.state==='held')assert.equal(t.reb,1,'实际抢回球后只记一次篮板 '+JSON.stringify(t));
        examples.swat??=t;
        if(t.mode==='auto')examples.cpuSwat??=t;
        if(t.reb&&t.state==='held')examples.board??=t;
      }
      if(verify&&t.blockState?.kind==='loose'){
        assert(t.blockState.wasShot,'持球或离手被盖都要保留篮板归属 '+JSON.stringify(t));
        if(t.state==='held')assert.equal(t.reb,1,JSON.stringify(t));
      }
      if(t.poke!=null){
        assert.equal(t.fga+t.blk+t.reb,0,'收球捅掉不能并记盖帽、出手或篮板');
        assert.equal(t.stl,t.tov);
        if(verify&&t.inAct==='layup'){
          assert(t.step&&t.handGap<=PH.render.BALL_R+.12,'收球必须真实捅到球 '+JSON.stringify(t));
          if(t.state==='held')assert.equal(t.stl,Number(!t.retained),'本队捡回不能记抢断');
        }
        if(t.stl&&t.inAct==='layup')examples.stolen??=t;
        if(!t.stl)examples.retained??=t;
      }
      if(verify&&opts.mode==='manual'&&opts.delay===6)assert(!swat);
      if(verify&&t.poke!=null&&t.pre?.held&&!t.pre.step&&t.plant!=null&&t.inAct==='layup')throw Error('已经举球仍记捅球 '+JSON.stringify(t));
    }
    const ct=fn=>cases.filter(fn).length;
    const row={label,n,try:ct(t=>t.try!=null),step:ct(t=>t.step),up:ct(t=>t.inAct==='layup'&&t.pre?.held&&!t.step),dribble:ct(t=>t.hit!=null&&!t.inAct),bump:ct(t=>t.bump!=null),lift:ct(t=>t.lift),poke:ct(t=>t.poke!=null),stl:ct(t=>t.stl),swat:ct(t=>t.blockState?.cut),reb:ct(t=>t.reb&&t.block!=null),jump:ct(t=>t.jump!=null),blk:ct(t=>t.blk),fga:ct(t=>t.fga),fg:ct(t=>t.fg),pf:ct(t=>t.pf)};
    rows.push(row);return row;
  };
  for(const def of ['harden','peterson','caruso','gobert'])group('auto peterson vs '+def,{def});
  for(const off of ['harden','gafford'])group('auto '+off+' vs caruso',{off});
  // C1 的收步更短。保留原距离处的未触球样本，再用同一距离对照低收球和护球。
  const early=gm.K.stepT<.14;
  const stepGap=early ? 1.38 : 1.15;
  if(early){
    const short=group('manual gafford near step',{off:'gafford',mode:'manual',at:0,delay:6,dy:1.15});
    const chin=group('manual chin peterson near step',{off:'peterson',mode:'manual',at:0,delay:6,dy:1.15,chin:true});
    if(verify)assert(!short.poke&&!short.swat&&!chin.poke&&!chin.swat,'错过球位不能记抢断或切帽');
  }
  for(const off of ['peterson','harden','gafford'])for(const at of [0,'rise']){
    group('manual '+off+' vs caruso '+at,{off,mode:'manual',at,delay:at===0?6:0,dy:at===0?stepGap:1.15});
  }
  for(const def of ['harden','peterson','gobert'])group('manual peterson vs '+def+' rise',{mode:'manual',def,at:'rise'});
  group('manual chin peterson vs caruso 0',{mode:'manual',at:0,delay:6,dy:stepGap,chin:true});
  for(const off of ['gafford','peterson'])group('manual front '+off+' vs caruso rise',{mode:'manual',at:'rise',off,dx:.17,dy:2.05});
  group('manual behind peterson vs caruso 17',{mode:'manual',at:17,dx:.1,dy:-1.1});
  group("auto nowell vs daniels",{off:"hnowelma01",def:"daniels",dx:.33,dy:1.18});
  // 两套参数的收步时长不同，远一步跟上后防守人才刚好赶上举球。
  group('auto late nowell vs daniels',{off:'hnowelma01',def:'daniels',dx:.05,dy:2.95});
  group('auto tight gp2 vs daniels',{off:'gp2',def:'daniels',dx:.05,dy:.95});
  group('auto gp2 vs daniels',{off:'gp2',def:'daniels',dx:.17,dy:.95});
  group('dribble gafford vs caruso',{off:'gafford',mode:'manual',at:0,delay:14,dribble:true});
  // 普通上篮的收步时长取决于参数。两套输入都使切球抵达收步结束那一帧。
  const timing=early?{dx:.17,dy:1.38,delay:3,at:0}:{dx:.17,dy:1.7,delay:0,at:13};
  const edge=[];
  for(const reverse of [false,true]) for(const off of ['peterson','gafford']){
    // 短促下切只需三帧。两种身高差都要让实际触球帧对齐举球首帧。
    const opts={off,mode:'manual',reverse,...timing};
    if(!early && verify) opts.at=15;
    const edgeRun=run(opts);
    if(verify) assert(edgeRun.hit!=null&&edgeRun.hit===edgeRun.plant,JSON.stringify(edgeRun));
    edge.push(group('early '+off+' vs caruso '+(reverse?'B':'A'),opts));
  }
  for(const def of ['harden','peterson','gobert'])group('early peterson vs '+def,{mode:'manual',def,...timing});
  for(const off of ['peterson','gafford'])group('auto front '+off+' vs caruso',{off,dx:.17,dy:1.45});
  if(!verify||process.argv.includes('--json'))console.log(JSON.stringify({rows,examples},null,2));
  if(verify){
    const get=key=>rows.find(r=>r.label===key);
    assert(get('dribble gafford vs caruso').stl>0,'运球过程应能真实抢断');
    assert(get('manual gafford vs caruso 0').poke>0&&get('manual chin peterson vs caruso 0').poke===0,'低控球收步可捅球，护球时不应被掏');
    assert(get('manual behind peterson vs caruso 17').swat===0,'身后未够到球不能盖帽');
    if(!early){
      // 同帧按上篮和抢断时不能预读。临界距离按双方都移动完的结果量，整段用同侧手。
      for(const [dx,dy,at,hit] of [[.17,1.52,0,8],[.17,1.95,12,15],[.05,1.9,12,15]]){
        for(const reverse of [false,true]){
          const r=run({off:'gafford',def:'caruso',mode:'manual',reverse,dx,dy,at});
          assert(r.hit===hit && r.poke===hit && r.touched && r.stl===1 && r.tov===1 && !r.fga && !r.blk,JSON.stringify(r));
        }
      }
      for(const reverse of [false,true]){
        const r=run({off:'gafford',def:'caruso',mode:'manual',reverse,dx:.17,dy:1.52,at:0,delay:8});
        assert(r.hit===8 && r.start===8 && r.lift && !r.touched && !r.stl && !r.tov && r.fg===1,JSON.stringify(r));
      }
      for(const at of [12,13,14,15]){
        const pair=[false,true].map(reverse=>run({off:'gafford',def:'caruso',mode:'manual',reverse,dx:.17,dy:1.9,at}));
        const result=r=>[r.swipeT,r.hit,r.poke,r.stl,r.tov,r.fga,r.blk,r.reb];
        assert.deepEqual(result(pair[0]),result(pair[1]),'交换更新顺序不能改变下切时长和结算');
        if(at===15)assert(pair.every(r=>r.hit===18&&r.blk===1&&r.fga===1&&r.reb===1&&!r.tov&&!r.stl));
        else assert(pair.every(r=>r.hit===at+3 && r.step && r.stl===1 && !r.blk),'连续四个起手点都应依次晚一帧到球，收步捅球不可算帽');
      }
    }
    assert(edge.every(r=>!r.poke),'同一举球帧反转更新顺序不能记作抢断 '+JSON.stringify(edge));
    assert(rows.some(r=>r.label.startsWith('auto')&&r.jump>0&&r.blk>0&&r.reb>0),'跳起封盖仍可争抢篮板');
    assert(examples.stolen&&examples.swat,'同一套输入对照必须同时命中收球抢断和举球盖帽');
    assert(examples.board,'切帽后要出现实际篮板归属');
    assert(examples.cpuSwat,'需要有 CPU 从实际防守决策一直到举球切帽的正例');
    assert(rows.some(r=>r.label.startsWith('auto')&&r.try>0),'真实防守应出现切球动作');
    if(!process.argv.includes('--json'))console.log('brain-layup-strip OK',JSON.stringify({groups:rows.length,n,auto:examples.cpuSwat}));
  }
}
