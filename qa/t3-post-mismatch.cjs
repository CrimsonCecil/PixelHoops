// 经理人「杰罗姆等 12-26 17:10」。按录像帧复原六人的位置、速度、朝向和体力。
// 录像没有 AI 内存和随机种子。分别重建前板、变向收招、低位背打和起跳，跑真实的 60Hz 比赛。
// node qa/t3-post-mismatch.cjs [--profile C1.json] [--root 旧版目录 --report]
const assert = require('node:assert/strict');
const {gm,G,T3,T,A,tick} = require('./t3-paint.cjs'), m = PH.manager;
const frames = {
  2841: [
    [6.921,11.76,0.609,1.862,7.538,82.595],
    [-2.702,7.471,0.423,-0.293,-0.605,92.118],
    [-0.371,11.677,-0.271,0.211,-4.539,71.443],
    [-0.004,12.388,-0.179,-0.127,4.233,88.73],
    [-2.599,8.723,2.435,-1.626,18.251,91.193],
    [4.047,11.375,4.41,2.022,6.666,59.538],
  ],
  2853: [
    [6.96,11.877,0,0,7.538,91.645],
    [-1.569,6.56,3.949,-3.172,-0.677,91.681],
    [0.661,11.458,3.572,-0.606,-5.099,56.324],
    [0.017,12.349,0.274,-0.305,5.158,74.954],
    [-1.858,8.148,3.443,-2.77,18.174,91.156],
    [5.732,12.24,3.074,1.593,6.761,62.002],
  ],
  2960: [
    [-0.194,10.687,-1.969,3.755,15.629,91.277],
    [-1.032,7.825,0.715,0.216,-0.562,78.19],
    [3.671,10.338,4.102,2.531,-5.671,80.241],
    [-2.219,6.339,-6.538,2.746,2.744,81.595],
    [-1.595,10.693,2.626,3.115,22.373,87.753],
    [6.141,9.466,2.18,6.432,13.799,89.205],
  ],
  2997: [
    [-0.233,12.17,2.106,2.265,16.53,85.264],
    [-0.184,7.95,0.42,-0.176,-0.4,91.595],
    [4.904,12.447,0,0,-5.047,90.826],
    [-0.115,5.351,0,0,5.864,88.393],
    [-0.777,11.585,0.096,0.106,22.815,82.727],
    [6.962,11.888,0,0,13.81,91.823],
  ],
  3010: [
    [-0.172,12.231,0,0,16.613,85.264],
    [-0.118,8.016,0,0,-0.317,91.564],
    [4.429,12.007,-2.122,-2.12,-2.433,90.791],
    [-0.115,5.351,0,0,5.864,91.212],
    [-0.451,11.803,0,0,26.028,75.527],
    [5.798,10.69,-3.381,-3.479,16.504,91.783],
  ],
};
const roster = ['jerome','jbrown','duren','trae','zion','bwallace'];
function position(p,[x,y,vx=0,vy=0,face=p.face,stam=p.stam]) {
  Object.assign(p,{x,y,vx,vy,face,stam,speed:Math.hypot(vx,vy)});
}
function play(i, frame, {scorer,defender,help,manual,local,stale,coach,dead,clear,air}={}) {
  const post = frame >= 2957, id = post ? 4 : 2, mark = post ? 0 : 3, seed = 7919*i+173;
  const keys = roster.slice();
  if (scorer) keys[id]=scorer;
  if (defender) keys[mark]=defender;
  T3.stop(); m.cancel(); m.plan({core:coach?0:-1,attack:coach?'cut':'auto',defense:'auto'});
  const {config,bench}=m.begin();
  gm.seed(seed);
  const slots = keys.map((arch,j)=>({arch,role:manual && j===id || local && j===0 ? 'human' : 'cpu'}));
  T3.start({...config,slots,local:manual?id:0,fouls:false,replay:false},local||manual ? null : bench);
  gm.introEnd();
  const start = frame/30+6, got = (post ? 2957 : 2817)/30+6;
  const P=G.players, p=P[id], d=P[mark], helper=P[post?1:4], weak=P[post?2:5], q=P[post?5:1], mate=P[post?3:0];
  Object.assign(G,{time:start,phase:'live',off:p.tm,score:[4,2],chk:null,lastShot:null,shotClock:13,needClear:false});
  for (const u of P) {
    position(u,frames[frame][u.id]);
    Object.assign(u,{z:0,vz:0,stun:0,cd:0,hasBall:false,action:null,off:false});
  }
  const marks = new Map([[d,stale?q:p],[helper,stale?p:q],[weak,mate]]);
  for (const [guard,man] of marks) {guard.opp=man; man.opp=guard;}
  if (help && !air) {
    position(helper,[p.x+.15,p.y+.96]); position(mate,[-6.8,10.35]);
    position(q,[6.7,10.47]); position(weak,[6.17,10.99]);
  }
  G.time=got;
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x+.17,y:p.y+.08,z:post?1:2.15,wasShot:!post,lastTouch:post?mate.id:id,dead:false});
  A.pickup(p); G.time=start;
  Object.assign(G.ball,{x:p.x+.22,y:p.y+.17,z:1,wasShot:false});
  if (post) {
    Object.assign(p,{post:!air,postAt:got,postEnd:start,passCatchT:got,m3on:'post',m3:{m:'post',on:true,at:got,leg:0,legAt:got}});
    p.ai.plan='post'; p.ai.postT=p.sk.postT=start-got;
  }
  if (frame===2853) Object.assign(p,{lastMove:'cross',lastMoveT:start-.31,mvEndT:start-.04});
  if (dead) p.gather=p.gaUsed=p.dribDead=true;
  if (clear) G.needClear=true;
  Object.assign(T,{marks,defTeam:d.tm,acquired:got,nextPick:start+2,nextPass:start-.1,switchAt:start+2,cover:null,
    lastPass:post ? {from:mate,to:p,at:got,fromSpot:{x:-.21,y:6.09},catchGap:1.9} : null});
  gm.seed(seed);
  const result={initial:gm.distHoop(p),depth:gm.distHoop(p)};
  T.decisionTest=e=>{if(e.player===id) result.first ??= e.choice;};
  if (air) gm._dbg.startDunk(p,A.finPlan(p),'a2','stand');
  for (let j=0;j<150;j++) {
    // 在扣篮的真实分球窗口换防，检验起跳之后是否还重读防守。
    if (air && p.action?.type==='dunk' && !result.window) {
      if (p.z<.92) d.stun=.28;
      else {
        result.window=true;
        for (const u of P) {
          position(u,frames[3010][u.id]);
          if (u!==p) Object.assign(u,{action:null,z:0,vz:0,stun:0});
        }
        gm._dbg.startBlock(d,A.zeroInp());
        if (defender) Object.assign(d,{z:.87,vz:2.6});
        if (help) {
          position(helper,[p.x+.76,p.y+.45]); position(mate,[-6.82,9.1]); position(weak,[4.75,9.32]);
        }
      }
    }
    // 经理人得球反馈可短暂停表，等比赛真正推进一拍再检查首个决定。
    const before = G.time;
    tick();
    if (G.time===before && !T.pass && !G.lastShot) continue;
    if (p.hasBall) result.depth=Math.min(result.depth,gm.distHoop(p));
    if (['dunk','layup','shot'].includes(p.action?.type)) result.action ??= p.action.type;
    if (T.pass?.from===p) {result.pass=T.pass.to.arch.key; result.air=!!T.pass.air; break;}
    if (G.lastShot?.who===id) {
      Object.assign(result,{shot:G.lastShot.name,made:G.lastShot.made,blocked:G.lastShot.blocked}); break;
    }
    if (manual || clear || dead) break;
  }
  return result;
}
const trials = {
  board:[2841], turn:[2853,{coach:true}], post:[2960], local:[2841,{local:true}], switch:[2841,{stale:true}],
  big:[2841,{defender:'gobert'}], small:[2841,{scorer:'curry'}], other:[2841,{scorer:'bwallace',defender:'curry'}],
  help:[2960,{help:true}], air:[2997,{air:true}], wing:[2997,{air:true,scorer:'giannis'}],
  block:[2997,{air:true,defender:'gobert'}], double:[2997,{air:true,help:true}]
};
const data={};
for (const [name,args] of Object.entries(trials)) {
  const rows=data[name]=Array.from({length:16},(_,i)=>play(i,...args));
  const count=k=>rows.filter(x=>x[k]).length;
  const actions={};
  for(const x of rows) {const a=x.pass?'传给'+x.pass:x.shot||'未出手';actions[a]=(actions[a]||0)+1;}
  console.log(name,actions,{shots:count('shot'),made:count('made'),pass:count('pass'),air:count('air')});
}
if (!process.argv.includes('--report')) {
  for (const name of ['board','turn','local','switch','other'])
    assert(data[name].every(x=>x.first==='finish' && x.shot && !x.pass),name+' 单防下实际完成近筐终结');
  assert(data.post.every(x=>x.first==='backDown' && x.initial-x.depth>.6 && x.shot),'低位继续顶深到出手');
  assert(data.big.every(x=>x.first!=='finish') && data.small.every(x=>x.action!=='dunk'),'同站位换护框人或进攻人区别选择');
  assert(data.help.every(x=>x.pass==='trae' && !x.action),'第二人收缩，有空位就分');
  assert(data.air.every(x=>x.window && x.action==='dunk' && x.shot && !x.pass),'不因单个小个起跳就放弃近筐扣篮');
  assert(data.wing.every(x=>x.window && x.shot && !x.pass),'同一对位换成长臂冲筐手也应继续完成扣篮');
  assert(data.block.some(x=>x.window && x.air),'换成起跳的护框人能空中分球');
  assert(data.double.some(x=>x.air && x.pass==='trae'),'协防到位可传给底角射手');
  assert(!play(1,2841,{manual:true}).first,'真人持球不代打');
  assert(play(1,2841,{clear:true}).first==='clear','先清球');
  assert(!['finish','backDown'].includes(play(1,2841,{dead:true}).first),'死球不能重启背打');
}
