// node qa/brain-pull-or-feed.cjs --profile C1.json [--form player-form.json]
// 经理人 rmyd81wmea2a5lb2j 第4198–4201帧，攻方换到左队。前三帧还原观察，
// 原录像未存决策分、冷却和随机种子。只改变补防的距离、内线防守或持球人。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {game,T3}=PH,{G}=game,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));

const rows=[];
const frames=[
  {ball:{"x":-3.088,"y":5.991,"z":0.427,"vx":0,"vy":0,"spin":10.387,"under":false,"state":"held","holder":0}, players:[
    [-2.485,5.714,-1.016,9.3,1.549,85.289,0,"daze",0.077,-1.185,0],
    [-5.562,7.844,0.958,-0.894,-0.751,90.13,0,"bodyBump",0,0.09,0],
    [4.447,10.093,-6.846,1.488,2.802,87.807,0,"off",0,0.703,0],
    [-0.364,6.158,0,0,-2.605,89.537,0.508,"daze",0,-0.259,0],
    [4.468,11.033,-5.982,1.777,-3.421,87.289,0,"bodyBump",0,0.708,0],
    [-5.499,9.349,2.939,-3.476,-0.869,89.145,0,"off",0,-0.374,0]
  ]},
  {ball:{"x":-2.958,"y":6.322,"z":0.572,"vx":0,"vy":0,"spin":10.818,"under":false,"state":"held","holder":0}, players:[
    [-2.516,6.009,-1.119,8.471,1.465,85.737,0,"daze",0.137,-1.34,0],
    [-5.544,7.827,0.406,-0.379,-0.59,90.127,0,"bodyBump",0,-0.015,0],
    [4.219,10.142,-6.846,1.488,2.861,87.664,0,"off",0,0.725,0],
    [-0.364,6.158,0,0,-2.605,89.535,0.475,"daze",0,-0.401,0],
    [4.267,11.083,-6.023,1.49,-3.384,87.063,0,"bodyBump",0,0.752,0],
    [-5.385,9.245,3.503,-3.083,-0.722,89.142,0,"off",0,-0.531,0]
  ]},
  {ball:{"x":-3.041,"y":6.541,"z":0.604,"vx":0,"vy":0,"spin":11.174,"under":false,"state":"held","holder":0}, players:[
    [-2.616,6.204,-3.835,4.77,1.459,86.185,0,"daze",0.15,-1.36,0],
    [-5.541,7.829,0.012,0.214,-0.429,90.019,0,"bodyBump",0,-0.111,0],
    [3.991,10.192,-6.846,1.488,2.892,87.521,0,"off",0,0.737,0],
    [-0.364,6.158,0,0,-2.605,89.532,0.442,"daze",0,-0.521,0],
    [4.066,11.133,-6.019,1.507,-3.387,86.837,0,"bodyBump",0,0.751,0],
    [-5.268,9.142,3.496,-3.093,-0.724,89.138,0,"off",0,-0.557,0]
  ]},
  {ball:{"x":-3.281,"y":6.805,"z":0.603,"vx":0,"vy":0,"spin":11.499,"under":false,"state":"held","holder":0}, players:[
    [-2.757,6.333,-4.182,3.805,1.473,86.633,0,"daze",0.115,-1.36,0],
    [-5.549,7.859,-0.32,1.153,0.218,89.804,0,"bodyBump",0,-0.728,0],
    [3.769,10.242,-6.473,1.541,2.904,87.379,0,"off",0,0.748,0],
    [-0.364,6.158,0,0,-2.78,89.53,0.408,"daze",0,-0.41,0],
    [3.857,11.183,-6.538,1.52,-3.369,86.611,0,"bodyBump",0,0.741,0],
    [-5.156,9.037,3.188,-3.242,-0.794,89.135,0,"off",0,-0.543,0]
  ]}
];
function sample(side,key,adjust,attack='auto',seed0=721) {
  const keys=[key,'y1985GSW_hshortpu01','y1971SFW_hlucasje01','haliburton','randle','sadams'];
  const age=17/30;
  return stage({keys,attack,seed0,at:frames[0].players,run(){
    const P=G.players,h=P[0],big=P[5],mark=P[4];
    Object.assign(G,{shotClock:23-age,score:[9,20],lastShot:null});
    Object.assign(T,{acquired:30-age,nextPass:29.7,nextPick:29.5});
    Object.assign(h,{gotT:30-age,lastMove:'cross',lastMv:'cross',lastMoveT:30-8/30});
    for(const [k,frame] of frames.entries()){
      G.time=30-(3-k)/30;
      frame.players.forEach(([x,y,vx,vy,face,stam,stun,stunK,yaw,neckYaw,z],i)=>{
        Object.assign(P[i],{x:x*side,y,vx:vx*side,vy,face:side===1?face:Math.PI-face,stam,stun,stunK,z,speed:Math.hypot(vx,vy)});
        Object.assign(P[i].pose,{yaw:yaw*side,neckYaw:neckYaw*side});
      });
      if(typeof adjust==='number'){
        const scale=adjust/Math.hypot(big.x-h.x,big.y-h.y);
        big.x+=(h.x-big.x)*scale;
        big.y+=(h.y-big.y)*scale;
      } else if(adjust==='wall') Object.assign(big,{x:h.x+side*.66,y:h.y+.8,vx:0,vy:0,speed:0});
      else if(adjust==='free') Object.assign(mark,{x:5.5*side,y:8,vx:0,vy:0,speed:0});
      else if(adjust==='roll') mark.x+=side*.45;
      Object.assign(G.ball,frame.ball,{x:frame.ball.x*side,vx:frame.ball.vx*side});
      if(k<3){
        h.action={type:'move',kind:'cross',mv:'cross',ix:-side,iy:0,t:(5+k)/30,T:8/30};
        T.brain.step(h);
      }
    }
    Object.assign(h,{cd:.025,action:null,mvEndT:30,lastMoveT:30});
    const r={side,key,adjust,attack,seed0};
    for(let f=0;f<130&&G.phase==='live';f++){
      T3.tick(1/60,{});
      if(!f){
        const c=T.brain.last[0],feed=c.options.find(o=>o.to===2&&o.pass==='chest');
        Object.assign(r,{first:c.kind,why:c.why,space:feed?.receiveSpace,cover:feed?.cover});
      }
      if(h.action?.type==='shot') r.jump??=f;
      if(T.pass?.from===h) r.pass??=[f,T.pass.kind,T.pass.to.id];
      if(G.stats[0].fga&&G.ball.state==='shot') {
        Object.assign(r,{ball:f,pts:G.ball.shot?.pts,contest:G.lastShot?.contest});
        break;
      }
      if(G.ball.holder>0 || G.ball.state==='loose') break;
    }
    rows.push(r);
    return r;
  }});
}
for(const side of [1,-1]){
  const jump=r=>assert(r.first==='shot' && r.jump===0 && r.ball>0 && r.pts===2 &&
    !r.pass && r.contest<.15,JSON.stringify(r));
  const give=(r,id)=>assert(r.first==='pass' && r.pass?.[2]===id && !r.ball,JSON.stringify(r));
  jump(sample(side,'curry',0));
  jump(sample(side,'curry',.3));
  jump(sample(side,'curry',.3,'paint'));
  for(const k of ['gobert','lillard','jgreen']){
    const r=sample(side,k,.3);
    assert(r.first==='move' && r.pass?.[0]>0,JSON.stringify(r));
  }
  give(sample(side,'curry','wall'),1);
  give(sample(side,'curry','free'),2);
  const open=sample(side,'curry','roll');
  give(open,2);
  assert.equal(open.pass[1],'alley');
  const late=sample(side,'curry',.45);
  assert(late.first==='move' && late.pass?.[2]===1,JSON.stringify(late));
}
console.log(JSON.stringify(rows));
T3.stop();
PH.manager.cancel();
