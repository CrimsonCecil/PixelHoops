// node qa/brain-clear-look.cjs [--profile C1.json]。浏览器启动经理人阵容后可直接调用 ClearLookQA.run(PH)。
(function () {
  'use strict';
  const assert = (ok, detail) => { if (!ok) throw Error(JSON.stringify(detail)); };
  // 经理人录像。过线/接球瞬间的 x、y、速度、朝向、体力。清球另取前 0.4 秒的持球人位置与朝向。
  const frames = {
    8128: [[-4.291,7.124,-3.541,-1.798,9.766,73.387],[2.928,5.934,0,0,3.388,78.102],[-2.647,7.56,-2.576,-5.565,4.251,60.198],[1.857,8.174,2.445,1.16,-12.123,77.848],[2.811,7.046,-6.977,.834,-3.261,75.703],[-1.371,10.289,-2.051,-2.842,3.411,63.843]],
    4005: [[-.117,5.648,.949,-2.822,5.037,83.732],[-4.863,9.076,-2.102,-4.321,-2.024,89.127],[2.732,9.363,3.723,-2.686,-6.908,89.579],[-4.209,10.663,-.313,-4.915,-1.634,49.3],[-.961,7.993,3.805,-5.908,5.285,81.625],[1.46,10.891,1.085,-1.254,3.827,88.931]],
    2639: [[-1.762,5.769,0,0,-4.926,92.273],[-5.811,7.279,.11,.502,-12.915,92.223],[.699,10.561,3.57,-2.387,-.591,79.514],[-3.399,9.388,-3.409,-2.981,-2.423,92.351],[-2.094,8.209,4.505,-2.214,-.642,91.007],[.048,12.157,.852,-1.172,5.221,74.234]],
    6037: [[3.51,6.458,-.309,.526,17.077,82.699],[-5.706,7.228,0,0,4.951,83.014],[-.568,9.26,4.124,-1.241,-6.603,72.144],[-4.199,8.585,-3.386,-3.008,10.151,82.757],[2.216,8.318,3.534,-4.555,11.603,83.258],[-.738,11.199,1.21,-1.893,4.917,31.121]]
  };
  const approach = {8128:[-1.884,7.404,9.423],4005:[-.832,7.774,5.022]};
  function trial(PH, id, key='rsheppard', mode='', seed=721) {
    const {game:g,T3:t,manager:m}=PH, {G,t5:A}=g, {T}=t;
    const keys=[key,'draymond','gobert','mccollum','daniels','ejiofor'];
    t.stop(); m.cancel(); g.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
    const {config,bench}=m.begin();
    t.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
    A.checkStep(2);
    const P=G.players,p=P[0],marks=new Map(),side=mode==='mirror'?-1:1,from=approach[id];
    Object.assign(G,{time:30,phase:'live',off:0,shotClock:18,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
    function place(u) {
      frames[id].forEach(([x,y,vx,vy,face,stam],i)=>{
        if(i===0&&from) {
          x=from[0]+u*(x-from[0]);y=from[1]+u*(y-from[1]);face=from[2]+u*(face-from[2]);
        }
        const q=P[i],opp=P[(i+3)%6];
        Object.assign(q,{x:side*x,y,vx:side*vx,vy,face:side<0?Math.PI-face:face,stam,z:0,vz:0,stun:0,opp,speed:Math.hypot(vx,vy),
          cd:0,action:null,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
        if(i>=3)marks.set(q,opp);
      });
    }
    place(0); P.forEach(q=>q.hasBall=false);
    Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',dead:false,holder:-1,wasShot:false});
    A.pickup(p);
    Object.assign(T,{marks,acquired:from?29:30,defTeam:1,nextPass:from?30.42:29.7,nextPick:29.5,cover:null,swap:null,
      lastPass:from?null:{from:P[1],to:p,at:30},pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
    Object.assign(p,{gotT:T.acquired,catchDribbled:!!from,passCatchT:from?null:30,gaUsed:true,gather:false,dribDead:false,post:false,cd:0});
    G.needClear=!!from;
    if(from) {
      // 录像没有存视线。只重建过线前的转头时间，清球由比赛时钟和规则判定。
      for(let n=mode==='short'?23:0;n<=24&&G.needClear;n++){
        place(n/24);
        t.tick(1/60,{});
        assert(p.hasBall&&!p.action&&!G.stats[0].fga,{id,key,n,mode,phase:'clear'});
      }
      assert(!G.needClear&&G.clearOk!=null,{id,key,mode,clear:G.clearOk});
    }
    place(1);
    if(mode==='tight') Object.assign(P[5],{x:p.x+.58,y:p.y+.86,vx:0,vy:0,speed:0});
    if(mode==='far') Object.assign(p,{x:-6,y:5.3});
    if(mode==='reset') T.brain.reset();
    if(mode==='short') Object.assign(P[5],{x:0,y:11.5,vx:0,vy:0,speed:0});
    g.seed(seed);
    const row={id,key,mode},start=g.distHoop(p);
    for(let i=0;i<270&&G.phase==='live'&&G.off===0;i++) {
      t.tick(1/60,{});
      const c=T.brain.last?.[0];
      row.first??=c?.route||c?.kind;
      if(c?.route==='clearLook')row.wait=(row.wait||0)+1;
      if(p.action?.type==='shot')row.jump??=i;
      if(!p.hasBall||G.stats[0].fga||T.pass?.from===p) {
        Object.assign(row,{frame:i,action:G.lastShot?.name||'pass',contest:G.lastShot?.contest,tpa:G.stats[0].tpa,
          points:G.ball.shot?.pts,depth:+g.distHoop(p).toFixed(2),travel:+(start-g.distHoop(p)).toFixed(2)});
        break;
      }
    }
    return row;
  }
  function run(PH) {
    const sample=(...args)=>trial(PH,...args);
    const open=['rsheppard','klay','curry'].map(k=>sample(8128,k));
    open.push(sample(8128,'rsheppard','mirror'),sample(2639));
    const counter=[sample(4005),sample(6037),sample(8128,'rsheppard','tight'),sample(8128,'rsheppard','far')];
    const other=['giannis','gobert','draymond','hrosede01'].map(k=>sample(8128,k));
    const short=sample(8128,'rsheppard','short'),reset=sample(8128,'rsheppard','reset');
    for(const r of open)assert(r.jump<8&&r.tpa===1&&r.points===3&&r.depth>6.75&&r.contest<.3,r);
    for(const r of counter)assert(!(r.jump<10),r);
    for(const r of other)assert(!(r.jump<10)&&r.first!=='clearLook',r);
    assert(other[0].travel>1&&other[1].action==='pass',other);
    assert(short.wait>0&&short.wait<=24&&short.tpa===1,short);
    assert(reset.first==='clearLook'&&reset.wait<=24,reset);
    PH.T3.stop(); PH.manager.cancel();
    return [...open,...counter,...other,short,reset];
  }
  if(typeof module==='object')module.exports={trial,run};
  else window.ClearLookQA={trial,run};
})();
if(typeof module==='object'&&require.main===module) {
  const {start}=require('./brain-teamwork.cjs'),opt=process.argv.indexOf('--games');
  if(opt<0) console.table(module.exports.run(PH));
  else {
    // 与原版跑相同的十组种子。记录实际投篮，空位筛选只用于赛后对照。
    const {game:g,T3}=PH,{G}=g,n=Number(process.argv[opt+1]);
    const keys=['rsheppard','draymond','gobert','mccollum','daniels','ejiofor'];
    const totals={fga:0,fg:0,tpa:0,tp:0,ina:0,tov:0,open:0,open3:0,blocked:0,time:0};
    const blocks=()=>G.stats.slice(3).reduce((a,q)=>a+q.blk,0);
    for(let j=0;j<n;j++){
      start(keys,'auto',19201+799*j,21);
      const p=G.players[0];
      let look=null;
      for(let i=0;i<52000&&G.phase!=='over';i++){
        const need=G.needClear,count=G.stats[0].tpa,b=blocks(),held=p.hasBall||G.ball.shot?.shooter===0;
        T3.tick(1/60,{});
        if(held&&blocks()>b)totals.blocked++;
        if(need&&!G.needClear&&p.hasBall&&g.isThree(p.x,p.y)){
          const gap=Math.min(...G.players.slice(3).map(q=>Math.hypot(q.x-p.x,q.y-p.y)));
          if(gap>3&&g.distHoop(p)<7.55){look=i;totals.open++;}
        }
        if(look!=null){
          if(G.stats[0].tpa>count)totals.open3++;
          if(!p.hasBall||i-look>85)look=null;
        }
      }
      if(G.phase!=='over')throw Error('未结束的比赛 '+j);
      for(const k of ['fg','fga','tp','tpa','ina','tov'])totals[k]+=G.stats[0][k];
      totals.time+=Math.round(G.time);
    }
    console.log(totals);
  }
}
