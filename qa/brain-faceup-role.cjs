// node qa/brain-faceup-role.cjs [--profile file] [--weekly file] [--root dir]
'use strict';
const assert=require('node:assert/strict');
require('./brain-patience.cjs');
const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3;
const opt=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null;
if(opt('--weekly')){
  const form=require(require('node:path').resolve(opt('--root')||__dirname+'/..','js/form.js'));
  const issue=JSON.parse(require('node:fs').readFileSync(opt('--weekly'),'utf8'));
  assert(form.valid(PH,issue));
  form.apply(PH,issue);
}
// 终场 11 比 16 的录像，30Hz。接稳当帧的 x、y、vx、vy、朝向、体力，另记来球人离手位置。
// 4008 接防守转换清球，1053 在弱侧接清球，5397 在弧顶接普通转移。
// 4093 捡回脱手球。4795 是近筐接球，另用相同站位构造前场板对照。
const frames={
  4008:{clear:[-1.776,7.066,10.678,22],from:1,spot:[-0.863,11.235],score:[6, 9],at:[
    [-5.921,9.39,-2.115,5.167,-4.318,91.53],
    [-0.27,9.82,4.319,-2.485,12.078,54.051],
    [-2.188,5.824,-0.168,-0.507,11.409,87.317],
    [-4.853,9.56,-2.679,1.575,3.181,87.576],
    [-0.295,11.367,1.397,-1.268,-1.438,88.188],
    [-0.122,12.15,-0.238,-0.802,4.399,69.968],
  ]},
  1053:{clear:[3.748,8.818,-13.116,40],from:0,spot:[-4.2,12.046],score:[4, 0],at:[
    [-3.635,12.585,-0.209,-0.557,0.647,61.332],
    [-6.852,11.701,-0.373,0.938,-4.341,97.747],
    [5.811,7.512,2.216,-1.37,-13.128,97.669],
    [-1.906,12.344,3.134,2.555,0.684,76.227],
    [-5.334,11.469,-1.899,3.293,2.437,96.899],
    [0.967,10.942,5.998,-3.941,-0.581,92.69],
  ]},
  5397:{from:1,spot:[3.122,7.725],score:[11, 14],at:[
    [6.919,9.867,-0.074,-0.905,4.662,74.234],
    [3.134,7.725,0.148,0.005,-2.972,88.821],
    [-2.495,5.46,3.203,-1.391,5.685,88.832],
    [6.098,10.356,1.194,-3.249,-13.48,83.852],
    [2.646,8.173,0.142,-0.987,-8.888,77.461],
    [-1.822,8.179,2.376,-1.305,4.47,84.588],
  ]},
  3004:{from:1,spot:[-0.9,8.91],score:[6, 5],at:[
    [6.832,11.737,-0.389,-1.124,3.509,93.407],
    [-1.385,9.602,-0.47,-0.959,-16.064,88.973],
    [-4.256,9.554,0.156,0.964,0.636,93.223],
    [4.975,12.197,2.27,-1.501,4.191,74.769],
    [-0.612,10.107,-1.724,4.412,8.227,91.104],
    [-1.163,10.919,-0.902,-0.116,7.028,53.163],
  ]},
  4093:{from:null,score:[6, 9],at:[
    [-6.076,8.231,0.468,-0.367,-11.973,91.451],
    [4.738,8.078,-0.753,-4.463,4.594,54.062],
    [2.781,11.911,6.138,0.311,12.653,61.923],
    [-4.183,9.204,-0.404,-0.163,11.009,87.315],
    [4.206,9.549,-0.473,1.464,-3.232,87.639],
    [0.451,12.233,3.615,-0.381,6.146,66.677],
  ]},
  4795:{from:0,spot:[4.205,8.666],score:[9, 14],at:[
    [3.667,8.465,0.411,0.429,3.389,75.521],
    [-6.343,10.255,-2.158,6.077,8.195,87.169],
    [-0.605,11.284,-0.93,1.548,1.871,79.656],
    [-0.17,12.073,0,0,4.209,85.855],
    [-4.734,9.658,-0.78,4.714,-4.548,86.509],
    [2.903,9.766,-4.728,1.03,-3.356,86.355],
  ]},
};
function play(arch='cardwell',{frame=4008,open=false,sd=721,clock=18,attack='auto',core=-1,board=false}={}){
  T3.stop();m.cancel();game.seed(sd);
  assert(m.plan({core,attack,defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  const slots=['pritchard','butler',arch,'drusmith','keshadjohnson','giannis'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,brain:true,replay:false,clock:24,target:21},bench);
  assert(T.manager&&T.brain);
  assert.deepEqual(G.players.map(p=>p.arch.key),slots.map(q=>q.arch));
  A.checkStep(2);
  const {at,from,spot,score,clear}=frames[frame];
  Object.assign(G,{time:30,phase:'live',off:0,score:score.slice(),shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,needClear:false,lastShot:null});
  const P=G.players,h=P[2],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy),stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i>=3)marks.set(p,opp);
  });
  if(open){
    // 只移走挡住冲筐路线的两人，进攻三人的接球状态完全不变。
    const [x,y]=frame===4008?[3,9]:[.3,7.5];
    Object.assign(P[4],{x,y,vx:0,vy:0,speed:0});
    Object.assign(P[5],{x:6.9,y:8.65,vx:0,vy:0,speed:0});
  }
  // 录像没有存战术、随机数、视线历史和进攻钟。清球只按在途时间重建转头，
  // 其余情况用接球瞬间朝向。接稳后不再摆位，也不替六人选择输入。
  if(clear){
    const [x,y,face,n]=clear, catchPose=[h.x,h.y,h.face];
    for(let i=0;i<n;i++){
      h.x=x+(catchPose[0]-x)*i/n;h.y=y+(catchPose[1]-y)*i/n;h.face=face;
      T.brain.clearStep(h,1/60);
    }
    [h.x,h.y,h.face]=catchPose;
    G.clearOk=30;
  }
  for(const p of P){p.ai.hx=p.opp.x;p.ai.hy=p.opp.y;}
  Object.assign(G.ball,{x:h.x,y:h.y,z:board?2.05:1,state:'loose',holder:-1,dead:false,wasShot:board});
  A.pickup(h);
  const lastPass=board||from==null?null:{from:P[from],to:h,at:30,fromSpot:{x:spot[0],y:spot[1]},catchDist:game.distHoop(h)};
  Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:30.45,nextPick:29.5,cover:null,swap:null,lastPass,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:30,catchDribbled:false,gaUsed:false,gather:false,dribDead:false,catchHold:!!lastPass,passCatchT:lastPass?30:null,catchT:lastPass?30:null});
  if(board){
    assert(!G.needClear && G.stats[h.id].oreb===1,'落地前场板应保留球权');
    Object.assign(h,{landT:30,landS:'two',rebLandEnd:30.2,cd:.2});
  }
  game.seed(sd);
  const r={arch,frame,attack,actions:[],min:game.distHoop(h),idle:0};
  let idle=0;
  for(let i=0;i<clock*60+90&&G.phase==='live'&&G.off===0;i++){
    const a=h.action,pass=T.pass,px=h.x,py=h.y;
    T3.tick(1/60,{});
    if(h.hasBall&&r.rise==null)r.min=Math.min(r.min,game.distHoop(h));
    if(T.pass?.from===h&&T.pass.t>=0&&G.ball.state==='pass')r.sent??=i;
    idle=h.hasBall&&!h.action&&!pass&&Math.hypot(h.x-px,h.y-py)<.005?idle+1:0;
    r.idle=Math.max(r.idle,idle);
    if(h.action&&h.action!==a){
      r.actions.push(h.action.kind||h.action.type);
      if(['layup','shot','dunk'].includes(h.action.type))r.rise??=i;
    }
    if(T.pass?.from===h&&!r.pass){
      r.start=i;
      r.pass=T.pass.to.arch.key;
      const q=T.pass.to,[x,y]=at[q.id];
      r.show=Math.hypot(q.x-x,q.y-y);
    }
    if(pass?.from===h&&T.pass!==pass){
      r.end=i;
      r.gap=T.lastPass?.catchGap;
      r.caught=T3.holder()===pass.to && T.lastPass?.from===h && T.lastPass.to===pass.to && T.lastPass.at===pass.to.passCatchT;
      break;
    }
    if(G.lastShot){
      r.shot=G.lastShot.who===h.id;
      r.ft=G.ft?.id===h.id?G.ft.total:0;
      r.dropped=!!G.lastShot.dropped;
      if(G.ball.state!=='shot')break;
    }
  }
  const {fg,fga,tpa,tov,oreb}=G.stats[h.id];
  return {...r,fg,fga,tpa,tov,oreb};
}
module.exports=play;
if(require.main!==module)return;
const rows={
  auto:play(), cut:play('cardwell',{attack:'cut'}), paint:play('cardwell',{attack:'paint'}),
  iso:play('cardwell',{attack:'iso'}), pick:play('cardwell',{attack:'pick'}),
  weak:play('cardwell',{frame:1053}), swing:play('cardwell',{frame:5397,attack:'cut'}),
  guarded:play('cardwell',{frame:3004}), open:play('cardwell',{open:true}),
  free:play('cardwell',{frame:3004,open:true}), short:play('cardwell',{frame:4795}),
  loose:play('cardwell',{frame:4093}), board:play('cardwell',{frame:4795,board:true}),
  called:play('cardwell',{attack:'iso',core:2}), late:play('cardwell',{clock:1.6}),
  roll:play('gafford',{attack:'iso'}), drive:play('zion'), shoot:play('harden')
};
console.table(Object.fromEntries(Object.entries(rows).map(([key,r])=>[key,{
  frame:r.frame,arch:r.arch,attack:r.attack,min:+r.min.toFixed(2),idle:r.idle,
  start:r.start,sent:r.sent,end:r.end,to:r.pass,caught:r.caught,actions:r.actions.join('/'),
  shot:r.rise,fga:r.fga,ft:r.ft,oreb:r.oreb,
}])));
// 交接必须实际离手，球在途后由原定接应人拿稳。只核对持球期间的推进，不能把传球后的顺下算成长运。
for(const key of ['auto','cut','paint','iso','pick','weak','swing','guarded','roll']){
  const r=rows[key];
  assert(r.min>(key==='guarded'?4.5:6) && r.idle<24 && !r.actions.length && !r.fga && !r.tov &&
    r.start<60 && r.sent>=r.start && r.end>r.sent && r.caught && r.gap>.85,
    key+' 外围应护球找接应并交到队友手上 '+JSON.stringify(r));
}
// 同人换防守、同位置换人及点名主攻。接稳后由引擎执行运球、起跳、犯规和技术统计。
for(const key of ['open','free','short','board','called','drive','loose','late','shoot']){
  const r=rows[key];
  const settled=r.ft ? r.ft===(r.fg?1:2) && r.fga===r.fg : r.fga===1;
  assert(r.shot && !r.pass && !r.tov && !r.dropped && settled,key+' 应自行完成出手或获得罚球 '+JSON.stringify(r));
  if(!['loose','late','shoot'].includes(key))
    assert(r.actions.some(a=>a==='dunk'||a==='layup'),key+' 保留真实上扣 '+JSON.stringify(r));
}
assert(rows.weak.show>1.5 && rows.swing.show>1,'远端接应人须在传球启动前真实跑出接应角度');
assert(rows.drive.actions[0]==='cross' && rows.drive.min<3,'突破手仍能运招攻筐');
assert(rows.shoot.tpa===1 && rows.shoot.rise<8,'同站位投手保留接球三分');
assert(rows.short.rise<6 && rows.board.oreb===1 && rows.board.rise>=12 && rows.board.rise<45,
  '吃饼直接上扣，前场板等落稳再攻');
assert(rows.late.rise<60,'读秒不能停等交接');
T3.stop();m.cancel();
console.log('外线接稳、交还发起权与直接终结对照通过',Object.keys(rows).length);
