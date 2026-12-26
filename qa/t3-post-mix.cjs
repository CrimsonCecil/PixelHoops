(() => {
  function stage(P, actor='hakeem', read='stay', seed=29) {
    const {game,T3}=P, {G,t5:A}=game;
    T3.stop();game.seed(seed);
    T3.start({slots:['trae','reggiemiller','jjj','curry','lebron',actor].map((arch,i)=>({arch,role:i===5?'cpu':'human'})),
      target:21,clock:24,local:2,replay:false,fouls:false});
    game.introEnd();
    Object.assign(G,{off:1,phase:'live',time:30,shotClock:14,needClear:false,chk:null,lastShot:null});
    const spots=[[-3.95,7.9],[5,7.6],[1.00,10.67],[-6.99,10.2],[5.85,9.4],[1.05,9.75]];
    if (read==='help')spots[0]=[0.22,11.01];
    if (read==='gap') { spots[0]=[-6.38,10.16]; spots[1]=[5.32,9.35]; spots[2]=[0.55,11.75]; }
    G.players.forEach((p,i)=>Object.assign(p,{x:spots[i][0],y:spots[i][1],z:0,vx:0,vy:0,vz:0,stam:100,speed:0,
      hasBall:i===5,post:i===5,off:false,cd:0,stun:0,gather:false,dribDead:false,action:null,face:i===5?-1.35:Math.PI/2,gotT:29.2}));
    const [h,w,d,q,k,p]=G.players, marks=new Map([[d,p],[h,q],[w,k]]);
    marks.forEach((v,u)=>{u.opp=v;v.opp=u;});
    p.sk.cd=6;p.sk.postT=0.5;p.postEnd=30;p.m3={m:'post',on:true,at:29,leg:0,legAt:29};p.m3on='post';
    Object.assign(T3.T,{acquired:p.gotT,defTeam:0,nextPick:99,nextPass:29,cover:null,marks,switchAt:99});
    Object.assign(G.ball,{state:'held',holder:p.id,x:p.x,y:p.y,z:1,dead:false,noPick:0,wasShot:false});
    game.seed(seed);
    let jumped=false,begin=null,bite=false,caught=null;
    const fakes=[],motions=[],f=A.finPlan(p);
    function step(){
      const old=p.action;
      const jump=!jumped&&['bite','biteFirst'].includes(read)&&fakes.length>=(read==='bite'?2:1)&&p.action?.postFake&&d.stun<1/60;
      if(d.action?.type==='block')jumped=true;
      T3.tick(1/60,{2:{...A.zeroInp(),a3:!jump,a1:jump}});
      if(d.z>0.16&&d.action?.type==='block')bite=true;
      const a=p.action;
      if(a&&a!==old){
        if(a.postFake)fakes.push(a.side);
        if(a.type==='move')motions.push(a.kind);
        if(!begin&&(a.type==='shot'||a.type==='dunk'||a.type==='layup')&&!p.ai.fakeNext && !a.postFake &&
            // 假投会先举球，只有实际释放或开始上篮才算终结。
            a.type!=='shot') begin={type:a.type,name:a.name||a.V?.name,steps:a.wp?.length||0};
      }
      if(G.lastShot&&!begin)begin={type:'shot',name:G.lastShot.name,steps:0};
      if(G.ball.state==='held'&&G.ball.holder!==p.id&&!caught)caught=G.players[G.ball.holder]?.arch.key;
    }
    return {step,p,d,G,A,f,fakes,motions,get begin(){return begin;},get bite(){return bite;},get caught(){return caught;}};
  }
  function run(P,actor,read,seed,frames=170){
    const S=stage(P,actor,read,seed);
    for(let i=0;i<frames;i++){S.step();if(S.G.lastShot||S.caught)break;}
    return {kind:S.p.ai.ballRead?.postMix?.kind,weights:S.p.ai.ballRead?.postMix?.weights,fakes:S.fakes,motions:S.motions,
      finish:S.begin,bite:S.bite,caught:S.caught,shot:S.G.lastShot?.name};
  }
  const QA={stage,run};if(typeof module==='object')module.exports=QA;else window.PostMixQA=QA;
})();
if(typeof require==='function'&&require.main===module){
  const {load}=require('./replay-record.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
  const P=load(null,()=>0.475), {run}=module.exports;
  if(process.argv[2])P.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  const two=run(P,'hakeem','bite',8092), one=run(P,'hakeem','biteFirst',8092), stay=run(P,'hakeem','stay',8092);
  assert(two.kind==='dream'&&two.bite&&two.fakes.length===2&&two.fakes[0]===-two.fakes[1]);
  assert(two.shot==='上下步挑篮'&&two.finish.steps===1,'真实起跳后只向空侧跨一步，再低手释放');
  assert(one.fakes.length===1&&one.shot==='上下步挑篮','第一下骗跳不多晃');
  assert(stay.fakes.length===2&&!stay.bite&&stay.finish.type==='shot','不跳则两下后停止假投');
  const crowd=run(P,'hakeem','help',8092), turn=run(P,'hakeem','stay',142715);
  // 同一空侧允许后仰或转面框。分别核对实际动作，避免把一次随机选招当成唯一打法。
  const gap=[63525,71444].map(seed=>run(P,'jokic','gap',seed)), face=gap.find(x=>x.kind==='face');
  assert(gap.some(x=>x.kind==='fade'&&x.shot==='背身后仰'));
  assert(crowd.caught==='curry'&&crowd.fakes.length===0,'多人协防先找安全空位');
  assert(turn.kind==='turn'&&turn.motions.includes('postspin')&&turn.finish.type==='layup');
  assert(face&&face.motions.includes('postface')&&face.finish?.type==='layup');
  assert(run(P,'shaq','stay',8092).finish.type==='dunk','明显吨位优势沿用强起');
  const tally={};
  for(const who of ['hakeem','duncan','jokic','sengun']){
    const n=tally[who]={};
    for(let i=1;i<=24;i++){
      const tag=run(P,who,'stay',7919*i+173).kind||'other';
      n[tag]=(n[tag]||0)+1;
    }
  }
  assert(tally.hakeem.dream>0&&tally.hakeem.hook>0&&tally.hakeem.turn>0&&tally.hakeem.fade>0);
  assert(!tally.duncan.dream&&tally.duncan.hook>0&&tally.duncan.fade>0);
  assert(tally.sengun.dream>0&&tally.jokic.hook>0);
  console.log(JSON.stringify({seededSamples:tally,exampleWeights:{hakeem:two.weights,jokicWithGap:face.weights},dream:{first:one.shot,second:two.shot,noJump:stay.shot}}));
}
