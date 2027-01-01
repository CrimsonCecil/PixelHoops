// node qa/manager-charge.cjs [--profile C1.json] [--root dir]
// 固定入射位置和速度，首帧由实际身体碰撞判罚，继续推进至换边接稳。可在浏览器复用。
function chargeTrial(PH, cfg={}, draw) {
  const {game,T3,manager}=PH,{G,t5:A,K}=game;
  const {key='jgreen',def='holiday',seed=713,mode='set',speed=5.6}=cfg;
  T3.stop(); manager.cancel(); game.seed(seed);
  const {config,bench}=manager.begin();
  const slots=[key,cfg.finish?'curry':'klay','gobert',def,'strus','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,opening:[0,0],brain:cfg.brain!==false,replay:false,fouls:mode!=='off'},mode==='ordinary'?null:bench);
  if(G.intro)game.introEnd();
  Object.assign(G,{time:10,phase:'live',off:0,chk:null,needClear:mode==='clear',banner:null,shotClock:15,bumpT:-10});
  const [p,,,d]=G.players;
  const y=cfg.finish==='dunk'?9.4:cfg.finish?10.3:mode==='arc'?11.6:7.4;
  const r=cfg.gap ?? (cfg.airLay ? 2.1 : cfg.finish==='dunk' ? .79 : cfg.finish ? .82 : K.bdR-.01);
  const spots=[[0,y-r],[-5,7],[5,7],[0,y],[-5,8],[5,8]];
  G.players.forEach((q,i)=>Object.assign(q,{x:spots[i][0],y:spots[i][1],vx:0,vy:0,vz:0,z:0,action:null,hasBall:q===p,stun:0,cd:0,
    face:q.tm?-Math.PI/2:Math.PI/2,stance:false,knock:null,speed:0}));
  Object.assign(p,{vy:speed,speed,gotT:9});
  if(mode==='turn') d.face=Math.PI/2;
  if(mode==='late') d.vx=5;
  if(mode==='rush') d.vy=-4;
  if(mode==='retreat') d.vy=3.5;
  if(mode==='side'){p.vx=6;p.vy=2.7;}
  if(mode==='protected') d.bodyGuardUntil=11;
  if(mode==='air'){d.z=.3;d.vz=1;}
  if(mode==='post')p.post=true;
  const carrier=cfg.runner?G.players[1]:p;
  p.hasBall=!cfg.runner;carrier.hasBall=true;
  if(mode==='screen')p.screen3=true;
  Object.assign(G.ball,{state:'held',holder:carrier.id,x:carrier.x,y:carrier.y,z:1,lastTouch:carrier.id,dead:false});
  const stats=()=>[G.stats[0].pf||0,G.stats[0].tov,G.stats[0].fga,G.stats[0].fta||0,G.stats[3].pf||0];
  game.seed(seed);
  const pad=G.players.map(()=>A.zeroInp());
  Object.assign(pad[0],{my:1,sprint:true,post:mode==='post'});
  if (cfg.angle != null) {
    // 旋转同一正面撞击，保留原有输入、相对间距和碰撞求解。
    const nx=Math.sin(cfg.angle), ny=Math.cos(cfg.angle), face=Math.atan2(ny,nx);
    d.x=cfg.x ?? 0; d.face=face-Math.PI;
    Object.assign(p,{x:d.x-r*nx,y:d.y-r*ny,vx:speed*nx,vy:speed*ny,face});
    Object.assign(G.ball,{x:p.x,y:p.y});
    Object.assign(pad[0],{mx:nx,my:ny});
    if(cfg.behind) Object.assign(G.players[4],{x:d.x+nx*cfg.behind,y:d.y+ny*cfg.behind});
  }
  // 从不同距离起步，分别在收步与离地后接触站定防守人。
  if(cfg.finish==='dunk') game._dbg.startDunk(p,game._dbg.finPlan(p),'a2','side',1);
  else if(cfg.finish) game._dbg.startFinish(p,{mx:0,my:1,finishPick:{v:'normal'}},'planned','a1');
  if(mode==='loose'){
    carrier.hasBall=false;
    Object.assign(G.ball,{state:'loose',holder:-1,noPick:.4});
  }
  if(mode==='shoot'){
    game._dbg.startShot(carrier,{},'a1');
    pad[carrier.id].a1=true;
  }
  const a=p.action;
  function step(){
    if(cfg.finish) pad[0][a.btn]=a.inSteps||(a.type==='layup'&&a.t+1/120<a.ideal);
    A.step(pad,1/60);
  }
  step();
  // 从设定距离推进到首次接触，避免把后续离地判罚算进收步。
  if(cfg.gap)for(let i=1;i<15&&G.bumpT<10&&!a.cHit&&!a.chargeChecked&&a.inSteps&&G.phase==='live';i++)step();
  if(cfg.airLay)for(let i=1;i<60&&!a.cHit&&!a.cAir&&G.phase==='live';i++)step();
  const result={key,def,mode,seed,speed,action:a?.type,runner:!!cfg.runner,called:!!G.foulStop?.charge,offender:G.foulStop?.offender,victim:G.foulStop?.id,fall:d.knock==='fall'};
  draw?.(0,G);
  if(cfg.finish){
    result.checked=a.chargeChecked;
    result.gather=!!a.inSteps;
    result.height=p.z;
    result.startGap=r;
    result.airFirst=!!a.cAir&&!a.cHit&&p.z>.05;
    result.body=a.foulContact;
    Object.assign(pad[3],{mx:-1,sprint:true});
    for(let f=1;!draw&&f<100&&G.phase==='live';f++)step();
    result.defenderX=d.x;
    result.arm=!!a.shotTouches?.[d.id]?.side;
  }
  for(let f=1;f<=125&&(draw||result.called&&!result.caught);f++){
    T3.tick(1/60,{});
    if(G.phase==='check'&&!result.restart){
      result.restart=f; result.reason=G.banner?.text;result.side=G.off;
    }
    if(G.phase==='live'&&result.restart&&T3.holder()?.tm===1)result.caught??=f;
    draw?.(f,G);
  }
  result.stats=stats();
  result.carrierStats=[G.stats[carrier.id].pf||0,G.stats[carrier.id].tov];
  return result;
}
if(typeof module!=='undefined'){
  module.exports=chargeTrial;
  if(require.main===module){
    const assert=require('node:assert/strict');
    require('./brain-patience.cjs');
    require('../js/managerjump.js');
    const gather=seed=>chargeTrial(PH,{finish:true,def:'klay',seed});
    const clear=gather(335082),called=gather(713);
    assert(clear.checked&&!clear.called&&clear.body==null&&clear.defenderX < -4&&!clear.arm,JSON.stringify(clear));
    assert.deepEqual(clear.stats,[0,0,1,0,0],'未吹的合法收步接触不能在出手时反吹防守犯规');
    assert(called.checked&&called.called&&called.caught>called.restart);
    assert.deepEqual(called.stats,[1,1,0,0,0]);
    // 同速度同站位换人，控球化解与强行冲筐应当拉开。所有被吹的无球队员自行记账。
    function callsFor(cfg){
      const rows=Array.from({length:48},(_,i)=>chargeTrial(PH,{...cfg,seed:713+i*9037}));
      const calls=rows.filter(r=>r.called);
      console.log(cfg,calls.length,rows.length,calls[0]?.seed,rows.find(q=>!q.called)?.seed);
      for(const r of calls){
        assert(r.fall&&r.offender===0&&r.victim===3&&r.side===1&&r.reason==='进攻犯规'&&r.caught>r.restart, JSON.stringify(r));
        assert.deepEqual(r.stats,[1,1,0,0,0]);
        if(cfg.runner)assert.deepEqual(r.carrierStats,[0,0]);
      }
      if(cfg.gap)assert(rows.every(r=>r.gather && (cfg.gap<.9 || r.height>.05) && r.body==null),
        '收步边界与抬脚时只判一次，同一接触不能再记阻挡');
      if(cfg.airLay)assert(rows.every(r=>r.airFirst&&r.body==null),'离地接触只登记一次，未吹不得反记阻挡');
      if(cfg.finish)assert(rows.every(r=>r.action===cfg.finish && r.checked));
      return calls.length;
    }
    const guard=callsFor({key:'curry',def:'trae'}),power=callsFor({key:'lebron',def:'trae'});
    assert(guard<power/2&&power>0,'后卫间运球冲撞应少于强行突破');
    assert(callsFor({key:'curry'})<callsFor({key:'lebron'}));
    // 同一入场速度，再由实际冲刺输入加速。高防守提前站定时重型突破要更早收脚。
    const drive={key:'lebron',speed:2.8};
    const set=callsFor(drive), weak=callsFor({...drive,def:'trae'});
    assert(set>weak+20&&set<48);
    assert(callsFor({...drive,key:'giannis'})>weak+20);
    assert(callsFor({...drive,brain:false})>weak+20);
    assert.equal(callsFor({...drive,key:'curry'}),0);
    assert.equal(callsFor({...drive,speed:1.8}),0);
    for(const mode of ['late','rush','arc','protected','turn','side','clear','ordinary','off']){
      assert.equal(callsFor({...drive,mode}),0,mode);
    }
    for(const [finish,gap] of [['layup',.85],['layup',.90],['dunk',.95]]){
      assert(callsFor({key:'lebron',finish,gap})>24);
    }
    // 同一接触抽到未吹，后续要正常出手，不能再吹阻挡或撞人。
    for(const gap of [.85,.90]){
      const play=chargeTrial(PH,{key:'lebron',finish:'layup',gap,seed:777895});
      assert(play.gather&&play.checked&&!play.called&&play.body==null);
      assert.deepEqual(play.stats,[0,0,1,0,0]);
    }
    const setup={key:'lebron',def:'jgreen'};
    for(const finish of ['layup','dunk'])assert(callsFor({...setup,finish})>24);
    assert(callsFor({...setup,finish:'layup',airLay:true})>24);
    assert(callsFor({key:'lebron',runner:true})>0);
    assert.equal(callsFor({key:'lebron',runner:true,speed:2.8}),0);
    for(const mode of ['screen','loose','late','shoot','clear','ordinary','off']){
      assert.equal(callsFor({key:'lebron',runner:true,mode}),0,mode);
    }
    for(const cfg of [{},{key:'giannis'},{def:'curry'},{brain:false},{speed:2.8},...['side','late','rush','turn','retreat','protected','off','ordinary','clear','air','arc','post'].map(mode=>({mode}))]){
      const calls=callsFor(cfg);
      if(cfg.mode||cfg.speed)assert.equal(calls,0,JSON.stringify(cfg));
      else assert(calls>0&&calls<48,'强撞仍应有吹罚与未吹两种结果');
    }
  }
}
