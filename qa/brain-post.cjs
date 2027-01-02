// 经理人 12-27 23:13，录像帧 584、641、862。只重建可见初态，之后由比赛真实输入驱动。
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const atRoot=process.argv.indexOf('--root');
const root=atRoot>=0?path.resolve(process.argv[atRoot+1]):path.join(__dirname,'..');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const name of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','history-data','history-skills','history-looks','history','game','b5','team3','brain3','manager','managercoach','managerrotation']){
  require(path.join(root,'js',name+'.js'));
}
const {game,manager:m,T3}=PH, {G,t5:A}=game,{T}=T3;
const profile=process.argv.indexOf('--profile');
if(profile>=0)PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
if(m.get().coachPack)m.hire(m.get().coachPack[0]);
const beat='hbeatyze01', cl='clingan';
const keys=['dmitchell','mccollum',beat,'scoot','avdija',cl];
// x、y、速度、朝向和体力
const tape={
  clear:{time:26.25,at:[
    [0.097,12.18,0.952,-1.081,-0.956,66.328],
    [-2.845,8.965,0.086,-0.874,5.19,97.923],
    [1.679,8.722,-4.353,0.051,16.138,98.425],
    [0.793,10.859,4.107,-3.042,-0.638,44.94],
    [-5.696,7.182,-0.26,-0.08,3.126,98.371],
    [2.378,6.111,2.505,-2.194,-0.805,96.756]
  ]},
  hit:{time:28.15,at:[
    [4.468,8.038,1.864,2.068,0.782,87.373],
    [-4.388,7.997,3.378,-3.588,5.468,98.085],
    [0.051,10.896,0,0,17.367,95.836],
    [5.342,7.681,-0.12,0.422,0.952,46.688],
    [-3.828,6.534,3.802,-3.182,-0.698,98.04],
    [0.257,8.92,1.717,1.386,0.796,76.461]
  ]},
  over:{time:35.533,at:[
    [-5.644,7.919,-1.294,3.993,1.833,96.705],
    [6.13,9.241,2.014,6.734,1.274,95.486],
    [-2.468,8.564,-1.596,5.967,1.883,95.1],
    [-4.961,8.656,-1.434,-3.23,-1.989,97.973],
    [4.998,8.442,0.996,1.922,-2.74,97.962],
    [-1.465,8.235,-1.964,5.797,-4.263,96.613]
  ]},
};
function setup(scene,key,def,i){
  const f=tape[scene], tm=+(scene==='clear'||scene==='hit'), id=3*tm+2, mark=5-3*tm;
  const n=721+i*4729;
  T3.stop();m.cancel();game.seed(seed=n);
  m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
  const {config,bench}=m.begin();bench.signature=null;
  const slots=keys.map((arch,j)=>({arch:j===id?key:j===mark?def:arch,role:'cpu'}));
  T3.start({...config,slots,clock:24,target:21,replay:false,brain:true},bench);
  A.checkStep(2);
  Object.assign(G,{time:f?.time??34.667,phase:'live',off:tm,score:[0,tm?2:5],shotClock:scene==='clock'?1.4:scene==='hit'?21:23,chk:null,tape:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const M=G.players,h=M[id],marks=new Map(),open=scene==='open', help=scene==='help';
  const entry=scene==='entry'||scene==='outside';
  const depth=entry?7.35:scene==='entryHelp'?7.4:scene==='close'?1.35:scene==='elbow'||scene==='push'?4.3:2.85;
  const low=[[-5.9,8],[5.9,8],[.24,A.HOOP.y-depth,0,scene==='push'?3.4:0],[-5.36,8.75],help?[1.24,10.25]:[5.36,8.75],open||scene==='outside'?[3.8,9.7]:[.26,A.HOOP.y-depth+(entry?1.95:scene==='entryHelp'?2.3:scene==='close'?.93:scene==='push'?1.63:.97)]];
  M.forEach((p,j)=>{
    const q=M[(j+3)%6], [x,y,vx=0,vy=0,face=j<3?Math.PI/2:-Math.PI/2,stam=90]=f?f.at[j]:low[j];
    Object.assign(p,{x,y,vx,vy,face,stam,action:null,speed:Math.hypot(vx,vy),z:0,vz:0,stun:0,cd:0,hasBall:false,prev:A.zeroInp(),post:false,dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,opp:q});
    if(p.tm!==tm)marks.set(p,q);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=scene==='clear'&&!game.isThree(h.x,h.y);
  const used=scene==='hit'||scene==='over',from=M[3*tm];
  Object.assign(h,{gotT:G.time-(used?scene==='hit'?1.9:26/30:0),passCatchT:used?null:G.time,gaCatch:G.time,gather:!used,gaUsed:used,passQuality:.85,dribDead:false,catchDribbled:used});
  Object.assign(T,{marks,defTeam:1-tm,nextPass:G.time+(used?-.3:.35),acquired:h.gotT,nextPick:G.time+1,cover:null,swap:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,lastPass:used?null:{from,to:h,at:G.time,catchGap:Math.min(...Array.from(marks.keys()).map(q=>Math.hypot(q.x-h.x,q.y-h.y))),fromSpot:{x:from.x,y:from.y}}});
  game.seed(seed=n);
  // 仅一次放入迟到的协防人。持球人、接应人、传球方式、出手和比赛结果由引擎决定。
  function tick(j){
    if(scene==='late' && j===9 || scene==='push' && j===14 || scene==='entryHelp' && j===48)
      Object.assign(M[4],{x:h.x+1.12,y:h.y+.22,vx:-1.5,vy:0,stun:0});
    T3.tick(1/60,{});
  }
  return {h,id,mark,M,tick};
}
function play(scene,key,def,i){
  const {h,id,mark,M,tick}=setup(scene,key,def,i);
  const b=T.brain,step=b.step;
  if(!T.brain || h.arch.key!==key || M[mark].arch.key!==def || !h.hasBall)throw Error('Fixture setup');

  const r={post:0,drive:0,entry:0,space:0,cut:0,streak:0,push:0}, d0=game.distHoop(h);
  b.step=p=>{
    const inputs=step(p);
    if(p===h){
      const c=b.last[id];
      assert(c.options.filter(k=>k.kind==='post').length<=1);
      if(c.kind==='post') assert(!G.needClear && !h.dribDead && !h.action);
      r.firstChoice??=c.route||c.kind;
      if(c.kind==='handle') r.handle=true;
      if(c.route==='postEntry') r.entry++;
      for(const mate of M)if(h.post && mate!==h && mate.tm===h.tm) {
        const run=b.last[mate.id]?.route;
        if(run==='postSpace')r.space++;
        if(run==='postCut')r.cut++;
      }
    }
    return inputs;
  };
  let depth,held=0,prev;
  r.fakes=[];
  for(let j=0;j<240;j++){
    tick(j);
    const a=h.action;
    if(h.post && !a){
      if(depth==null){depth=game.distHoop(h);r.first=j;r.into=d0-depth}
      r.streak=Math.max(r.streak,++held);
      r.push=Math.max(r.push,depth-game.distHoop(h));
    }else held=0;
    if(h.post){r.post++;r.drive=Math.max(r.drive,d0-game.distHoop(h))}
    if(a?.type==='move'){
      if(a.kind.startsWith('post')) r.step=a.kind;
      else if(a.kind!=='uu') r.cross=a.kind;
    }
    if(a?.postFake){
      r.fake=true;
      if(a!==prev)r.fakes.push({side:a.side,beat:a.beat,pivot:a.postStep?.pivot,valid:a.canBite});
    }
    if(a?.postUnder && a!==prev){
      r.under=a.wp.length;
      r.jump=M[mark].z;
    }
    prev=a;
    if(a?.type==='dunk')r.dunk=true;
    if(a?.type==='layup')r.lay=true;
    if(a?.type==='shot'&&a.released){r.hook=!!a.V?.hook;r.fade=a.v.includes('fade');}
    if(T.pass?.from===h||T.dish?.from===h){r.pass=true;r.postOut=T.pass?.postOut;r.pm=T.pass?.badgeState?.postpm||0;r.to=T.pass?.to?.arch.key;break}
    if(G.phase!=='live'||(!h.hasBall&&G.ball.state!=='shot'))break;
  }
  r.made=G.stats[id].fg;r.fga=G.stats[id].fga;
  return r;
}
function run(scene,key,def='gobert',count=12){
  const list=Array.from({length:count},(_,j)=>play(scene,key,def,j));
  const n=pred=>list.filter(pred).length;
  console.log(scene,key,def,...['post','hook','step','fake','fade','dunk','lay','pass','made'].map(k=>k+'='+n(r=>r[k])));
  return list;
}
// 复用同一套实机低位站位，单独运行本脚本时仍检查全部旧断言。
if (require.main!==module) {
  module.exports={setup,game,T};
  return;
}
const clear=run('clear',cl,beat),hit=run('hit',cl,beat);
assert(clear.every(r=>!r.handle&&!r.cross),'清球后的低控球中锋不强行变向');
assert(hit.filter(r=>r.post>=6 && r.drive>.18).length>=6 && hit.some(r=>r.step),'撞停后有真实背身推进和沉底');
assert(hit.some(r=>r.hook)&&hit.some(r=>r.lay||r.dunk));
const beaty=run('low',beat),clingan=run('low',cl),dream=run('low','hakeem'),guard=run('low','curry',undefined,4);
assert(beaty.some(r=>r.post>=6&&r.hook)&&clingan.some(r=>r.dunk||r.lay));
assert(dream.some(r=>r.fake)&&dream.some(r=>r.fade),'技术内线有背身晃动和实际后仰');
assert(guard.every(r=>!r.post&&!r.hook&&!r.step));
assert(run('low',beat,'scoot',6).some(r=>r.post&&r.dunk&&r.made));
for(const [scene,key,def] of [['open',beat],['over',beat,cl],['close',cl,'scoot']])
  assert(run(scene,key,def,4).every(r=>!r.post&&(r.lay||r.dunk)),'空篮、过肩和近篮起跳优先');
assert(run('help',beat,undefined,4).some(r=>r.pass&&!r.post),'协防留出的空位可直接传');
assert(run('clock',beat,undefined,4).every(r=>!r.post),'读秒不拖慢出手');

// 夹击由 4 号位离开麦科勒姆发起，确认回传到放空侧。按真实传球帧读取徽章，持球人的背身标志在出球后已经清空。
for (const [key,tier] of [['jokic',4],['lebron',4],['kawhi',3],['sengun',3]]) {
  const late=play('late',key,'gobert',0), push=play('push',key,'gobert',0);
  if (key==='lebron') assert(late.pass && !late.post && !late.pm,'保留向篮筐直接起步后分球，不蹭背身徽章');
  else assert(late.post>=6 && late.pass && late.pm===tier && late.to==='mccollum' && late.postOut,key+' 夹击到达后保留低位策应');
  assert(push.post>=12 && push.drive>.35 && push.pass && push.pm===tier,key+' 背身推进再分球');
  for(const scene of ['open','help','clock']) {
    const easy=play(scene,key,'gobert',0);
    assert(!easy.post && !easy.pm && (scene!=='help' || easy.pass),key+' 空篮、已有夹击、读秒不强行落背身');
  }
}
for(const key of ['kawhi','lebron']) {
  const iso=play('elbow',key,'holiday',0);
  assert(iso.post>=6 && iso.fade && !iso.pass,key+' 单防时可背身后仰');
}
assert(!play('push','curry','gobert',0).post,'普通后卫不硬套背身');


// 相同外围接球点和防守距离。寻位、落背身、推进和无球接应必须在真实帧中发生。
for(const key of ['jokic','embiid','shaq','sengun','sabonis','nurkic']){
  const guarded=play('entry',key,'gobert',0), clear=play('outside',key,'gobert',0);
  assert(guarded.entry>0 && guarded.into>.35 && guarded.streak>=18 && guarded.push>.45,
    key+' 从外围入位后实际背身推进');
  assert(guarded.space>0 || guarded.cut>0,key+' 背身时队友寻找接应角度');
  // 退防后仍会重新追上。只在首拍要求直接投或攻空道，后续若背打，先确认已推进。
  assert(['clear','shot'].includes(clear.firstChoice) && (!clear.post || clear.into>1.7),
    key+' 放空时不向外找防守人');
  const kick=play('entryHelp',key,'gobert',0);
  assert(kick.entry && kick.push>.85 && kick.space>0 && kick.pass && kick.pm>0,
    key+' 先寻位、再推进、协防到达后传球');
}
for(const key of ['curry','gobert','kawhi','lebron']){
  const guarded=play('entry',key,'gobert',0);
  assert(!guarded.entry && !guarded.post,key+' 同位置不自动发起高位背打');
}
const outlet=play('entry','jokic','gobert',0);
assert(outlet.pass && outlet.pm===4 && outlet.push>1,'推进后保留低位策应');
const split=play('push','embiid','gobert',0);
assert(split.cut>0 && split.space>0 && split.pass,'夹击后弱侧空切与外侧接应均有执行');

// 每一拍都须真的收成背身假投，等待防守反应后才可换肩。跨步是原动作层的一步上篮。
for(const [i,n] of [[2,1],[9,2],[17,3]]){
  const r=play('low','hakeem','gobert',i);
  assert.equal(r.fakes.length,n,JSON.stringify(r));
  r.fakes.forEach((a,j)=>{
    assert(a.valid && a.beat===j+1 && Math.abs(a.side)===1 && a.pivot===r.fakes[0].side,JSON.stringify(r));
    if(j)assert.equal(a.side,-r.fakes[j-1].side);
  });
  assert(r.jump>.12 && r.under===1 && r.lay && r.fga===1,JSON.stringify(r));
}
const stay=play('low','hakeem','gobert',24);
assert(stay.fakes.length && !stay.under && stay.fade && stay.fga===1,JSON.stringify(stay));
for(const sc of ['clock','open','help'])
  assert.equal(play(sc,'hakeem','gobert',17).fakes.length,0);
for(const name of ['kawhi','lebron']){
  const out=play('push',name,'gobert',0);
  assert(out.postOut && out.pm && out.push>.3 && out.pass,JSON.stringify(out));
}
const wing=play('entry','kawhi','holiday',0);
assert(wing.entry && wing.push>.5 && wing.streak>=18,JSON.stringify(wing));
for(const k of ['edwards','harden']){
  const iso=play('elbow',k,'curry',0);
  assert(iso.streak>=6 && iso.fade,JSON.stringify(iso));
  assert(!play('elbow',k,'gobert',0).post,k+' 不主动顶护筐中锋');
}
console.log('锋线背推、后卫错位、三种连晃、守住后仰与夹击分球通过');
