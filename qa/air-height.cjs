// node qa/air-height.cjs [C1.json]。固定站位只测动作和物理，不拿按键样本估算比赛频率。
(function(root){
'use strict';
function flight(PH,key,kind,guard=false,hz=60,draw){
  const {game,T3,T5,render}=PH,{G,t5:A,_dbg:dbg}=game,H=render.HOOP;
  const defend=kind==='board'||kind==='block';
  T3.stop(); T5.stop(); game.seed(7);
  T3.start({slots:['trae',key,'porzingis','holiday','joe','kessler'].map(arch=>({arch,role:'human'})),clock:24,replay:false});
  A.checkStep(2);
  Object.assign(G,{phase:'live',off:defend?1:0,needClear:false,time:5,shotClock:20,chk:null,intro:null,tips:null,lastShot:null});
  const p=G.players[1],q=G.players[3],b=G.ball,z=A.zeroInp(),dt=1/hz;
  for(const r of G.players) Object.assign(r,{x:r.id%2?6:-6,y:4+r.id,z:0,vz:0,vx:0,vy:0,speed:0,stun:0,cd:0,action:null,post:false,hasBall:false,gather:false});
  Object.assign(p,{x:0,y:H.y-2.25,face:Math.PI/2,hasBall:!defend,stam:100,opp:q});
  Object.assign(q,{x:guard?.24:4,y:p.y+1.05,face:-Math.PI/2,hasBall:kind==='block',opp:p,stance:true});
  const h=defend?q:p;
  Object.assign(b,A.catchPt(h),{state:'held',holder:h.id,lastTouch:h.id,dead:false,wasShot:false});
  if(kind==='board')Object.assign(b,{state:'loose',holder:-1,wasShot:true,x:0,y:p.y+.35,z:3.86,vz:-.8,vx:0,vy:0,noPick:0});
  if(defend)dbg.startBlock(p,z);
  else {
    Object.assign(p,{vy:4.5,speed:4.5});
    if(kind==='dunk')dbg.startDunk(p,dbg.finPlan(p),'a2','side',1);
    else dbg.startFinish(p,{...z,my:1},kind,'a2');
  }
  const row={key,kind,guard,hz,vert:p.r.vert,h:p.h,peak:0,sole:0,palm:0};
  for(let n=0;n<hz*2;n++){
    const a=p.action,hold=!!a&&(a.inSteps||a.t+dt<a.ideal||a.type==='dunk');
    T3.tick(dt,{1:{...z,a2:hold}});
    const k=PH.dishRig(p), body=p.col.body, scale=1+(body.height*p.h/body.baseHeight/1.95-1)*1.55;
    if(!p.action?.inSteps && p.z>.01 && row.jump==null){
      row.jump=n;row.action=p.action?.type;row.v=p.action?.v;row.reb=p.action?.reb;
    }
    if(row.jump!=null&&row.land==null){
      if(p.z>row.peak){row.peak=p.z;row.top=n}
      row.sole=Math.max(row.sole,Math.min(k.footL[2],k.footR[2],k.toeL[2],k.toeR[2])-.06*scale);
      row.palm=Math.max(row.palm,k.handL[2],k.handR[2]);
      if(p.z===0)row.land=n;
    }
    if(G.lastShot&&row.release==null)Object.assign(row,{release:n,name:G.lastShot.name,reason:G.lastShot.reason,blocked:G.lastShot.blocked,made:G.lastShot.made});
    if(draw)draw({p,b,n,G,k});
    if(row.land!=null&&n>row.land+.12*hz)break;
  }
  return row;
}
function matrix(PH){
  const rows=[];
  for(const key of ['jokic','curry','durant','jordan','giannis','shaq']){
    for(const kind of ['block','board','lay'])rows.push(flight(PH,key,kind));
    for(const guard of [false,true])if(key!=='curry')rows.push(flight(PH,key,'dunk',guard));
  }
  return rows;
}
if(typeof module==='undefined'){root.AirHeight={flight,matrix};return}
module.exports={flight,matrix};
if(require.main===module){
 const PH=require('./new-shots.cjs').loadVersion();
 if(process.argv[2])PH.TUNE.load(JSON.parse(require('fs').readFileSync(process.argv[2])));
 const assert=require('node:assert/strict'), rows=matrix(PH);
 assert.equal(rows.length,28);
 for(const r of rows){
   const id=r.key+'/'+r.kind+'/'+r.guard;
   assert(r.jump<r.top && r.top<r.land && r.sole>.12 && r.palm>r.peak+r.h*.55,id);
   assert.equal(r.action,({lay:'layup',board:'block'})[r.kind]||r.kind,id);
   if(r.kind==='board'||r.kind==='block')assert.equal(r.reb,r.kind==='board',id);
   else assert(r.jump<r.release && r.release<r.land && r.reason!=='没够到篮筐',id);
 }
 // 即便站高占优，弹跳低也不能在同一普通封盖和行进上篮中凭身高跳得更高。
 for(const kind of ['block','lay']){
   const line=rows.filter(r=>r.kind===kind).sort((a,b)=>a.vert-b.vert);
   for(let i=1;i<line.length;i++)assert(line[i].peak>line[i-1].peak,kind+' '+line[i].key);
 }
 const board=rows.filter(r=>r.kind==='board');
 assert(board.find(r=>r.key==='jordan').peak>board.find(r=>r.key==='curry').peak);
 const dunks=rows.filter(r=>r.kind==='dunk');
 assert(dunks.filter(r=>!r.guard).every(r=>r.made));
 assert(dunks.some(r=>r.guard&&!r.made)&&dunks.some(r=>r.guard&&r.made));
 const {stage}=require('./spin-footwork.cjs'),hooks=[];
 for(const key of ['edey','gobert','drummond','capela','shaq','jokic']){
   for(const hz of [30,60,120])for(const delay of [0,.2,.5,-.15,-.29]){
     const dt=1/hz,{p,d,G,tick}=stage(PH,key,{gap:4,dt});
     Object.assign(p,{post:true,x:.5,y:PH.render.HOOP.y-2});d.off=true;
     Object.assign(G.ball,{x:p.x,y:p.y+.23,z:1.35});
     PH.game._dbg.startShot(p,{...PH.game.t5.zeroInp(),a1:true},'a1','hook');
     const a=p.action;
     assert(a.V.hook);
     const hold=delay<0?-delay:a.ideal+delay;
     for(let i=0;i<2*hz&&!a.released&&p.action===a;i++)tick(false,0,{a1:a.t+dt<hold});
     if(delay===-.15){
       assert(!a.jumped&&!a.released&&p.action?.type==='fake',key+' short hook fake '+hz);
       hooks.push({key,hz,hold,fake:true});
       continue;
     }
     hooks.push({key,hz,hold,ideal:a.ideal,t:a.t,z:p.z});
     assert(a.jumped&&a.released&&p.z>0,JSON.stringify(hooks.at(-1)));
     if(!delay)assert(Math.abs(a.t-a.ideal)<=dt+.001);
   }
 }
 console.log(JSON.stringify({rows,hooks}));
}
})(globalThis);
