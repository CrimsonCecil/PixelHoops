// node qa/brain-pull-three.cjs [--profile C1.json] [--games 10] [--step] [--form file]
'use strict';
const assert=require('node:assert/strict');
const {start,stage}=require('./brain-teamwork.cjs'),{game:g,T3}=PH,{G,t5:A}=g,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
// 12-28 普里查德一场的第 4483 帧（30Hz）。洗球后按录像还原六人的位置、速度、朝向和体力。
// 录像未保存输入种子和战术，分别从自动进攻和单打重新读防。洗球不享受队友传球加成。
const topCatch = [
  [.03,4.65,1.189,-.004,1.572,91.043],[-6.778,9.002,.83,-.141,1.571,90.654],[6.78,9.002,-.76,-.128,1.571,90.444],
  [0,6.978,.003,-.872,-1.565,86.4],[-6.115,10.931,.209,-.77,-1.571,87.322],[6.112,10.93,-.311,-.804,-1.571,87.147]
];
// 另一组用同阵容摆长两分。只给初始站位，接下来由双方引擎执行，分别数实际后撤、跨线和投篮记账。
function stepTrial({key='pritchard',receive=false,depth=5.6,gap=3.8,vy=2,mode='',tape=false,attack='auto'}={}) {
  const keys=[key,'butler','cardwell','drusmith','keshadjohnson','giannis'];
  const y=A.HOOP.y-depth;
  const at=tape ? topCatch : [[0,y],[-5.6,9.1],[5.6,9.1],[0,y+gap,0,vy],[-5.12,9.6],[5.12,9.6]];
  return stage({keys,at,attack,seed0:721,run(){
    const [h,,from,d,,helper]=G.players;
    if(tape) {
      G.players.forEach((p,i)=>Object.assign(p,{face:at[i][4],stam:at[i][5]}));
      Object.assign(G,{time:158.05,score:[9,11],shotClock:24});
      A.pickup(h);
      G.needClear=false;
      Object.assign(T,{acquired:G.time,nextPass:G.time+1.4,nextPick:G.time+2.5});
      T.brain.receiveCheck(h);
      for(const [q,m] of T.marks)Object.assign(q.ai,{hx:m.x,hy:m.y,rx:null,stealPlan:null});
      if(mode==='drop')Object.assign(d,{vy:3,speed:Math.hypot(d.vx,3)});
    }
    if(receive){
      A.pickup(h);
      G.needClear=false;
      Object.assign(h,{passCatchT:G.time,catchT:G.time,catchHold:true,passQuality:.7});
      T.lastPass={from,to:h,at:G.time,kind:'chest',fromSpot:{x:from.x,y:from.y}};
      T.nextPick=G.time+.7;
      assert(h.gather && !h.dribDead && !h.gaUsed && !h.catchDribbled,'从真实接球合球状态开始');
    }
    if(mode==='trap')Object.assign(helper,{x:-.8,y:y+1.1});
    if(mode==='dead')Object.assign(h,{gather:true,dribDead:true});
    if(mode==='clock')G.shotClock=1.2;
    if(mode==='tired')h.stam=8;
    const r={key,receive,mode,steps:0,moves:0};
    for(let f=0;f<150 && G.phase==='live' && h.hasBall;f++){
      const a=h.action, held=h.gather, inside=!g.isThree(h.x,h.y);
      T3.tick(1/60,{});
      const b=h.action,c=T.brain.last?.[0];
      if(!c) {assert.notEqual(G.phase,'live');break;}
      r.first??=c.route||c.kind;
      if(c.kind==='handle')assert(!held,'合球期间不能按运招键');
      if(a===b)continue;
      if(a?.kind==='stepback' && r.end==null) {
        r.end=f;
        r.landed=g.isThree(h.x,h.y);
        r.depth=+g.distHoop(h).toFixed(2);
        r.inRange=g.distHoop(h)<=A.deepStart(h);
      }
      if(b?.type==='move'){
        r.moves++;
        if(b.kind==='stepback'){
          r.steps++;
          if(r.steps===1)Object.assign(r,{start:f,inside,choice:c.route});
        }
      }else if(b)Object.assign(r,{jump:f,action:b.type,variant:b.v});
    }
    return {...r,fga:G.stats[0].fga,tpa:G.stats[0].tpa,pts:G.ball.shot?.pts,contest:G.lastShot?.contest};
  }});
}

function stepReads(){
  const pulls=[];
  for(const receive of [false,true]){
    for(const key of ['pritchard','lillard','simons']){
      const r=stepTrial({key,receive});
      assert(r.first===(receive?'probeArc':'arcStep') && r.choice==='arcStep' && (receive ? r.start>0 : r.start===0),JSON.stringify(r));
      assert(r.moves===1 && r.steps===1 && r.inside && r.landed && r.inRange && r.end-r.start>8,JSON.stringify(r));
      assert(r.action==='shot' && r.variant==='stepback' && r.jump>=r.end && r.jump-r.end<21 &&
        r.fga===1 && r.tpa===1 && r.pts===3 && r.contest<.5,JSON.stringify(r));
      pulls.push(r);
    }
    for(const key of ['booker','luka','kyrie','klay','strus']){
      const r=stepTrial({key,receive});
      assert(r.first==='shot' && !r.moves && r.fga===1 && !r.tpa && r.pts===2,'中距离主攻与低控球射手保留直投 '+JSON.stringify(r));
    }
    const free=stepTrial({receive,depth:7.35,gap:4.15,vy:0});
    assert(free.first==='shot' && free.jump===0 && !free.moves && free.tpa===1 && free.pts===3,JSON.stringify(free));
  }
  const lane=stepTrial({gap:-1.4,vy:0});
  assert(lane.first==='clear' && !lane.steps && lane.action==='layup' && lane.fga===1,JSON.stringify(lane));
  for(const mode of ['dead','clock','tired','trap']){
    const r=stepTrial(mode==='trap'?{mode,gap:1.52,vy:0}:{mode});
    assert(!['probeArc','arcStep'].includes(r.first) && r.start!==0,JSON.stringify(r));
    if(mode==='dead')assert(!r.moves,JSON.stringify(r));
  }
  const chase=stepTrial({vy:-4});
  assert(chase.variant!=='stepback' && (!chase.steps || chase.end>chase.start+8),'改成迎面追防，不能预订后撤投篮 '+JSON.stringify(chase));
  for(const attack of ['auto','iso']){
    const close=stepTrial({attack,tape:true}), drop=stepTrial({attack,tape:true,mode:'drop'});
    assert(close.first===(attack==='iso'?'probeArc':'showPick') && close.jump!==0,'正面来人时保留挡拆和个人试探的区别 '+JSON.stringify(close));
    assert(drop.first==='shot' && !drop.moves && drop.tpa===1 && drop.pts===3,'线外接球领防退开直接出手 '+JSON.stringify(drop));
  }
  console.log('主动后撤三分通过',pulls.map(r=>[r.key,r.receive?'接球':'持球',r.depth,r.tpa]));
}
stepReads();
if(process.argv.includes('--step')) {
  T3.stop();
  PH.manager.cancel();
  return;
}

// 经理人 12-28 19:39，运球后首次取得有效出手窗口的第 2812 帧。坐标、速度、朝向、体力、失衡剩余时间。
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
