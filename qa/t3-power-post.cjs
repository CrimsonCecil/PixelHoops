// 录像 13:21 的低位点，以及封路、同吨位、手感型内线的对照。Node 和浏览器共用场景。
(() => {
  const anchors = {
    low: {
      name:'2:09.25 · 奥尼尔对小贾',
      depthAge:1.09, postT:0.53,
      spots:[
        ['trae',-6.076,12.328,0,0,100,-4.208],
        ['reggiemiller',0.031,6.888,0,0,78.873,-1.697],
        ['jjj',1.674,10.052,0,0,80.842,4.809],
        ['curry',-6.973,11.872,0,0,100,1.779],
        ['lebron',0.016,5.418,0,0,100,-1.707],
        ['shaq',1.681,9.230,-1.363,1.441,94.368,5.204]
      ]
    },
    line: {
      name:'1:30 · 底线接近低位',
      depthAge:1.32, postT:0.20,
      spots:[
        ['trae',-5.988,12.399,0,0,100,8.795],
        ['reggiemiller',2.472,8.733,-3.845,-3.202,95.021,-2.455],
        ['jjj',1.760,9.899,-0.431,2.595,91.961,0.406],
        ['curry',-6.921,11.912,0,0,100,2.300],
        ['lebron',1.584,6.664,-4.219,-3.634,97.655,-2.431],
        ['shaq',3.094,10.579,1.293,3.007,81.675,7.351]
      ]
    }
  };
  function stage(P, mode, seed=17) {
    const {game,T3} = P, {G,t5:A} = game, H=A.HOOP, base=mode==='line'?anchors.line:anchors.low;
    const spots=base.spots.map(q=>q.slice());
    if(mode==='even') spots[2][0]='shaq';
    if(mode==='touch') spots[5][0]='sengun';
    if(mode==='double') {
      Object.assign(spots[0],{1:0.87,2:10.39,3:0,4:0});
      Object.assign(spots[1],{1:4.64,2:7.68,3:0,4:0});
    }
    T3.stop();game.seed(seed);
    T3.start({slots:spots.map(([arch],i)=>({arch,role:i===5?'cpu':'human'})),target:21,clock:24,local:2,opening:[6,5],replay:false,fouls:false});
    game.introEnd();
    Object.assign(G,{off:1,phase:'live',time:50,chk:null,lastShot:null,needClear:false,shotClock:14});
    G.players.forEach((p,i)=>{
      const [,x,y,vx,vy,stam,face]=spots[i];
      Object.assign(p,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,off:false,action:null,
        hasBall:i===5,post:i===5,dribDead:false,gather:false,cd:0,stun:0,gotT:50-base.depthAge});
    });
    const [trae,reggie,d,curry,bron,p]=G.players;
    const marks=new Map([[d,p],[trae,curry],[reggie,bron]]);
    for(const [q,o] of marks){q.opp=o;o.opp=q;}
    p.m3={m:'post',on:true,P:{post:1},at:49,leg:0,legAt:49};p.m3on='post';
    p.ai.plan='post';p.ai.postT=base.postT;p.sk.postT=base.postT;p.postEnd=G.time;
    if(mode==='ordinary') p.sk.cd=6;
    Object.assign(T3.T,{acquired:p.gotT,defTeam:0,marks,cover:null,lastPass:null,nextPass:49,nextPick:99,switchAt:99});
    Object.assign(G.ball,{state:'held',holder:p.id,x:p.x,y:p.y,z:1.18,dead:false,wasShot:false,noPick:0});
    game.seed(seed);
    const actions=[],startD=game.distHoop(p);
    let decision=null,begin=null;
    T3.T.decisionTest=x=>{if(x.player===p.id)decision=x;};
    function step(){
      const old=p.action;
      T3.tick(1/60,{});
      const a=p.action;
      if(a&&a!==old){
        const ev={t:+(G.time-50).toFixed(3),kind:a.type,v:a.v||a.kind,name:a.name||a.V?.name,d:+game.distHoop(p).toFixed(2),skill:a.skill||null,seal:!!a.seal};
        actions.push(ev);
        if(!begin&&['shot','dunk','layup'].includes(a.type))begin=ev;
      }
    }
    return {p,d,G,H,A,stageName:base.name,mode,step,actions,startD,get decision(){return decision;},get begin(){return begin;}};
  }
  function run(P,mode,seed=17){
    const S=stage(P,mode,seed),{G,p}=S;
    let key=null,pass=null,lastChoice=null,deep=S.startD,firstBack=null;
    for(let i=0;i<240;i++){
      S.step();
      if(S.decision?.choice==='backDown'&&!firstBack)firstBack=+(G.time-50).toFixed(3);
      if(S.decision?.reason)lastChoice=S.decision.reason;
      if(p.hasBall)deep=Math.min(deep,P.game.distHoop(p));
      if(!key&&G.ball.state==='pass'){
        key='pass';const t=P.T3.T.pass;pass={to:t?.to?.arch.key||null,t:+(G.time-50).toFixed(3)};
        break;
      }
      if(S.begin&&!key)key=S.begin.kind;
      if(key&&G.lastShot){break;}
    }
    const shot=G.lastShot;
    return {kind:key,deep:+deep.toFixed(2),initial:+S.startD.toFixed(2),firstBack,begin:S.begin,pass,lastChoice,
      shot:shot&&{name:shot.name,made:shot.made,blocked:shot.blocked,reason:shot.reason},move:S.actions.filter(x=>x.kind==='move'),holder:G.ball.holder};
  }
  const QA={stage,run};
  if(typeof module==='object')module.exports=QA;else window.PowerPostQA=QA;
})();
if(typeof require==='function'&&require.main===module){
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{execFileSync}=require('node:child_process');
  const args=process.argv.slice(2),before=args.indexOf('--before'),tune=args.indexOf('--profile');
  const ctx=vm.createContext({console,performance:{now:()=>0},setTimeout(){},clearTimeout(){},addEventListener(){},navigator:{getGamepads:()=>[]}});
  ctx.window=ctx;ctx.Math=Object.assign(Object.create(Math),{random:()=>0.475});
  ctx.PH={input:{endTick(){},read:()=>ctx.PH.game.t5.zeroInp()}};
  for(const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3']){
    const file='js/'+name+'.js',src=before>=0?execFileSync('git',['show',args[before+1]+':'+file],{encoding:'utf8',maxBuffer:8e6}):fs.readFileSync(file,'utf8');
    vm.runInContext(src,ctx,{filename:file});
  }
  if(tune>=0)ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(path.resolve(args[tune+1]),'utf8')));
  const results={};
  for(const name of ['low','line','ordinary','double','even','touch'])
    results[name]=module.exports.run(ctx.PH,name,name==='low'?23930:17);
  if(before<0){
    const assert=require('node:assert/strict'),{low,line,ordinary,double,even,touch}=results;
    assert(low.firstBack!=null&&low.begin?.kind==='dunk'&&low.begin.d<2.75&&low.initial-low.begin.d>0.75,
      '录像低位站位先真实顶深再扣，不能按投篮键早出手');
    assert(low.begin.skill==='shaq'&&low.shot?.made&&line.begin?.kind==='dunk','专属技能仍走原门槛，底线能继续顶深');
    assert(ordinary.firstBack!=null&&ordinary.begin?.kind==='dunk'&&!ordinary.begin.skill&&ordinary.shot?.made,
      '技能冷却时仍能沉底或站扣');
    assert(double.firstBack===null&&double.pass?.to==='curry','协防占住进筐路线，出给空位射手');
    assert(even.firstBack===null,'同吨位单防不启动强吃路线');
    assert(touch.firstBack===null&&['shot','layup'].includes(touch.begin?.kind),'手感型中锋走技术终结，不启动强吃');
  }
  console.log(JSON.stringify(results,null,2));
}
