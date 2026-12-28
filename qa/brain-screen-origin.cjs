// node qa/brain-screen-origin.cjs [--profile C1.json] [--form player-form.json]
// 只设初始站位。呼叫、站定、实际接触与接触后的动作分别记录，不把假挡或无球掩护算作实挡。
'use strict';
const assert=require('node:assert/strict');
const {stage,complete,play}=require('./brain-teamwork.cjs');
const {game,T3}=PH, {G}=game, {T}=T3;
const formArg=process.argv.indexOf('--form');
if(formArg>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[formArg+1],'utf8')));

const hoop=game.t5.HOOP;
const point=p=>({x:p.x,y:p.y});
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const follow=(x,y,gap)=>{
  const k=gap/Math.hypot(x,hoop.y-y);
  return [x-x*k,y+(hoop.y-y)*k];
};
function test({x=0,y=4.65,qx=6.8,qy=9,side=1,attack='auto',gap=1.95,clock=14,seed0=19201,
  key='harden',big='hbeatyze01',weak=[-6.1,10.9],vx=0,vy=0}={}){
  const keys=[key,'mccollum',big,'scoot','avdija','clingan'];
  const at=[[x,y,vx,vy],[-6.8,9],[qx,qy],follow(x,y,gap),weak,follow(qx,qy,1.65)];
  const r={x,y,side,attack,key,seed0},tick=T3.tick;
  let frame=0;
  T3.tick=function(...args){
    const before=T.brain.last,result=tick.apply(this,args);
    const [h,,s]=G.players, choices=T.brain.last,c=choices?.[0],link=c?.link,P=T.pick;
    if(!h.hasBall||!c||before===choices)return result;
    r.first??=c.route||c.kind;
    if(link&&!link.exchange&&link.mate===2){
      if(r.call==null){
        r.call=frame;r.start=link.start;r.spot=point(link.spot);r.high=link.high;
        r.depth=game.distHoop(link.spot);r.strong=link.highSide;
      }
      if(link.start===r.start)assert(distance(r.spot,link.spot)<1e-6,'同一呼叫的约定点不能每拍重抽');
    }
    if(choices[2]?.early)r.slip??=frame;
    if(P?.h===h&&P.s===s&&!P.handoff&&!P.offball&&r.set==null){
      r.set=frame;r.plant=point(s);r.owner=point(h);r.plantedSide=P.highSide;
    }
    frame++;
    return result;
  };
  try{
    const seq=stage({keys,attack,side,at,seed0,run(){G.shotClock=clock;return play(205,true)}});
    const hit=seq.hits.find(e=>e.h===0&&e.s===2&&!e.off&&!e.exchange);
    if(hit)Object.assign(r,{hit:hit.f,contact:point(hit.spot),radius:game.distHoop(hit.spot),complete:complete(hit)});
    r.pass=seq.passes[0];
    return r;
  }finally{T3.tick=tick}
}
const pinned=[
  {y:1},{y:2.2},{x:1.7,y:2.1,qx:5.8,qy:7.1},{x:3.5},
  {x:5.8,y:6.7,qx:0,qy:4.5,attack:'pick'},{x:5.5,y:6.6,attack:'pick'},
  // 持球人可在搭档站定当拍改走突破角度，掩护人仍按收到的呼叫保留强侧。
  {x:5.7,y:5.5,qx:6.7,qy:8.3,attack:'pick'},
  {y:1,key:'holiday',big:'robwilliams'},{y:1.4,qx:4,qy:6,key:'curry',big:'robwilliams'}
];
function verifySide(side){
  const cases=pinned.map(a=>test({...a,side}));
  for(const r of cases){
    const msg=JSON.stringify(r);
    assert(r.call===0&&r.high&&r.first==='showPick','持球人直接发起 '+msg);
    assert(r.set>r.call&&r.hit>=r.set&&r.hit<110&&r.complete,'站定、撞挡、过肩推进和真实顺下 '+msg);
    assert(distance(r.spot,r.owner)<.65&&distance(r.plant,r.contact)<.3,'须在约定位置会合并形成接触 '+msg);
    assert(game.isThree(r.contact.x,r.contact.y),'应在线外实挡 '+msg);
    if(r.y<=1.4)assert(r.depth>10.7&&r.radius>9.2,'中线附近原地叫挡 '+msg);
    if(r.x>5)assert(side*r.contact.x>3.5&&r.strong===side&&r.plantedSide===side,
      '侧翼要守住球侧，绕向中路不能颠倒强弱侧 '+msg);
  }
  assert(cases[0].radius>cases[1].radius+.8&&cases[1].radius>cases[3].radius+.8,'同一搭档要跟呼叫深度变化');
  for(const attack of ['iso','paint','cut']){
    const no=test({side,attack,y:1});
    assert(no.call==null,'其他明确战术不擅自叫有球挡拆 '+attack);
  }
  const urgent=test({side,y:1,clock:2.8});
  assert(urgent.call==null,'抢钟不等远处掩护');
  const open=test({side,attack:'pick',weak:[1.5,11.3]});
  assert(open.pass?.to===1&&open.pass.f<10&&open.pass.catch>open.pass.f,'空位射手及时接稳优先');
  console.log('镜像',side,'实挡离筐米数',cases.map(r=>+r.radius.toFixed(2)).join(' '));
}
for(const side of [-1,1])verifySide(side);

// 同一开球阵容和落位，只改开球种子。必须有真实的接触纵深差异，且不能为求分散破坏挡后配合。
function verifySeries(){
  const at=i=>test({key:'holiday',big:'robwilliams',seed0:57011+i*977});
  const trials=Array.from({length:24},(_,i)=>at(i));
  const hits=trials.filter(r=>r.hit!=null&&r.call<r.hit&&r.set<=r.hit);
  assert.deepEqual(at(0),trials[0],'同种子必须重现相同呼叫和后续结果');
  const complete=hits.filter(r=>r.complete);
  assert(hits.length>=12&&complete.length>=10,'同一开球阵容应保留足够实挡与过肩顺下');
  assert(complete.filter(r=>r.radius>8.5).length>=2&&complete.filter(r=>r.radius<7.6).length>=4,
    '同一阵容既有深挡，也有常规挡拆');
  assert(complete.some(r=>r.contact.x>3)&&complete.some(r=>r.contact.x<2),'实际撞挡要有横向区别');
  assert(trials.filter(r=>r.slip!=null&&r.hit==null).length>=2,'保留防守上抢后的提前拆开');
  console.log('同站位',trials.length,'实挡',hits.length,'过肩顺下',complete.length,
    '其中深挡',complete.filter(r=>r.radius>8.5).length);
}
verifySeries();
