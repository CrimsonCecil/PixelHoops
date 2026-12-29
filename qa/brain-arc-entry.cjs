// node qa/brain-arc-entry.cjs [--profile C1.json]
// 经理人「迈克尔·库珀等 12-29 19:17 (2)」第 4530 帧。接球前一拍，纳什分到右翼。
// 录像没有剩余进攻时间、传球质量、随机种子和视野记忆，分组重建，不回填投篮选择。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const sun='y2005PHO_hstoudam01';
const positions=[
  [-1.032,10.934,-1.941,1.916,-4.045,86.477],
  [-5.303,10.85,2.99,-6.217,5.161,83.869],
  [.14,11.057,5.341,-3.475,-6.842,85.321],
  [-2.26,11.531,0,0,.478,88.745],
  [-5.664,8.341,1.692,-4.758,5.054,87.441],
  [5.101,7.268,0,0,4.097,88.824]
];
function play(key=sun,mode='tape',side=1,clock=16,quality=.7,seed=1917) {
  start(['hcoopemi01','mccollum','bwallace','y2005PHO_nash','y2005PHO_hmariosh01',key],'auto',seed,21);
  A.checkStep(2);
  const P=G.players,h=P[5],time=156.05,marks=new Map();
  assert(h.arch.key===key,key);
  Object.assign(G,{phase:'live',time,off:1,score:[12,11],shotClock:clock,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null,lastShot:null});
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=positions[i],opp=P[(i+3)%6];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,stam,opp,speed:Math.hypot(vx,vy),
      z:0,vz:0,cd:0,stun:0,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false});
    Object.assign(p.ai,{hx:opp.x,hy:opp.y});
    if(i<3)marks.set(p,opp);
  });
  const place=(i,x,y)=>Object.assign(P[i],{x:x*side,y,vx:0,vy:0,speed:0});
  if(mode==='empty'){place(0,-5.8,7.3); place(1,-5,4);place(2,-1.2,5.2);}
  if(mode==='drop')place(2,1.25,11.45);
  if(mode==='cutoff')place(2,4.08,8.25);
  if(mode==='mid')place(5,4,8.35);
  if(mode==='corner')place(5,6.8,12.3);
  Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:time,defTeam:0,nextPass:time-.5,nextPick:time+.7,cover:null,swap:null,
    lastPass:{from:P[3],to:h,at:time,kind:'chest',fromSpot:{x:P[3].x,y:P[3].y}},
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  Object.assign(h,{gotT:time,passCatchT:time,catchT:time,catchHold:true,catchDribbled:false,gaUsed:false,
    dribDead:false,gather:false,cd:0,passQuality:quality});
  T.brain.reset();game.seed(seed);
  const dist=()=>+game.distHoop(h).toFixed(2),row={key,mode,side,clock,three:h.r.three,mid:h.r.mid,start:dist()};
  for(let j=0;j<240&&G.phase==='live'&&G.off===1;j++){
    T3.tick(1/60,{});
    const c=T.brain.last?.[5],a=h.action;
    if(!j)row.first=c?.route||c?.kind;
    if(!row.kind&&['shot','layup','dunk'].includes(a?.type))Object.assign(row,{at:dist(),frame:j,kind:a.type==='shot'?a.v:a.type});
    if(T.pass?.from===h)row.pass=T.pass.to.id;
    if(!h.hasBall){
      row.end=dist();row.pts=G.ball.shot?.pts;row.fga=G.stats[5].fga;
      if(row.pass!=null){
        for(let k=0;k<85&&T.pass;k++)T3.tick(1/60,{});
        row.caught=P[row.pass].hasBall;
      }
      break;
    }
  }
  return row;
}
// BEGIN
function check(stock=false) {
  const rows=[];
  const sample=(...args)=>{const r=play(...args);rows.push(r);return r};
  const step=r=>r.first==='forward' || r.first==='clear';
  const two=r=>step(r)&&r.frame>1&&r.kind==='pullup'&&r.at<r.start-.25&&r.pts===2&&r.fga===1;
  const catchThree=r=>r.first==='shot'&&r.frame===0&&r.pts===3&&r.fga===1;
  for(const side of [1,-1]){
    const shot=sample(sun,'tape',side,16,.7,1);
    // 默认配置右侧回追能封住离手，进线后应传给空位纳什。广州 C1 在同一位置可以完成两分。
    if(stock&&side===1)assert(step(shot)&&shot.end<6.4&&!shot.kind&&shot.pass===3&&shot.caught,JSON.stringify(shot));
    else assert(two(shot),JSON.stringify(shot));
    const drop=sample(sun,'drop',side,16,.7,1);
    assert(two(drop),JSON.stringify(drop));
    for (const key of [sun,'y2006PHO_hstoudam01','y2008PHO_hstoudam01']) {
      const r=sample(key,'tape',side,12,.95);
      assert(step(r)&&r.pts!==3&&r.end<r.start-.5&&(r.pass!=null||r.fga),JSON.stringify(r));
    }
    const empty=sample(sun,'empty',side);
    assert(empty.first==='clear'&&['dunk','layup'].includes(empty.kind)&&empty.end<2&&empty.fga,JSON.stringify(empty));
    const closed=sample(sun,'cutoff',side);
    assert(!step(closed)&&closed.pass!=null&&closed.pts!==3,JSON.stringify(closed));
    const corner=sample(sun,'corner',side);
    assert(two(corner),JSON.stringify(corner));
    const mid=sample(sun,'mid',side);
    if(stock&&side===1)assert(mid.frame===0&&mid.pass===3&&mid.caught&&!mid.fga,JSON.stringify(mid));
    else assert(mid.frame===0&&mid.pts===2,JSON.stringify(mid));
    const keep=sample(sun,'mid',side,16,.7,1);
    assert(keep.frame===0&&keep.pts===2,JSON.stringify(keep));
    const late=sample(sun,'tape',side,.8);
    assert(catchThree(late),JSON.stringify(late));
    for(const key of ['curry','simons','jokic','wemby']){
      const r=sample(key,'tape',side);
      assert(catchThree(r),JSON.stringify(r));
    }
    const limited=sample('gobert','tape',side);
    assert(limited.pass!=null && !limited.kind,JSON.stringify(limited));
  }
  T3.stop();PH.manager.cancel();
  return rows;
}
console.table(check(!process.argv.includes('--profile')));
