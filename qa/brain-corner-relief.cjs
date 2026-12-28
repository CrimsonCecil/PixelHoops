// node qa/brain-corner-relief.cjs [--profile file] [--form file] [--sample]
// 12 月 28 日经理人录像，30 Hz。还原位置、速度、朝向、体力和失衡时间。录像没有视线、随机样本与进攻钟。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const frames={
  5560: [[6.915,12.365,-0.157,2.611,1.436,81.799,0],
    [2.882,7.928,1.065,-0.078,0.194,76.595,0],
    [-1.358,10.95,-2.928,3.34,8.434,85.892,0],
    [5.509,11.311,3.492,3.534,-18.207,83.342,0],
    [2.019,9.217,-0.118,0.376,1.121,79.483,0],
    [-0.611,11.331,-0.945,3.072,15.87,84.091,0]],
  5566: [[6.416,12.733,-3.09,2.449,2.586,77.874,0.103],
    [3.775,7.863,6.816,-0.5,-0.068,75.239,0],
    [-2.322,11.334,-6.408,0.721,9.147,85.84,0],
    [5.95,12.068,-0.86,0.682,-17.933,75.162,0.103],
    [2.462,9.123,4.743,-0.86,-0.179,79.483,0],
    [-0.906,11.89,-3.294,0.988,15.417,84.072,0]],
  5574: [[6.01,13.314,-3.71,0.148,2.956,76.876,0],
    [5.099,7.766,3.232,-0.237,-0.073,76.694,0],
    [-4.031,11.526,-6.408,0.721,9.31,83.946,0],
    [5.676,12.028,-0.213,2.789,-17.594,75.162,0],
    [3.671,8.843,3.807,-0.369,-0.097,81.051,0],
    [-2.138,11.884,-3.576,-0.001,15.368,83.822,0]],
  5578: [[5.783,13.323,0,0,3.254,76.876,0],
    [5.3,7.746,0.202,-0.292,0.092,78.149,0],
    [-4.835,11.617,-5.201,0.585,9.312,84.368,0],
    [5.532,12.457,-1.298,4.425,-17.561,75.162,0],
    [4.112,8.835,3.269,-1.143,-0.336,82.843,0],
    [-2.383,11.91,-0.475,0.363,15.009,84.034,0]],
  5586: [[5.837,13.39,0,0,3.303,76.718,0],
    [4.43,6.998,-5.028,-4.038,-2.441,76.678,0],
    [-6.061,11.755,-4.577,0.515,9.313,87.952,0],
    [5.124,13.029,-0.816,1.774,-18.381,74.513,0],
    [4.191,8.359,-2.84,-2.876,-2.201,84.062,0],
    [-2.036,12.012,1.021,0.229,12.787,84.013,0]],
  5600: [[5.986,13.421,0,0,3.307,76.501,0],
    [3.771,6.468,0,0,-4.54,86.59,0],
    [-6.831,11.841,0,0,7.657,88.317,0],
    [5.196,13.297,0.107,-0.023,-18.694,73.606,0],
    [3.069,7.429,0,0,-1.891,84.017,0],
    [-3.539,11.99,-5.126,-0.089,15.725,83.654,0]],
  5632: [[6.358,13.482,0,0,3.306,76.035,0],
    [3.771,6.468,0,0,-4.561,88.481,0],
    [-3.678,11.326,6.381,0.93,6.404,79.789,0],
    [5.569,13.351,0.101,0.017,-18.685,63.747,0],
    [3.069,7.429,0,0,-0.235,83.938,0],
    [-3.646,12.135,7.123,0.875,12.689,78.911,0]]
};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
// 第 5257 帧转换球权，以 24 秒粗估进攻钟。收缩护筐能复现同侧被钉住，另测自动与外扩。
function run(frame,{side=1,arch='pritchard',defense='rim',freeze=0,through=false,seed=14,mode='tape',clock=24-(frame-5257)/30}={}){
  begin([arch,'butler','cardwell','drusmith','keshadjohnson','giannis'],seed,'auto');
  T.manager.foe.plan.defense=defense;
  A.checkStep(2);
  const got=193.95,time=got+(frame-5560)/30;
  Object.assign(G,{phase:'live',off:0,score:[11,14],time,shotClock:clock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,[h,b,,d]=P,marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam,stun]=frames[frame][i],opp=P[(i+3)%6];
    Object.assign(p,{x:side*x,y,vx:side*vx,vy,face:side>0?face:Math.PI-face,speed:Math.hypot(vx,vy),stam,stun,
      stance:i===3&&frame>=5574,z:0,vz:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  const still=(q,x,y)=>Object.assign(q,{x:x*side,y,vx:0,vy:0,speed:0});
  if(mode==='drop')still(d,1.8,11.5);
  if(mode==='loose')still(P[4],-.3,8.5);
  if(mode==='deny')still(d,5.9,12.57);
  if(mode==='seal'){
    // 近端传线上站一人，另两人守住持球人和横穿篮下的长传。仅控制无球人的输入时长。
    still(P[4],4.48,8.7);
    still(P[5],-3.54,11.99);
  }
  for(const [p,q] of marks)Object.assign(p.ai,{hx:q.x,hy:q.y});
  Object.assign(G.ball,{x:h.x,y:h.y,z:1.04,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  // 5460 接球后传给 1 号位，5518 接稳，5549 回传，5560 接回。
  Object.assign(T,{marks,acquired:got,defTeam:1,nextPass:got+1.4,nextPick:got-.5,cover:null,swap:null,
    lastPass:{from:b,to:h,at:got,returns:1,fromSpot:{x:2.518*side,y:7.86}},
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  // 已运过再假投才是停球。重建收球状态时同步 gaCatch，避免引擎把同一次传球识别为刚接回。
  const dead=frame>=5578;
  Object.assign(h,{gotT:got,passCatchT:got,gaCatch:frame===5560?null:got,catchT:got,catchHold:frame===5560,catchDribbled:frame>5560,gaUsed:frame>5560,
    dribDead:dead,gather:dead||frame===5560,passQuality:.7});
  if(dead)Object.assign(h,{fakeRun:1,fakeT:got+.6});
  // 5578 只恢复已开始的假投，不补写当时大脑记住的防守人，验证队友是否看到这次收球。
  if(frame===5578)Object.assign(h,{action:{type:'fake',t:0,T:.26,jf:false},uuFake:{until:time+.26+game.K.uuWin,def:-1,bitUntil:-1}});
  T.brain.reset();game.seed(seed);
  const r={frame,side,arch,mode,defense,seed,events:[]},startY=b.y;
  let active=true,k=0;
  const step=A.step;
  // 只观测最终交给动作层的输入。封线对照暂时松开无球人的按键，不挪人，不改球、不改持球输入。
  A.step=function(inputs,...args){
    if(k<freeze)for(const q of P)if(q!==h)inputs[q.id]=A.zeroInp();
    if(dead && active && h.hasBall && !h.action){
      const o=inputs[h.id];
      assert(h.dribDead && h.gather && !o.a3 && Math.hypot(o.mx,o.my)<.01,
        '护球时守住轴心脚，不能再运球或移动 '+JSON.stringify({frame,k,side,o}));
    }
    return step.call(this,inputs,...args);
  };
  try{
    for(;k<clock*60+30 && G.phase==='live' && G.off===0;k++){
      const action=h.action,pass=T.pass,stopped=h.dribDead;
      T3.tick(1/60,{});
      const [a,s,w]=T.brain.last||[];
      if(active){
        if(h.action && h.action!==action){
          const {type,kind,v}=h.action;
          r.events.push({k,type,kind:kind||v,x:h.x,y:h.y,stopped});
        }
        if(s?.route==='outlet'){
          r.outlet??=k;
          if(w?.route==='outlet')r.double??=k;
        }
        if(k===0)r.hold=a?.kind==='wait' && a.options.every(o=>o.kind!=='pass'||o.blocked);
        if(T.pass?.from===h){
          const o=a?.options.find(q=>!q.blocked && q.to===a.to && q.pass===a.pass);
          r.line=o?.passLine;r.limit=o?.passLimit;
          r.sent=k;r.to=T.pass.to.id;r.pass=T.pass.kind;
        }
        if(!h.hasBall)active=false;
      }
      if(T.pass?.from===h && T.pass.t>=0){
        r.release??=k;
        // 离手后的低球段另看实体间距，接稳还要核实传球记录和实际球权。
        for(const g of P.slice(3))if(G.ball.z<g.z+g.h)r.clearance=Math.min(r.clearance??8,dist(g,G.ball));
      }
      if(pass?.from===h && pass!==T.pass && r.caught==null){
        r.caught=T3.holder()===pass.to && T.lastPass?.from===h && T.lastPass.to===pass.to && pass.to.passCatchT===T.lastPass.at;
        r.gap=T.lastPass?.catchGap;r.at=k;r.approach=b.y-startY;
        if(!r.caught)break;
      }
      if(r.caught && k>r.at && !through){
        r.next=T.brain.last?.[r.to]?.kind;
        if(r.next && r.next!=='wait' || k>r.at+30)break;
      }
      if(G.lastShot){
        const q=G.lastShot;
        r.shot={k,d:game.distHoop(P[q.who]),who:q.who,name:q.name,contest:q.effectiveContest??q.contest,blocked:q.blocked};
        break;
      }
    }
  }finally{A.step=step}
  r.tov=G.stats[0].tov;
  return r;
}
module.exports={run};
const arg=process.argv.indexOf('--form');
if(arg>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[arg+1],'utf8')));
if(require.main!==module)return;

function check(r,ok,why){assert(ok,why+' '+JSON.stringify(r))}
function relief(r){
  check(r,!r.events.length && r.to===1 && r.caught && r.sent<r.release && r.release<r.at &&
    r.line>=r.limit && r.clearance>.35 && !r.tov && r.next && r.next!=='wait',
    '停球后守住球，传线打开再离手，队友接稳后能继续处理');
}
for(const side of [1,-1]){
  const trial=(frame,opts)=>run(frame,{side,...opts});
  // 可运时从接球、碰撞和假投前分别放手演算。核实真实换向、离开死角后投传，不预设一定假投。
  for(const frame of [5560,5566,5574]){
    const r=trial(frame),first=r.events[0];
    const attempts=r.events.filter(e=>['shot','layup','dunk'].includes(e.type));
    check(r,first?.type==='move' && first.k<14 && attempts.every(e=>Math.abs(e.x)<=4.35 || e.y<=A.HOOP.y-1.35) &&
      (r.caught || r.shot?.who===0) && !r.tov,'仍有运球权时先打出空间，不能在死角贴防起手');
    console.log(frame,side,first.kind,r.caught?'接稳':r.shot.name+' 距筐 '+r.shot.d.toFixed(2)+' 干扰 '+r.shot.contest.toFixed(2));
  }
  for(const frame of [5578,5586,5600,5632]){
    const r=trial(frame);
    relief(r);
    check(r,r.outlet<12 && r.double==null && r.sent>r.outlet && r.sent<48 && r.approach>.25 &&
      (frame===5578 || r.hold),'假投收球或两线被封，同侧一人斜向迎球');
    console.log(frame,side,'接应/启动传球/离手/接稳',r.outlet,r.sent,r.release,r.at,'接球空间',r.gap.toFixed(2));
  }
  for(const opt of [{defense:'arc'},{defense:'auto'},{arch:'curry'},{arch:'gobert'},{mode:'deny'}]){
    const r=trial(5586,opt);
    relief(r);
    check(r,r.hold && r.sent>0 && r.sent<60,'改换防守或持球人仍要看清传线');
  }
  const free=trial(5586,{mode:'loose'});
  relief(free);
  check(free,free.sent===0 && free.gap>1.5,'跟防撤走，看到安全出口不空等');
  for(const arch of ['pritchard','curry','gobert']){
    const open=trial(5600,{arch,mode:'drop'});
    if(arch==='gobert')relief(open);
    else check(open,open.events[0]?.k===0 && open.shot?.who===0 && open.shot.contest<.3,'领防退开，投手须抓住空位');
    const rush=trial(5600,{arch,clock:.78});
    check(rush,rush.events[0]?.k===0 && rush.shot?.who===0 && rush.shot.k<.78*60 && !rush.tov,'最后一拍立即起手、实际离手');
  }
  const delayed=trial(5600,{mode:'seal',freeze:105});
  relief(delayed);
  check(delayed,delayed.sent>=105 && delayed.sent<140,'两路封死超过原等待时间，守住球等接应打开');
  const sealed=trial(5600,{mode:'seal',freeze:300});
  check(sealed,sealed.sent==null && sealed.events[0]?.k>105 && sealed.shot?.who===0 &&
    sealed.shot.k<210 && !sealed.tov,'两线始终封死时不能穿人或无限护球');
  const late=trial(5600,{mode:'seal',freeze:300,clock:2.5});
  check(late,late.sent==null && late.shot?.who===0 && late.shot.k<150,'封线时预留本人的离手时间');
  const send=trial(5600,{through:true,clock:2.3});
  check(send,send.caught && send.shot?.who===send.to && send.shot.k<2.3*60,'剩余时间足够，接应人接稳后能在到时前出手');
}
if(process.argv.includes('--sample')){
  let count=0;
  for(const frame of [5578,5586,5600,5632])for(const defense of ['rim','auto','arc'])
    for(const seed of [1,4,6,14,19,23,80,86,90,120,721,1234])for(const side of [1,-1]){
      relief(run(frame,{defense,seed,side}));
      count++;
    }
  console.log('停球接应样本通过',count);
}
console.log('底线停球解围、传线与抢钟通过');
