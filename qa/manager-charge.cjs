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
  const [p,,,d]=G.players,y=cfg.finish?10.3:mode==='arc'?11.6:7.4,r=cfg.finish ? .82 : K.bdR-.01;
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
  Object.assign(G.ball,{state:'held',holder:p.id,x:p.x,y:p.y,z:1,lastTouch:p.id,dead:false});
  const stats=()=>[G.stats[0].pf||0,G.stats[0].tov,G.stats[0].fga,G.stats[0].fta||0,G.stats[3].pf||0];
  game.seed(seed);
  const pad=G.players.map(()=>A.zeroInp());
  Object.assign(pad[0],{my:1,sprint:true,post:mode==='post'});
  // 收步第一拍撞上已占位的防守人，随后防守人向左离开。
  if(cfg.finish) game._dbg.startFinish(p,{mx:0,my:1,finishPick:{v:'normal'}},'planned','a1');
  const a=p.action;
  function step(){
    if(cfg.finish) pad[0][a.btn]=a.inSteps||(a.type==='layup'&&a.t+1/120<a.ideal);
    A.step(pad,1/60);
  }
  step();
  const result={key,def,mode,seed,speed,called:!!G.foulStop?.charge,offender:G.foulStop?.offender,victim:G.foulStop?.id,fall:d.knock==='fall'};
  if(cfg.finish){
    result.checked=a.chargeChecked;
    result.body=a.foulContact;
    Object.assign(pad[3],{mx:-1,sprint:true});
    for(let f=1;f<100&&G.phase==='live';f++)step();
    result.defenderX=d.x;
    result.arm=!!a.shotTouches?.[d.id]?.side;
  }
  draw?.(0,G);
  for(let f=1;f<=125&&(draw||result.called&&!result.caught);f++){
    T3.tick(1/60,{});
    if(G.phase==='check'&&!result.restart){
      result.restart=f; result.reason=G.banner?.text;result.side=G.off;
    }
    if(G.phase==='live'&&result.restart&&T3.holder()?.tm===1)result.caught??=f;
    draw?.(f,G);
  }
  result.stats=stats();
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
    for(const cfg of [{},{key:'giannis'},{def:'curry'},{brain:false},{speed:2.8},...['side','late','rush','turn','retreat','protected','off','ordinary','clear','air','arc','post'].map(mode=>({mode}))]){
      const rows=Array.from({length:48},(_,i)=>chargeTrial(PH,{...cfg,seed:713+i*9037}));
      const calls=rows.filter(r=>r.called);
      console.log(cfg,calls.length,rows.length,calls[0]?.seed,rows.find(q=>!q.called)?.seed);
      if(cfg.mode||cfg.speed)assert.equal(calls.length,0,JSON.stringify(cfg));
      else assert(calls.length>0&&calls.length<rows.length,'强撞仍应有吹罚与未吹两种结果');
      for(const r of calls){
        assert(r.fall&&r.offender===0&&r.victim===3&&r.side===1&&r.reason==='进攻犯规'&&r.caught>r.restart, JSON.stringify(r));
        assert.deepEqual(r.stats,[1,1,0,0,0]);
      }
    }
  }
}
