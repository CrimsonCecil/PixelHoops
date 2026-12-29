// node qa/brain-board-outlet.cjs [--profile C1.json]
// 同一次出手交换弱侧后卫，再交换防守站位。只给初始来球，之后按真实比赛逐帧移动、争板、传投。
'use strict';
function boardRoles(PH,start) {
  const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const check=(ok,r)=>{if(!ok)throw Error(JSON.stringify(r))};
  const rows=[];
  function setup(keys,spots,side,off=0) {
    start(keys,'auto',624273,21);
    A.checkStep(2);
    const P=G.players,marks=new Map();
    Object.assign(G,{time:15,phase:'live',off,score:[0,0],shotClock:17,chk:null,intro:null,banner:null,
      needClear:false,clearOk:null,lastShot:null,tape:null});
    P.forEach((p,i)=>{
      const [x,y]=spots[i],opp=P[(i+3)%6];
      Object.assign(p,{x:x*side,y,z:0,vx:0,vy:0,vz:0,stam:91,face:Math.atan2(A.HOOP.y-y,-x*side),speed:0,stun:0,
        cd:0,hasBall:false,opp,prev:A.zeroInp(),action:null,post:false,screen3:false,dribDead:false,gather:false,off:false});
      if(p.tm!==off)marks.set(p,opp);
    });
    P.forEach(p=>Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y}));
    Object.assign(T,{marks,acquired:14.6,defTeam:1-off,guardFrames:[],screenMarks:new Map(),board:null});
    T.brain.reset();
    return P;
  }
  function board(key,side,defense,near,made=false) {
    const id=defense?3:0;
    const keys=['jmurray','booker','jokic','jmurray','lavine','duren'];
    keys[id]=key;
    const guard=near?[4.18,9.13]:[5.8,7.45];
    const spots=[guard,[-5.25,9.2],[.88,11.72],guard,[-3.78,11.15],[-.25,11.4]];
    spots[id]=[3.5,10.15];
    const p=setup(keys,spots,side)[id], range=game.distHoop(p);
    Object.assign(G.ball,{state:'shot',x:-4.9*side,y:9.4,z:3,vx:5.6*side,vy:3.4,vz:5.5,holder:-1,dead:false,
      wasShot:false,lastTouch:1,noPick:0,shot:{kind:'shot',shooter:1,d:6.16,t:.08,T:.91,made,pts:2}});
    const row={key,side,defense,near,made};
    for(let i=0;i<32;i++) {
      T3.tick(1/60,{});
      const b=T.board, lane=b?.lanes?.[id];
      check(b && b.attack!==p && b.defend!==p,row);
      check(!lane || game.isThree(lane.x,lane.y),row);
      if(!i)row.role=lane?'out':b.follow.includes(p)?'follow':b.seal?.p===p?'seal':'other';
      if(i===7)row.first=[p.x,p.y];
    }
    row.inward=+(range-game.distHoop(p)).toFixed(3);
    row.arc=game.isThree(p.x,p.y);
    rows.push(row);
    return row;
  }
  // 同侧两名射手都在向弧顶接应。只看预定终点会漏掉跑过队友身前的碰撞。
  function twoWings(side,off) {
    const key=off?'hield':'blopez', shooter=off?4:2;
    const [a,b]=setup(['curry',key,'gobert','jmurray','hopkins','jokic'],
      [[6.62,8.74],[5.2,5.5],[.28,11.59],[.78,8.35],[-5.9,6.6],[.5,10.6]],side,off);
    Object.assign(G.ball,{state:'shot',x:-4.9*side,y:7.7,z:3,vx:5.6*side,vy:5.4,vz:5.5,holder:-1,dead:false,
      wasShot:false,lastTouch:shooter,noPick:0,shot:{kind:'shot',shooter,d:6.8,t:.08,T:.91,made:false,pts:3}});
    const row={key,side,off,minGap:dist(a,b),outside:0};
    for(let f=0;f<48;f++){
      T3.tick(1/60,{});
      check(T.board?.lanes?.[a.id] && T.board.lanes[b.id],row);
      row.minGap=Math.min(row.minGap,dist(a,b));
      if(game.isThree(a.x,a.y) && game.isThree(b.x,b.y))row.outside++;
    }
    check(row.minGap>2 && row.outside===48,row);
    rows.push(row);
  }
  function catchLook(key,side,close,stance) {
    const guard=stance ? (stance==='front'?[0,7.4]:[-Math.sqrt(4-.48**2),5.88]) : [0,close?6.35:9.05];
    const [p,q,,d]=setup([key,'bridges','mrobinson','jmurray','lavine','duren'],
      [[0,stance?5.4:5.25],[-5.4,7],[1.2,11.3],guard,[-5.4,7.9],[1.4,12.21]],side);
    if(stance)Object.assign(d,{stance:true,face:Math.atan2(p.y-d.y,p.x-d.x)});
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false,shot:null,x:p.x,y:p.y,z:1});
    A.pickup(p);
    p.passCatchT=G.time; p.passQuality=.94; p.catchDribbled=false;
    T.lastPass={from:q,to:p,at:G.time,catchDist:game.distHoop(p),catchGap:dist(p,p.opp),b:0};
    const row={key,side,close,stance,jump:null,pass:null};
    for(let f=0;f<70;f++) {
      T3.tick(1/60,{});
      if(!f)row.risk=T.brain.last[0].options.find(o=>o.kind==='shot')?.closeRisk;
      if(p.action?.type==='shot')row.jump??=f;
      if(T.pass?.from===p){row.pass=f;break}
      if(G.stats[p.id].fga)break;
    }
    row.threes=G.stats[p.id].tpa;
    rows.push(row);
    check(close?!(row.jump!=null && row.jump<8):row.jump!=null && row.jump<8 && row.threes===1,row);
    return row;
  }
  const curry=game.playProfile(game.ARCH.curry), rush=game.playProfile(game.ARCH.hwestbru01);
  check(curry.outlet>rush.outlet && curry.threeShot>rush.threeShot && rush.crash>curry.crash && rush.protect>curry.protect,{curry,rush});
  for(const side of [1,-1]) {
    for(const defense of [false,true]) for(const near of [false,true]) {
      const shooter=board('curry',side,defense,near);
      const guard=board('hwestbru01',side,defense,near);
      check(shooter.role==='out' && shooter.inward<-.9,shooter);
      check(['follow','seal'].includes(guard.role) && guard.inward>.7,guard);
      const other=board('curry',side,defense,near,true);
      check(shooter.first.every((v,i)=>v===other.first[i]),[shooter,other]);
    }
    for(const key of ['curry','klay','hield'])for(const close of [false,true])catchLook(key,side,close);
    // 同样两米，正面举手能封住出手线，侧面扑救则还有收脚接投时间。
    const front=catchLook('klay',side,true,'front'), flank=catchLook('klay',side,false,'flank');
    check(front.risk>flank.risk,[front,flank]);
    for(const off of [0,1])twoWings(side,off);
  }
  T3.stop();
  return rows;
}
if(typeof module!=='undefined') {
  module.exports={boardRoles};
  if(require.main===module){
    const {start}=require('./brain-teamwork.cjs');
    const results=boardRoles(PH,start);
    console.log('PASS 攻防篮板、左右镜像、来球不可预知、接投与贴防',results.length);
    if(process.argv.includes('--json'))console.log(JSON.stringify(results));
  }
}
