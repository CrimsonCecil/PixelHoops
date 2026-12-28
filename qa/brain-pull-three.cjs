// node qa/brain-pull-three.cjs [--profile C1.json] [--games 10]
// 经理人 12-28 19:39，运球后首次取得有效出手窗口的第 2812 帧。坐标、速度、朝向、体力、失衡剩余时间。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs'),{game:g,T3}=PH,{G,t5:A}=g,{T}=T3;
const frame=[
  [1.67,6.411,0,0,5.823,92.315,.242],[-3.26,7.801,-.821,-1.302,2.671,92.471,0],[-4.073,9.469,-2.61,3.777,8.459,92.712,0],
  [3.592,5.803,3.875,4.767,-5.402,91.367,0],[-5.198,9.487,-3.96,5.464,-10.37,82.889,0],[-4.059,6.745,3.53,-3.031,12.003,92.131,0]
];
const roster=key=>['rsheppard','gordon','gobert',key,'pjw','moussacisse'];
function trial(key,mode='normal'){
  start(roster(key),'auto',121,11);
  A.checkStep(2);
  const P=G.players,p=P[3],marks=new Map(),side=mode==='mirror'?-1:1;
  Object.assign(G,{time:30,phase:'live',off:1,shotClock:15,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  P.forEach((q,j)=>{
    const [x,y,vx,vy,face,stam,stun]=frame[j],opp=P[(j+3)%6];
    Object.assign(q,{x:side*x,y,vx:side*vx,vy,face:side<0?Math.PI-face:face,stam,stun,z:0,vz:0,opp,
      speed:Math.hypot(vx,vy),cd:0,action:null,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
    if(j<3)marks.set(q,opp);
  });
  if(mode==='tight')Object.assign(P[0],{x:p.x-.55,y:p.y+.77,stun:0});
  if(mode==='closing')Object.assign(P[0],{stun:0,vx:6.5,vy:0,speed:6.5});
  if(mode==='help')Object.assign(P[1],{x:p.x+.32,y:p.y+2.3,stun:0,vx:0,vy:-5,speed:5});
  if(mode==='deep')p.y-=2;
  if(mode==='line')Object.assign(p,{x:3.829,y:6.635,vx:-.298,vy:6.426,speed:6.43});
  if(mode==='overshoot'){
    // 防守人仍在视野中，按旧 .062 秒预测尚在线外，真实收脚会落到 6.73 米。
    Object.assign(p,{x:0,y:5.275,vx:0,vy:6.2,speed:6.2,face:Math.PI/2});
    Object.assign(P[0],{x:-2.6,y:5.775});
  }
  Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',dead:false,holder:-1,wasShot:false});
  A.pickup(p);
  Object.assign(T,{marks,acquired:29.5,defTeam:0,nextPass:29.75,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(p,{gotT:29.5,catchDribbled:true,passCatchT:null,gaUsed:true,gather:false,dribDead:false,post:false,cd:0,
    mvEndT:30-4/30,lastMoveT:30-4/30,lastMove:'cross'});
  G.needClear=false;
  g.seed(121);
  const row={key,mode};
  for(let j=0;j<115&&G.phase==='live'&&G.off===1;j++){
    T3.tick(1/60,{});
    const c=T.brain.last?.[3];
    row.first??=c?.route||c?.kind;
    if(p.action?.type==='shot'&&row.jump==null)Object.assign(row,{jump:j,at:g.distHoop(p)});
    if(!p.hasBall||G.stats[3].fga)break;
  }
  return {...row,tpa:G.stats[3].tpa,pts:G.ball.shot?.pts,contest:G.lastShot?.contest};
}
const positives=[trial('kyrie'),trial('kyrie','mirror'),trial('curry')];
const others=['tight','deep','closing','help','line','overshoot'].map(m=>trial('kyrie',m)).concat(trial('gobert'),trial('giannis'));
console.table([...positives,...others]);
for(const r of positives)assert(r.first==='shot'&&r.jump===0&&r.at>6.75&&r.tpa===1&&r.pts===3&&r.contest<.5,JSON.stringify(r));
for(const r of others)assert(r.first!=='shot'&&!(r.jump<4),JSON.stringify(r));
const opt=process.argv.indexOf('--games');
if(opt>=0){
  const result={fga:0,tpa:0,ina:0};
  for(let i=0;i<Number(process.argv[opt+1]);i++){
    start(roster('kyrie'),'auto',19201+799*i,11);
    for(let j=0;j<26000&&G.phase!=='over';j++)T3.tick(1/60,{});
    assert.equal(G.phase,'over');
    for(const k of Object.keys(result))result[k]+=G.stats[3][k];
  }
  console.log(result);
}
T3.stop();PH.manager.cancel();
