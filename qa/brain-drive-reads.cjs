// 经理人三对三录像的关键帧。node qa/brain-drive-reads.cjs [--profile file]
'use strict';
if (typeof window === 'undefined') require('./brain-teamwork.cjs');
function driveReads(PH) {
  const {game, T3, manager:m} = PH, {G,t5:A} = game, {T} = T3;
  const bos = ['y2008BOS_rallen','y2008BOS_pierce','y2008BOS_garnett'];
  const cle = ['y2016CLE_kyrie','y2016CLE_lebron','y2016CLE_hloveke01'];
  // 场地位置、平面速度、朝向、体力、失衡剩余时间与离地高度。
  const frames = {
    102: [[1.51,8.117,-2.494,7.114,1.926,91.088,0,0],[-6.803,11.575,0.698,-2.041,0.069,99.086,0,0],[0.13,9.569,-0.603,4.601,1.861,93.337,0,0],[0.607,10.641,-1.055,3.35,0.507,99.001,0,0],[3.628,7.037,-0.731,0.75,-2.19,96.307,0,0],[-5.841,11.749,-1.228,3.597,1.602,99.8,0,0]],
    107: [[1.252,8.853,-0.773,2.205,1.909,91.312,0,0],[-6.53,10.795,2.241,-6.343,-1.154,97.924,0,0],[-0.184,10.068,-3,1.504,2.317,92.121,0,0],[0.561,10.814,1.389,-3.904,-1.081,87.918,0,0.115],[3.332,7.349,-3.006,3.075,-3.938,95.67,0,0],[-5.937,12.033,-0.042,0.15,1.897,99.787,0,0]],
    1001: [[1.112,6.343,-0.771,-0.264,-2.666,93.978,0,0],[4.601,8.496,-0.252,0.529,-3.259,97.052,0,0],[-5.451,9.523,5.321,0.139,0.141,96.768,0,0],[-0.03,6.339,-5.396,4.998,2.354,77.142,0,0],[-4.649,8.95,5.411,4.347,0.569,88.46,0,0],[5.194,7.958,-2.093,-1.72,3.621,96.868,0,0]],
    3454: [[2.575,8.881,1.445,3.804,6.934,88.688,0,0],[-5.391,11.782,0,0,-2.239,91.192,0,0],[-4.818,8.298,-0.151,0.455,2.223,91.136,0,0],[3.276,9.539,-0.105,7.354,1.517,66.064,0,0],[-4.988,7.503,4.57,-1.233,-12.765,85.687,0,0],[-6.882,11.742,0,0,-0.042,91.906,0,0]],
    3712: [[0.589,7.358,-2.088,2.08,-3.074,88.706,0,0],[4.211,8.684,-0.989,-0.086,-1.936,90.213,0,0],[-5.904,11.588,1.347,-1.558,0.87,90.252,0,0],[-0.657,7.312,-4.757,5.609,2.34,67.302,0,0],[-6.119,9.523,2.439,-6.499,-1.212,87.946,0,0],[5.124,7.499,-4.369,-3.379,3.747,90.65,0,0]],
    213: [[6.318,9.127,1.451,6.678,1.372,97.552,0,0],[-6.302,9.075,-0.961,5.234,-4.535,98.732,0,0],[-0.202,12.012,0.351,0.12,8.264,90.848,0,0],[0.053,11.253,0,0,1.888,99.463,0.55,0],[3.837,9.464,-5.335,3.727,-3.751,98.178,0,0],[-5.217,9.415,-2.516,3.878,2.146,99.461,0,0]],
    256: [[6.851,13.825,0,0,3.036,97.558,0,0],[-3.839,6.484,0.398,-0.406,-6.991,97.943,0,0],[-2.052,11.536,0,0,-3.455,99.28,0,0],[-1.183,11.878,-0.726,-0.107,3.288,99.346,0,0],[5.476,12.444,-0.02,4.457,-5.496,99.308,0,0],[-3.484,7.2,2.542,-1.337,5.703,99.332,0,0]],
    657: [[2.958,5.89,3.457,3.446,0.784,97.956,0,0],[1.94,8.178,-3.093,5.136,-4.17,93.35,0,0],[-5.335,10.236,-1.539,4.6,1.894,98.197,0,0],[0.339,9.677,-0.805,6.526,1.694,86.043,0,0],[-6.442,10.507,-0.596,1.897,1.884,95.161,0,0],[5.611,6.757,1.71,6.705,1.32,92.072,0,0]],
    719: [[4.118,10.888,4.389,2.135,0.453,97.934,0,0],[0.234,11.678,0.015,-0.092,-1.265,84.844,0,0],[-4.654,8.726,-0.417,1.534,-4.447,97.997,0,0],[0.475,10.915,0,0,-4.121,93.727,0,0],[-5.1,7.638,3.193,-2.11,-6.438,96.581,0,0],[6.797,11.268,0.672,3.465,7.662,96.595,0,0]],
    938: [[6.296,10.005,2.159,6.484,-5.036,90.341,0,0],[-3.457,8.241,0,0,1.123,74.231,0,0],[-5.34,10.941,-5.6,3.241,2.617,91.773,0,0],[5.035,8.855,1.015,2.942,-13.51,97.267,0,0],[-1.851,8.82,-3.837,2.105,-9.078,97.491,0,0],[-3.885,10.911,-4.498,2.05,15.28,97.404,0,0]],
    1307: [[5.146,9.397,1.775,2.068,1.003,94.161,0,0],[3.183,9.977,5.71,-3.557,5.726,91.77,0,0],[0.377,7.664,5.633,0.65,6.398,87.207,0,0],[6.806,11.94,0,0,-24.194,93.46,0,0],[2.482,7.006,4.145,-5.49,-0.901,70.987,0,0],[6.236,7.989,-0.515,-0.163,1.602,95.933,0,0]],
    1526: [[1.375,6.352,1.413,0.68,-4.484,90.123,0,0],[5.847,11.795,0.004,0.008,2.72,90.972,0,0],[-1.588,7.624,-2.851,-0.276,3.508,92.162,0,0],[1.274,7.15,-3.621,-0.594,-15.545,95.389,0,0],[0.2,10.69,-2.061,-3.04,3.199,94.581,0,0],[3.979,9.74,0.649,6.889,7.76,92.55,0,0]],
    1720: [[-4.04,6.654,3.878,-2.965,5.624,93.799,0,0],[6.263,9.806,-2.464,-6.26,4.292,88.251,0,0],[0.949,12.438,0.025,-2.994,-2.016,88.532,0,0],[0.15,12.401,0,0,-18.802,88.814,0,0],[-4.743,7.809,0.353,-1.964,11.077,95.009,0,0],[5.933,10.943,-0.308,-1.98,19.173,94.969,0,0]],
  };
  const near = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const check = (v,msg)=>{ if(!v) throw Error(msg); };
  function place(P,i) {
    frames[i].forEach(([x,y,vx,vy,face,stam,stun,z],j)=>{
      Object.assign(P[j],{x,y,vx,vy,face,stam,stun,z,speed:Math.hypot(vx,vy)});
    });
  }
  function run(i,id,{lock=0,seed=721,mode='',swap={},clock=14}={}) {
    T3.stop(); m.cancel(); game.seed(seed);
    check(m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'}),'经理人初始化');
    const {config,bench}=m.begin();
    const keys=['harden','markkanen','hartenstein',...([102,1001,3454,3712].includes(i)?bos:cle)];
    const slots=keys.map((arch,j)=>({arch:swap[j]||arch,role:'cpu'}));
    T3.start({...config,clock:24,target:21,brain:true,replay:false,slots},bench);
    A.checkStep(2);
    const P=G.players, h=P[id], tm=h.tm, now=10+i/30;
    Object.assign(G,{phase:'live',time:now,off:tm,needClear:false,shotClock:clock,chk:null,intro:null,banner:null,clearOk:null,lastShot:null});
    const marks=i===938?[3,4,5,0,1,2]:i===719?[5,3,4,1,2,0]:[102,213,256,1720].includes(i)?[4,5,3,2,0,1]:[3,5,4,0,2,1];
    const map=new Map();
    place(P,i);
    P.forEach((p,j)=>{
      const opp=P[marks[j]];
      Object.assign(p,{vz:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
        cutUntil:0,screen3:false,off:false,stance:(i===102||i===1720)&&j===3||i===719&&j===1||i===1307&&j===0});
      if(p.tm!==tm)map.set(p,opp);
      p.ai.hx=opp.x;p.ai.hy=opp.y;
    });
    Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    const age=[657,102,1001,3454,3712].includes(i)?1:0;
    Object.assign(T,{marks:map,acquired:now-age,defTeam:1-tm,nextPass:now-1,nextPick:now-.5,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
    Object.assign(h,{gotT:now-age,catchDribbled:!!age,gaUsed:!!age,gather:false,dribDead:false});
    if(lock)Object.assign(h,{landT:now,rebLandEnd:now+lock,cd:lock,landS:'two'});
    if(i===1307){
      h.passCatchT=now;h.passQuality=.7;h.face=Math.atan2(A.HOOP.y-h.y,-h.x);
      T.lastPass={from:P[4],to:h,at:now,kind:'chest',fromSpot:{x:2.48,y:7}};
    }
    if([256,938,1526].includes(i))Object.assign(h,{uuShot:{mv:i===938?'uuLeft':'uuRight',until:now+.5,def:-1,bitUntil:-1},gather:true,dribDead:true});
    const still=(p,x,y)=>Object.assign(p,{x,y,vx:0,vy:0,speed:0});
    if(mode==='back')still(P[4],0,11.8);
    if(mode==='open')still(P[1],-3.2,9.1);
    if(mode==='drop')still(P[0],2.3,7);
    if(mode==='set')still(P[5],P[5].x,P[5].y);
    if(mode==='take'){
      const d=near(h,A.HOOP);
      still(P[1],h.x-h.x/d*1.25,h.y+(A.HOOP.y-h.y)/d*1.25);
    }
    if(mode==='help')still(P[4],h.x+.25,h.y-1.05);
    const r={i,mode,owner:h.arch.key,events:[],choices:[],follow:[]},step=A.step;
    game.seed(seed);
    let tick=0,change;
    A.step=function(o,...rest) {
      if(!tick)r.input=[o[0].mx,o[0].my];
      if(i===102&&tick===8&&mode!=='stay')o[3]={...A.zeroInp(),mx:.33,my:-.946,a1:true};
      return step(o,...rest);
    };
    try {
      for(;tick<210&&G.phase==='live'&&G.off===tm;tick++){
        // 只还原协防起跳一拍，送臂、实际传线路径、接球和出手均交回原引擎。
        if(i===102&&tick===10&&mode!=='stay'){
          place(P,107);
          // 起跳后的首个采样点，按相邻两帧的高度恢复向上速度。
          P[3].vz=(.31-.115)*30;
          // 5 号补到篮下会漏掉 1 号。双封线对照还要让 4 号守住外线的 1 号。
          if(mode==='closed' || mode==='bothClosed')still(P[5],-.95,10.8);
          if(mode==='bothClosed')still(P[4],-6.1,10.9);
        }
        // 仅对照组改变第二防守人的位置，使其在跳步后封篮下，放掉左侧接应人。
        if(i===657 && tick===4 && mode==='collapse')still(P[2],0,11.5);
        const a=h.action,pass=T.pass;
        T3.tick(1/60,{});
        const c=T.brain.last?.[id];
        if(!tick){
          r.mark=P[0].opp.id;r.helper=T.cover?.helper?.id;r.took=!!T.cover?.took;
          r.first=c?.kind;r.reason=c?.why;
          r.options=c?.options?.filter(q=>!q.blocked).sort((x,y)=>y.value-x.value).slice(0,4).map(q=>[q.kind,q.value.toFixed(2),q.why]);
        }
        if(c&&r.choices.at(-1)?.[1]!==c.kind)r.choices.push([tick,c.kind]);
        if(h.action&&h.action!==a)r.events.push([tick,h.action.type,h.action.v||h.action.kind]);
        if(tick===9)r.x=P[0].x;
        if(tick<15&&T3.holder()===h)r.follow.push([tick,P[0].opp.id,T.cover?.helper?.id,!!T.cover?.took]);
        // 第一次改传若被碰撞取消，后续重新组织的普通传球不能算它成功。
        if(!change && h.action?.type==='airPass'){
          change=h.action;
          r.change={f:tick,to:change.targetId,source:change.source};
        }
        if(T.pass?.from===h&&r.pass==null){
          r.pass=T.pass.to.id;r.sent=tick;
          if(change)r.change.released=!!(change===h.action && change.released && T.pass.air &&
            (change.source==='shot' || T.pass.finishFeed) && change.targetId===r.pass && G.ball.state==='pass');
        }
        if(pass?.from===h&&T.pass!==pass&&r.caught==null)r.caught=T3.holder()===pass.to&&
          T.lastPass?.from===h&&T.lastPass.to===pass.to&&T.lastPass.at===pass.to.passCatchT;
        if(G.lastShot){
          const s=G.lastShot;
          r.result=[s.who,s.name,+(s.effectiveContest??s.contest).toFixed(2),s.made]; break;
        }
      }
    } finally {A.step=step;}
    return r;
  }
  return run;
}
function verifyDriveReads(PH) {
  const run=driveReads(PH), checks=[];
  const verify=(r,ok,msg)=>{
    if (!ok) throw Error(msg+' '+JSON.stringify(r));
    checks.push([msg,r.i,r.mode,r.first,r.events.map(a=>a[2]||a[1]),r.pass,r.caught,r.result]);
  };
  for(const i of [1001,3454,3712]){
    const r=run(i,3);
    verify(r,r.helper===1&&!r.took&&r.mark===3&&(i===3454?r.input[1]>.7:r.input[0]<0)&&
      (i===3712?r.pass===4&&r.caught:r.follow.length>=10&&r.follow.slice(0,10).every(a=>a[1]===3)),
      '协防在路上，原防继续追');
  }
  const take=run(3712,3,{mode:'take'});
  verify(take,take.helper===1&&take.took&&take.mark===5&&take.input[0]>0,'补到身前再接手');
  const dish=run(102,0);
  verify(dish,dish.events[0]?.[2]==='pullup'&&dish.events[1]?.[1]==='airPass'&&
    dish.change?.released&&dish.events[1][0]>=10&&dish.sent>dish.events[1][0]&&dish.pass===2&&dish.caught&&dish.result?.[0]===2,
    '急停后看见补防起跳，内传接稳终结');
  const wing=run(102,0,{mode:'closed'});
  verify(wing,wing.change?.source==='shot' && wing.change.released && wing.change.to===1 &&
    wing.sent>wing.change.f && wing.pass===1 && wing.caught,'只封篮下，改传到无人防守的外线并接稳');
  for (const opts of [{mode:'stay'},{mode:'bothClosed'},{clock:2.1}]){
    const r=run(102,0,opts);
    verify(r,r.pass==null&&r.events[0]?.[2]==='pullup'&&r.result?.[0]===0,'没扑、封线或读秒保留投篮');
  }
  for (const [i,lock] of [[213,.35],[1720,.04]]){
    const r=run(i,2,{lock});
    verify(r,r.first==='wait'&&r.events[0]?.[0]>=lock*60&&r.events[0][0]<lock*60+4&&
      r.events[0][1]==='dunk'&&r.pass==null&&r.result?.[0]===2,'前板错位等落稳再攻');
  }
  const help=run(1720,2,{lock:.04,mode:'help'});
  verify(help,help.first!=='wait','第二人封堵时重新判断');
  const chase=run(657,3), kick=run(657,3,{mode:'collapse'});
  verify(chase,chase.events[0]?.[2]==='hop'&&chase.result?.[0]===3,'侧后追防换脚步');
  verify(kick,kick.events[0]?.[2]==='hop'&&kick.events[1]?.[1]==='airPass'&&kick.pass===4&&kick.caught&&
    kick.result?.[0]===4,'第二人封到起跳点，外分接稳出手');
  const small=run(719,3), open=run(719,3,{mode:'open'}), big=run(719,3,{swap:{3:'hartenstein'}});
  verify(small,small.first==='fake'&&small.events.some(a=>a[1]==='fake')&&small.result?.[0]===3,'小个遇正面高个先骗跳');
  verify(open,open.events[0]?.[1]==='layup'&&open.result?.[0]===3,'撤掉高个直接上篮');
  verify(big,big.events[0]?.[1]==='dunk'&&big.result?.[0]===3,'同站位换中锋保留强攻');
  const close=run(1307,3), drop=run(1307,3,{mode:'drop'});
  verify(close,close.first==='move'&&close.events[0]?.[1]==='move','扑防能赶到，底角先运开');
  verify(drop,drop.events[0]?.[2]==='set'&&drop.result?.[0]===3,'扑防远时接投');
  // 前两次跨步以动作结束后第一帧为起点，仅改变詹姆斯是否继续贴防。
  for(const [i,id] of [[256,0],[938,1]]){
    const held=run(i,id), clear=run(i,id,{mode:'back'});
    verify(held,held.first!=='shot'&&held.caught&&held.sent<30,'跨步后受阻，传到能接稳的人手里');
    verify(clear,clear.events[0]?.[1]==='shot'&&clear.result?.[0]===id,'跨步后防守退开，自行跳投');
  }
  const step=run(1526,1), space=run(1526,1,{mode:'set'});
  verify(step,step.first==='wait'&&step.sent>0&&step.caught,'跨步后避免立即回传给被贴防的队友');
  verify(space,space.events[0]?.[1]==='shot'&&space.result?.[0]===1,'跨步后守将停步，保留投篮');
  PH.T3.stop(); PH.manager.cancel();
  return checks;
}
if(typeof module!=='undefined'){
  module.exports=driveReads;
  if(require.main===module)console.log('经理人录像重建通过',verifyDriveReads(PH).length);
}
