// node qa/brain-winded.cjs [--profile C1.json] [--form weekly.json] [--tape game3.tape]
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const read=file=>JSON.parse(require('node:fs').readFileSync(file,'utf8'));
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,read(process.argv[form+1]));
const keys=['pritchard','butler','cardwell','drusmith','keshadjohnson','giannis'];
// 12 月 28 日经理人整场录像 30Hz。时间、球位、六人的位置、速度、朝向、体力、硬直与离地高度。
const frames={
  439:{"t":23.233,"score":[2,0],"b":[5.167,8.336,0.945],"p":[[3.226,9.942,2.366,0.072,-0.499,99.115,0,0],[-2.292,7.359,-3.185,-0.134,-8.764,99.183,0,0],[-0.198,11.223,-1.784,1.132,3.571,99.158,0,0],[5.448,8.107,-0.576,-0.084,2.547,56.273,0,0],[-3.366,6.12,-0.151,0.511,2.268,98.317,0,0],[-0.65,10.559,-0.492,0.321,-3.809,87.718,0,0]]},
  2571:{"t":94.3,"score":[6,5],"b":[-4.838,6.957,1.249],"p":[[-4.33,8.953,0.986,-4.85,-1.708,94.594,0,0],[1.731,6.71,2.003,-2.419,-0.879,94.688,0,0],[0.547,12.11,0.599,-0.346,-9.214,94.521,0,0],[-5.025,7.178,1.229,-3.016,5.07,91.877,0,0],[2.178,5.73,0.82,0.663,1.244,92.277,0,0],[2.871,10.768,0.88,-0.779,3.828,63.542,0,0]]},
  2700:{"t":98.6,"score":[6,5],"b":[-2.721,12.528,0.192],"p":[[-1.6,12.608,-2.311,-1.97,-2.943,75.295,0,0],[-5.364,9.565,-1.306,4.704,-4.442,94.393,0,0],[4.189,12.524,0.211,1.009,-4.919,94.207,0,0],[-2.8,12.319,-2.522,-3.348,4.071,16.709,0,0],[-6.402,10.311,-2.114,6.409,-4.392,77.8,0,0],[5.288,12.341,-0.512,-0.133,8.704,61.725,0,0]]},
  2713:{"t":99.033,"score":[6,5],"b":[-3.684,10.92,0.149],"p":[[-2.417,11.7,-1.076,-1.732,-2.878,75.295,0,0],[-6.094,11.529,-1.612,3.786,-4.31,94.36,0,0],[3.495,11.906,-1.25,-4.098,-2.26,94.178,0,0],[-3.793,11.367,-2.132,1.691,3.043,16.709,0,0],[-6.938,11.762,-0.568,-0.565,-4.191,78.739,0,0],[4.223,11.064,-2.502,-6.727,10.615,58.774,0,0]]},
  2716:{"t":99.133,"score":[6,5],"b":[-4.015,11.955,0.774],"p":[[-2.513,11.592,-0.956,-0.238,-3.086,75.295,0,0],[-6.182,11.775,-0.41,1.506,-4.446,94.354,0,0],[3.353,11.472,-1.459,-4.369,-1.893,94.17,0,0],[-3.942,11.528,-0.796,0.874,1.198,3.335,0,0],[-6.976,11.52,-0.199,-3.743,-2.166,77.971,0,0],[3.972,10.391,-2.502,-6.727,10.637,58.096,0,0]]},
  2721:{"t":99.3,"score":[6,5],"b":[-2.692,12.227,0.253],"p":[[-2.396,11.77,2.376,1.716,-3.458,74.786,0,0],[-6.238,11.676,-0.068,-2.277,-3.635,94.344,0,0],[3.091,10.751,-1.335,-4.407,-1.865,94.157,0,0],[-3.239,12.049,-3.109,1.234,0.912,4.8,0.383,0],[-6.857,10.587,2.246,-5.408,-1.392,76.722,0,0],[3.559,9.405,-1.042,-5.481,10.671,56.966,0,0]]},
  2750:{"t":100.267,"score":[6,5],"b":[-2.98,10.502,0.329],"p":[[-1.123,12.029,-0.706,-1.835,-2.596,74.786,0,0],[-4.98,10.314,-1.108,1.322,-2.317,94.281,0,0],[4.031,7.685,-3.836,-2.55,-2.555,94.085,0,0],[-2.613,11.053,1.597,-3.306,-1.115,4.8,0,0],[-5.868,10.144,-1.751,2.866,1.959,78.689,0,0],[3.723,6.394,-3.947,-2.87,10.055,60.185,0,0]]},
  4948:{"t":173.55,"score":[11,14],"b":[-4.594,7.309,1.018],"p":[[-4.676,8.878,2.222,-0.848,-5.328,90.184,0,0],[-0.514,10.545,-1.228,4.066,-4.419,90.108,0,0],[1.229,7.639,0.605,1.886,-2.505,89.876,0,0],[-4.941,7.371,1.165,-0.023,-0.043,85.346,0,0],[1.662,6.908,2.209,1.179,0.899,81.911,0,0],[-1.751,9.15,0.793,1.043,1.729,84.876,0,0]]},
  5101:{"t":178.65,"score":[11,14],"b":[-0.934,4.927,1.018],"p":[[0.023,6.983,-3.616,-1.141,-2.151,89.835,0,0],[-3.362,10.163,-0.614,-0.45,-8.803,89.761,0,0],[-2.949,11.452,-0.66,-0.199,-9.097,89.52,0,0],[-0.781,5.139,-4.438,-0.685,-2.959,73.588,0,0],[-3.978,11.118,-1.035,0.258,-7.424,61.463,0,0],[-5.209,8.839,0,0,11.996,85.552,0,0]]},
};
// 上一传的出球人、出球位置和连续往返次数。2571 接球是本次低体力回合的起点。
const catches={439:[5,.297,9.907,3],2571:[5,3.357,10.671,0],4948:[5,-1.302,8.283,0],5101:[4,-4.355,11.395,1]};
// 录像没有视线记忆、进攻时钟和随机状态。每组从相同视线、14 秒余量与种子起步。
function trial(i,{seed=721,arch=keys[3],clock=14,stam,adjust,chain=false}={}) {
  const {t,score,b,p:at}=frames[i],catching=!!catches[i];
  const [from,x,y,returns]=catches[i]||catches[2571];
  begin(keys.map((k,id)=>id===3?arch:k),seed,'auto');
  T.manager.foe.plan={...T.manager.foe.plan,attack:'auto',core:-1};
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:t,score:[...score],off:1,needClear:false,shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,lastShot:null});
  const P=G.players,h=P[3],marks=new Map();
  function place() {
    P.forEach((p,j)=>{
      const [x,y,vx,vy,face,stamina,stun,z]=at[j];
      Object.assign(p,{x,y,vx,vy,face,stam:stamina,stun,stunK:'off',z,vz:0,speed:Math.hypot(vx,vy)});
    });
    Object.assign(G.ball,{x:b[0],y:b[1],z:b[2]});
    if(stam!=null)h.stam=stam;
  }
  place();
  P.forEach((p,j)=>{
    const opp=P[(j+3)%6];
    Object.assign(p,{cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false,stance:p.tm===0});
    if(p.tm===0)marks.set(p,opp);
    p.ai.hx=opp.x;p.ai.hy=opp.y;
  });
  Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  const got=catching?t:94.3;
  Object.assign(T,{marks,acquired:got,defTeam:0,nextPass:got,nextPick:got,cover:null,swap:null,
    lastPass:{from:P[from],to:h,at:got,fromSpot:{x,y},returns},pass:null,request:null,passQueue:null,handoff:null,pick:null,
    manualRoll:null,screenMarks:new Map()});
  Object.assign(h,{gotT:got,passCatchT:got,catchT:got,catchHold:catching,catchDribbled:!catching,gaUsed:!catching,gather:false,dribDead:false});
  // 最近一次身体挤压后会短暂停止回体。录像里 98.167 和 99.300 秒的两次接触。
  if(i>=2700&&i<=2750)h.ctT=P[0].ctT=i>=2721?99.3:98.167;
  if(i===2716) {
    // 录像不含运招内部进度。用起招前的体力启动真实运招，再还原该帧的体力和球位。
    h.stam=frames[2713].p[3][5];
    const input=P.map(()=>A.zeroInp());
    Object.assign(input[3],{a3:true,dx:1,dy:0,mx:1,my:0,rsNoFin:true});
    A.step(input,1/60);
    assert(h.action?.type==='move');
    h.action.t=h.action.T*(chain ? .72 : .35);
    if(chain){
      h.prev=A.zeroInp();
      assert(h.action.t>=h.action.T*Math.max(game.K.mvDead,h.action.cw||.55,.54));
    }
    G.time=t;
  }
  place();
  if(adjust)adjust(P);
  game.seed(seed);T.brain.reset();
  let pass;
  const r={i,arch,stam:h.stam},offers=[];
  for(let f=0;f<260&&G.phase==='live'&&G.off===1;f++){
    const before=h.action,z=G.ball.z,can=A.canPassFromMove(h),locked=h.stun>0;
    T3.tick(1/60,{});
    const c=T.brain.last?.[3];
    if(!pass&&c) {
      r.first??=c.kind;
      if(c.kind==='handle')r.handle??=f;
      if(c.route==='waitOutlet')r.wait??=f;
      if(before!==h.action&&h.action?.type==='move')r.move??=f;
      if(c.options.some(o=>o.blocked==='接应人正跑远，传线余量不足'))r.stretch??=f;
      if(!f)r.start=c;
      for(const q of P.slice(4)){
        const offer=T.brain.last[q.id];
        if(offer?.route==='outlet'&&offer.kind==='move')offers[q.id]??={f,x:q.x,y:q.y};
      }
    }
    if(!pass&&T.pass?.from===h) {
      assert(!locked,'硬直未恢复不能传球');
      pass=T.pass; r.sent=f;r.to=pass.to.id;r.kind=pass.kind;r.why=c.why;
      r.line=c.options.find(o=>o.to===r.to&&o.pass===r.kind&&!o.blocked);
      // 起初正往外跑，随后折返。量实际开始接应到送臂的位移，并检查最终接球位置。
      const offer=offers[r.to];
      if(offer){
        r.help=offer.f;
        r.travel=Math.hypot(pass.to.x-offer.x,pass.to.y-offer.y);
      }
      r.moving=before?.type==='move';
      if(r.moving)assert(can&&z>=.27*h.h&&!h.action&&!h.buf&&!h.ib&&!h.finQ);
      if(r.line?.relief){
        assert.deepEqual(pass.delivery,r.line.target);
        assert(pass.to.stam>=game.ST.fat0 && !pass.to.stun);
        assert(!r.line.alley && !r.line.canRecover && r.line.riskLevel<=2 && r.line.sight!=='memory');
        assert(r.line.passLine>r.line.passLimit+.08 && r.line.receiveSpace>1.38);
      }
    }
    if(pass&&pass===T.pass&&pass.t>=0)r.release??=f;
    if(pass&&pass!==T.pass){
      r.caught=pass.to.hasBall&&T3.holder()===pass.to&&T.lastPass?.to===pass.to&&T.lastPass.from===h;
      r.at=f;
      r.displacement=Math.hypot(pass.to.x-at[r.to][0],pass.to.y-at[r.to][1]);
      if(!r.caught)for(let k=0;k<240&&!T3.holder()&&G.phase==='live';k++)T3.tick(1/60,{});
      break;
    }
    if(!pass&&!h.hasBall)break;
  }
  r.tov=G.stats[3].tov;r.fga=G.stats[3].fga;
  return r;
}
module.exports={trial,frames};
if(require.main===module)verify();

