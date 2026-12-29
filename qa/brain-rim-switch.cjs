// node qa/brain-rim-switch.cjs [--profile file] [--form file]
// 经理人 12-29 13:13，续存 rmy899ki3y84d6bg3。30 Hz 的录像没有对位记忆和随机种子。
// 分别从抢回前场板和队友已守在持球人身前开始，重建动作状态后用实际输入和结算。
'use strict';
function rimSwitch(PH,start){
  const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const frames={
    3696:[
      [-0.353,10.839,0.758,1.739,1.204,68.578,0,0],
      [-4.537,10.316,1.347,-2.856,-7.364,90.285,0,0],
      [1.881,8.968,-1.112,3.717,-4.278,89.976,0,0],
      [0.235,11.989,-1.151,-0.917,2.364,37.975,0.404,0],
      [-5.815,9.266,1.9,-4.43,-7.446,90.604,0,0],
      [3.553,7.75,2.472,2.085,1.015,90.815,0,0],
    ],
    3728:[
      [-4.225,11.258,-4.186,2.512,2.601,78.882,0,0],
      [-0.456,12.016,1.784,1.455,-7.141,84.942,0,0],
      [3.205,8.007,-2.523,-3.927,-8.425,89.334,0,0],
      [0.067,11.411,0,0,1.533,39.911,0,0.083],
      [-6.865,11.745,-0.273,0.642,-4.31,90.503,0,0],
      [3.361,6.287,-0.422,-1.187,-1.935,90.169,0,0],
    ],
    3734:[
      [-5.063,11.759,-4.217,2.459,2.614,81.57,0,0],
      [-0.277,12.041,0.179,-0.061,-7.316,76.764,0,0],
      [2.742,7.506,-2.25,-0.713,-9.719,88.726,0,0],
      [0.136,11.355,0.031,0.035,1.669,39.092,0,0],
      [-6.865,11.742,0.173,-0.49,-5.968,90.373,0,0],
      [3.441,6.464,1.26,3.037,0.393,89.33,0,0],
    ],
  };
  return function run({frame=3728,side=1,seed=7,guard='lendeborg',scorer='jmurray',mode='live',limit=195}={}){
    start(['vassell',guard,'mrobinson',scorer,'hopkins','jokic'],'auto',seed,21);
    A.checkStep(2);
    const P=G.players, [d,l,b,h,w]=P, marks=new Map(),age=(frame-3696)/30, now=126.867+age;
    Object.assign(G,{phase:'live',off:1,score:[12,6],time:now,shotClock:14-age,chk:null,intro:null,banner:null,
      needClear:false,clearOk:null,lastShot:null});
    P.forEach((p,i)=>{
      const [x,y,vx,vy,face,stam,z,stun]=frames[frame][i],opp=P[(i+3)%6];
      Object.assign(p,{x:side*x,y,vx:side*vx,vy,face:side>0?face:Math.PI-face,speed:Math.hypot(vx,vy),stam,
        stance:i===1&&frame===3728,z,vz:0,stun,stunK:'off',cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),
        dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
      if(i<3)marks.set(p,opp);
    });
    Object.assign(G.ball,{x:h.x,y:h.y,z:1.04,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    Object.assign(h,{gotT:now-age,orebT:now-age,gather:false,gaUsed:false,catchDribbled:false});
    const first=frame===3696;
    if(first){
      h.action={type:'block',reb:true,rbS:'two',rcv:.42,t:.067,zmax:1.245};
      h.vz=5.48;
    }else{
      Object.assign(h,{landT:127.6,rebLandEnd:128.2,cd:Math.max(0,128.2-now),landS:'two'});
      d.opp=w;l.opp=h;h.opp=l;
      if(frame===3734)l.action={type:'steal',t:.15,T:game.K.stlT,targetId:h.id,done:true,swipe:1,sv:'poke'};
    }
    const spot={x:h.x/2,y:(h.y+A.HOOP.y)/2};
    Object.assign(T,{marks,acquired:now-age,defTeam:0,nextPass:now-age+.4,nextPick:now+.5,
      cover:first?null:{h,helper:l,next:b,spot,took:true,trail:false},swap:null,
      lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map(),board:null});

    const set=(p,x,y)=>Object.assign(p,{x:h.x+side*x,y:h.y+y,vx:0,vy:0,face:Math.atan2(-y,-side*x),action:null});
    const airborne=['rebounding','trailing','nearby'].includes(mode);
    if(mode==='recovered'||mode==='screened'||airborne)set(d,.15,.9);
    if(airborne){d.z=1.02;d.action={type:'block',reb:true,t:.1,zmax:1.1}}
    // 前板后原领防尚在空中，贴近的队友可以临时支援。不管上一拍是否已经发出协防指令。
    if(mode==='trailing'||mode==='nearby'){
      set(l,.9,-.2);
      d.opp=h;l.opp=w;
      T.cover=mode==='nearby'?null:{h,helper:l,next:b,spot,took:false,trail:true};
    }
    if(mode==='screened')d.screenSlow3=now+.35;
    if(mode==='swap'){T.cover=null;T.swap={a:d,b:l,h};T.switchAt=now}
    if(mode==='displaced'){set(l,-3.5,0);set(b,.15,.9)}
    if(mode==='stun')l.stun=.5;
    if(mode==='manual')l.ctrl='p1';
    if(mode==='wrong')l.action.targetId=w.id;
    for(const p of P)Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y});
    T.brain.reset();game.seed(seed);
    const row={frame,side,seed,guard,scorer,mode,maxGap:0,assignments:[],actions:[]};
    // 在物理步前读引擎真正提交的对位；动作和球权则在物理步后记录。
    const step=A.step,def=P.slice(0,3);
    let k=0;
    A.step=function(inputs,...args){
      const dm=def.map(p=>p.opp.id),who=dm.indexOf(h.id);
      if(who<0||new Set(dm).size!==3)throw Error('防守对位重复或遗漏 '+JSON.stringify({row,k,dm}));
      if(!k||who!==row.assignments.at(-1)[1])row.assignments.push([k,who]);
      if(!k)Object.assign(row,{first:who,helper:T.cover?.helper.id,took:!!T.cover?.took,trail:!!T.cover?.trail});
      const gap=Math.min(...def.map(p=>distance(p,h)));
      row.maxGap=Math.max(row.maxGap,Math.round(gap*1000)/1000);
      return step.call(this,inputs,...args);
    };
    try {
      for(;k<limit&&G.phase==='live'&&G.off===1;k++){
        const act=h.action;
        T3.tick(1/60,{});
        if(h.action && h.action!==act)row.actions.push([k,h.action.type]);
        if(T.pass||G.lastShot||!h.hasBall)break;
      }
    } finally {A.step=step}
    row.k=k;row.shot=G.lastShot?.who;row.pass=T.pass?.to?.id;row.lost=G.stats[3].tov;
    row.outcome=T.pass?'pass':G.lastShot?'shot':G.phase!=='live'?G.phase:h.hasBall?'held':'lost';
    return row;
  };
}

function checkRimSwitch(run){
  const rows=[];
  const test=(opts,check)=>{
    const r=run(opts);
    if(!check(r))throw Error('篮下交接失败 '+JSON.stringify(r));
    rows.push(r);
  };
  for(const side of [1,-1]){
    test({frame:3696,side},r=>r.first===0 && r.trail && !r.took && r.maxGap<=1.8 && r.outcome!=='held');
    for(const frame of [3728,3734]){
      for(const [guard,scorer] of [['lendeborg','jmurray'],['holiday','jmurray'],['wemby','jmurray'],['nash','jmurray'],
          ['lendeborg','durant'],['lendeborg','kyrie']]){
        test({frame,side,guard,scorer},r=>r.first===1 && r.took && r.maxGap<=1.8 && r.outcome!=='held');
      }
    }
    // 只改一项现场条件，检查第一个输入帧。原防真实到位可换回，抢板腾空和被挡均不算。
    for(const mode of ['recovered','screened','rebounding','trailing','nearby','swap','displaced','stun','manual','wrong']){
      test({frame:3734,side,mode,limit:1},r=>{
        if(mode==='recovered')return r.first===0;
        if(mode==='trailing'||mode==='nearby')return r.first===0 && r.helper===1 && r.trail && !r.took;
        if(mode==='displaced')return r.first===2 && r.took;
        if(['stun','manual','wrong'].includes(mode))return r.helper!==1 && r.first!==1;
        return r.first===1 && r.took;
      });
    }
  }
  return rows;
}
if(typeof module!=='undefined'){
  module.exports={rimSwitch,checkRimSwitch};
  if(require.main===module){
    const {start}=require('./brain-teamwork.cjs'),idx=process.argv.indexOf('--form');
    if(idx>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[idx+1],'utf8')));
    const rows=checkRimSwitch(rimSwitch(PH,start));
    PH.T3.stop();PH.manager.cancel();
    console.log(process.argv.includes('--json')?JSON.stringify(rows):'篮下交接通过 '+rows.length+' 组');
  }
}
