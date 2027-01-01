function trial(PH,fakeFlow,{arch='luka',side=1,seed=73,jump=true,replay=true,draw,plain=false,mid=false,miss=false}={}) {
  const {game,T3}=PH,{G,t5:A}=game;
  let shot,air,rel,at,clip,last,receipt;
  function input(f,inputs){
    if(f===0 && mid)Object.assign(G.players[1],{x:3.5*side,y:8.4});
    if(plain && f<18)inputs[0]=A.zeroInp();
    if(jump && f===17)inputs[3]={...A.zeroInp(),a1:true};
    const q=G.players[1];
    if(q.hasBall){
      receipt??=f;
      inputs[1]={...A.zeroInp(),a1:miss||!q.action||q.action.t<q.action.ideal-.008};
    }
  }
  function watch(f){
    const p=G.players[1];
    if(p.action?.type==='shot')shot??=f;
    if(G.ball.state==='shot')rel??=f;
    if(G.players[3].z>.05)air??=f;
    if(G.score[0]>0)at??=f;
    if(G.replay){
      const r=G.replay;
      if(!clip)clip={q:r.q,begin:r.fr[0].t,end:r.t1,pids:[]};
      if(r.view&&r.view.rc.pid!==last)clip.pids.push(last=r.view.rc.pid);
      if(r.view)draw?.(f,G);
    }
  }
  const flow=fakeFlow(PH,{arch,seed,side,replay,input,draw:watch});
  for(let f=85;f<900;f++){
    const inputs={};input(f,inputs);T3.tick(1/60,inputs);watch(f);
    if(clip&&!G.replay||!at&&f>=205||!clip&&at&&f>at+100)break;
  }
  return {arch,side,seed,jump,plain,air,receipt,sent:flow.sent,shot,rel,at,ast:G.stats[0].ast,pts:G.score[0],clip};
}

if(typeof module==='object')module.exports=trial;
if(typeof require==='function' && require.main===module){
  const assert=require('node:assert/strict'),PH=require('./replay-record.cjs').load(null,()=>.42);
  const fakeFlow=require('./fake-flow.cjs'), idx=process.argv.indexOf('--profile');
  if(idx>=0)PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[idx+1])));
  const play=options=>trial(PH,fakeFlow,{mid:true,...options});
  const combo=play(),stay=play({jump:false}),simple=play({jump:false,plain:true});
  for(const r of [combo,stay,simple,play({arch:'curry'}),play({arch:'curry',side:-1})]){
    assert.equal(r.pts,2);
    assert.equal(r.ast,1);
    assert.equal(r.shot,r.receipt);
    assert.deepEqual(r.clip.pids,[0,1]);
    assert(r.clip.begin<r.clip.q.play.sent && r.clip.end>r.clip.q.t);
    assert.equal(r.clip.q.play.direct,true);
    assert.equal(r.clip.q.play.beat,r.jump?'jump':undefined);
    assert.equal(r.clip.q.play.dish,r.plain?undefined:'fake');
  }
  assert(combo.clip.q.s>stay.clip.q.s && stay.clip.q.s>simple.clip.q.s);
  const miss=play({miss:true}),off=play({replay:false});
  assert(miss.rel && !miss.pts && !miss.ast && !miss.clip);
  assert(off.pts===2 && off.ast===1 && !off.clip);
  console.log('PASS 假投骗跳改传、守住不跳、普通接投、左右镜像、投失、关闭回放',combo.clip.q.s,stay.clip.q.s,simple.clip.q.s);
}