function verify(){
  const tape=process.argv.indexOf('--tape');
  if(tape>=0){
    const original=read(process.argv[tape+1]).frames;
    for(const [i,start] of Object.entries(frames)){
      const {t,p,b,s}=original[i];
      assert.equal(b.holder,3);
      assert.deepEqual(p.map(q=>q.key),keys);
      assert.deepEqual(start,{t,score:s.score,b:[b.x,b.y,b.z],
        p:p.map(q=>[q.x,q.y,q.vx,q.vy,q.face,q.stam,q.stun,q.z])});
    }
    console.log('整场录像初态核对通过',Object.keys(frames).length);
  }
  let total=0;
  function caught(r) {
    assert(r.caught && !r.fga && !r.tov && r.sent<r.release && r.release<r.at,
      [r.i,r.arch,r.stam,r.first,r.why,r.sent,r.release,r.at,r.tov].join(' '));
    total++;
    return r;
  }
  // 真正的跑位和接球只认送臂、离手和接稳，不能拿传球候选或球碰手当成功。
  for(const i of [2700,2713,2716,2721,2750]) {
    const r=caught(trial(i));
    assert(r.line?.relief && r.handle==null && r.move==null);
    if(i===2713) {
      const lines=r.start.options.filter(o=>o.kind==='pass');
      assert(lines.length && lines.every(o=>o.blocked&&o.riskLevel>=3));
      assert(r.wait<r.sent && r.sent<=24 && r.to===4,'近侧摆脱前不硬传，也不再起招');
    } else if(i===2721) {
      assert(r.first==='wait' && r.sent>=23 && r.help<r.sent && r.travel>1 && r.displacement>1,'撞停期间接应人跑出角度，恢复后再传');
    } else {
      assert.equal(r.sent,0);
      if(i===2716)assert(r.moving && r.to===5 && r.kind==='bounce');
    }
    // 轮换防守和传球意愿样本，覆盖护球途中刚回过疲劳门槛又起招的情况。
    for(let j=1;j<8;j++){
      const next=caught(trial(i,{seed:721+17*j}));
      assert(next.handle==null && next.move==null,'已经等到接应，不再耗体力重启变向');
    }
    console.log('录像帧',i,'体力',r.stam,'接应',r.to,'送臂/离手/接稳',r.sent,r.release,r.at,'8 组接稳');
  }

  // 同位置、同球员只换体力。正常体力仍能起招，接球先看真正有空间的队友。
  for (const i of [2713,4948]) {
    const full=trial(i,{stam:82});
    assert(full.handle===0 && full.move===0,'有体力的持球人保留真实运招');
  }
  assert.equal(caught(trial(4948,{stam:3.335})).sent,0);
  for(const arch of ['drusmith','nash','gafford']){
    const r=caught(trial(5101,{arch,stam:3.335}));
    assert(r.sent===0 && r.to===5 && r.line.relief,'侧翼回传后转给没被封的第三人');
  }
  const blind=caught(trial(5101,{stam:3.335,adjust:P=>P[3].face=0}));
  assert(!blind.start.options.some(o=>o.kind==='pass') && blind.sent>0 && blind.sent<20,
    '转头前不能凭空获得传线');
  const chained=caught(trial(2716,{stam:9,chain:true}));
  assert(chained.sent===0 && chained.moving && chained.move==null,'续招窗口优先安全出球');
  const low=caught(trial(2716,{adjust:()=>G.ball.z=.12}));
  assert(low.first==='wait' && low.sent>0,'球未回手不能抢传');

  // 挡在落点前或接应人也喘时，不把原来的好球照传出去。
  const closed=caught(trial(2716,{adjust:P=>Object.assign(P[2],{x:1,y:8.7,vx:0,vy:0,speed:0})}));
  assert(closed.first==='wait' && !closed.moving && closed.sent>0);
  const tired=trial(2750,{adjust:P=>P[5].stam=10});
  assert(!tired.start.options.some(o=>o.relief) && tired.first!=='pass');
  const long=caught(trial(439,{stam:16.709}));
  assert(long.stretch<long.sent,'跑远的接应人需要更多领传余量');
  const turn=caught(trial(2571,{stam:3.335}));
  assert(turn.sent>0 && !turn.start.options.some(o=>o.relief),'只扫到远端球员，先看清防守');

  const clock=trial(2750,{clock:1.2});
  assert(clock.first==='shot' && clock.fga===1 && clock.sent==null,'读秒保留抢投');
  const rim=trial(2700,{adjust:P=>{
    Object.assign(P[3],{x:-1.35,y:11.85,vx:0,vy:0,speed:0,face:0});
    Object.assign(P[0],{x:-4,y:8,vx:0,vy:0,speed:0});
  }});
  assert(rim.first==='finish' && rim.fga===1 && rim.sent==null,'空篮直接终结');
  console.log('通过',total,'次出球接稳，正常体力、封线、读秒和空篮对照通过');
}
