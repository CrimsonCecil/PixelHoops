'use strict';
// node qa/expand-handles.cjs   通过实战输入触发每条新增球路，不注入 action 或改属性。
const assert = require('node:assert/strict');
const {stage} = require('./spin-footwork.cjs');
const angles = {Hs:90,Hm:90,Ss:-90,S:-90,FX:-45,FD:45,BX:-135,BD:135,B:180};
const pos = b => [b.x,b.y,b.z];
const gap = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
function start(PH,key,row,h=1,hz=120,opts={}) {
  const {slot,context} = row, deg = angles[slot]*h, rad = deg*Math.PI/180;
  const s = stage(PH,key,{hand:h,angle:opts.angle||0,gap:opts.gap??(context==='mark'?1.8:5),dt:1/hz});
  const {d,p,tick,G} = s, speed = slot==='S'||slot==='Hm' ? 4 : 0;
  d.stun=opts.stun||0;
  Object.assign(p,{speed,vy:speed,handX:h*.33,drib:opts.phase??Math.PI/2});
  Object.assign(G.ball,{x:p.x+.34*h,y:p.y+.33,z:.13+.65*Math.abs(Math.sin(p.drib))});
  const from = pos(G.ball);
  if(opts.basic) tick(true,deg);
  else if(context==='back'||context==='drive') tick(true,deg,{my:context==='back'?-1:1});
  else tick(false,0,{mx:Math.sin(rad),my:Math.cos(rad),a3:true});
  return {...s,from};
}
function run(PH) {
  const gm=PH.game,A=gm.ARCH,base=Object.keys(A),season=PH.history.clubIds.flatMap(PH.history.eraRoster);
  const keys=Array.from(new Set([...base,...season]));
  const rows=gm.handleCatalog.filter(m=>m.added), reps=new Map(), counts={};
  const index=new Map(rows.map(m=>[m.id,m])), examples=new Map();
  const initial=gm.handleCatalog.filter(m=>!m.added), low=[], seasoned=new Set(season);
  assert.equal(initial.length,66);
  assert.equal(index.size,360);
  assert.equal(new Set(rows.map(m=>m.name)).size,rows.length);
  assert.equal(gm.handleCatalog.length,new Set(gm.handleCatalog.map(m=>m.id)).size);
  assert.equal(keys.length,34029,'全卡快照');
  let small=keys[0],tall=keys[0],different=0;
  for(const k of keys) {
    const arr=gm.personalHandles(A[k]);
    const slots=new Set(arr.map(m=>m.slot));
    const style=arr.map(m=>m.id).join();
    if(!examples.has(style) || seasoned.has(k)) examples.set(style,k);
    if(A[k].h<A[small].h)small=k;
    if(A[k].h>A[tall].h)tall=k;
    if(A[k].hnd<.55)low.push(k);
    if(seasoned.has(k) && A[A[k].baseKey] && style!==gm.personalHandles(A[A[k].baseKey]).map(m=>m.id).join())different++;
    assert(slots.size>=6 && arr.length===slots.size*4,k+' 常用方向和情境');
    assert.equal(new Set(arr.map(m=>m.slot+'/'+m.context)).size,arr.length,k+' 单一输入只对应一条球路');
    assert.equal(new Set(arr.map(m=>m.id)).size,arr.length);
    for(const m of arr)assert(index.has(m.id) && m.name && m.trigger && m.hits.length===1,k);
    counts[arr.length]=(counts[arr.length]||0)+1;
    for(const m of arr) if(!reps.has(m.id)) reps.set(m.id,k);
  }
  assert.equal(reps.size,rows.length);
  assert(different>=3196 && low.length>=11076 && small!==tall);
  const seen=new Set(), traces=[], prior=new Map(), metrics={plays:0,hits:0,swaps:0,entry:0,exit:0,catchError:0};
  function play(key,m,h,hz,basic=false) {
    const {p,d,G,tick,from}=start(PH,key,m,h,hz,{basic});
    const b=G.ball, a=p.action, id=gm.handleId(p), label=[key,m.id,h,hz].join('/');
    const spec=gm.handleCatalog.find(x=>x.id===id);
    if (basic) assert(spec && !spec.added,label+' 首拍右杆旧路线');
    else assert.equal(id,m.id,label);
    const hit=spec.hits[0];
    const logic=[a.kind,a.mv,a.cb,a.h0,a.h1,a.T,a.cw,a.sp,a.dx,a.dy,p.stam,p.cd,p.combo];
    d.x=6; d.y=12;
    let last,hand=h,swaps=0,catchError,frame=0,floor;
    const trace=[],entry=gap(from,pos(b));
    while(p.action===a && ++frame<hz) {
      const u=a.t/a.T, c=Math.cos(p.face),s=Math.sin(p.face),x=b.x-p.x,y=b.y-p.y;
      const point=[(x*s-y*c)*h,x*c+y*s,b.z].map(v=>v*1.95/p.h);
      const rig=PH.dishRig(p),palm=rig[p.hand>0?'handR':'handL'];
      assert(point.concat(rig.pelvis,rig.footL,rig.footR,palm,p.pose.lean,p.pose.yaw).every(Number.isFinite),label);
      trace.push({u,point});
      if(p.hand!==hand) {
        assert(Math.abs(u-hit)*a.T<=1/hz+1e-6,label+' 在触地帧附近换手');
        swaps++;hand=p.hand;
      }
      if(!basic && b.z===.13) {
        assert(!floor && Math.abs(u-hit)*a.T<=.5/hz+1e-6,label+' 拍地次数和时机');
        floor=point;
      }
      catchError=Math.abs(gap(palm,pos(b))-PH.render.BALL_R);
      assert.equal(gm.handleId(p),id,label+' 动作中途不可改道');
      assert(p.hasBall && b.holder===p.id && b.z>=.13-1e-6,label+' 球权、地板');
      last=pos(b);
      tick(false);
    }
    assert(frame<hz && p.hasBall && !p.action && p.hand===a.h1,label+' 收招');
    const exit=gap(last,pos(b));
    if(!basic) {
      assert.equal(a.handleHits,1,label+' 一次触地');
      assert.equal(swaps,Number(a.h1!==h),label+' 换手数');
      assert(floor && catchError<.02,label+' 末帧接球 '+catchError);
      if(['wrap','backHop','escapeBack'].includes(m.base)) assert(floor[1]<-.17,label+' 背后');
      if(m.family==='胯下') assert(Math.abs(floor[1])<.2,label+' 胯下');
      if(['front','pushCross','rockCross','killer','powerCross','rockBack'].includes(m.base)) assert(floor[1]>.18,label+' 体前');
      metrics.plays++;metrics.hits+=a.handleHits;metrics.swaps+=swaps;
      if(hz===120)for(const [k,v] of Object.entries({entry,exit,catchError}))metrics[k]=Math.max(metrics[k],v);
      assert(entry<.04+10/hz && exit<.055+15/hz,label+' 起收跳球 '+entry+'/'+exit);
      seen.add(id);
    }
    // 消除身高、面向、左右、时长、落地时间差。触地前后各等分十份，线性重采样。
    const path=Array.from({length:19},(_,i)=>{
      const u=i<10?(i+1)*hit/10:hit+(i-9)*(1-hit)/10;
      const j=trace.findIndex(f=>f.u>=u);
      if(j<=0)return trace[j===0?0:trace.length-1].point;
      const l=trace[j-1],r=trace[j];
      return l.point.map((v,k)=>v+(r.point[k]-v)*(u-l.u)/(r.u-l.u));
    });
    return {key,id,path,logic,floor};
  }
  for (const row of rows) {
    const k=reps.get(row.id);
    const cur=play(k,row,1,120), old=play(k,row,1,120,true);
    assert.deepEqual(cur.logic,old.logic,k+' '+row.id+' 保留招式、判定和数值');
    traces.push(cur);
    prior.set(old.id,old);
    play(k,row,-1,60);
    play(k,row,-1,30);
  }
  const floors=new Set(traces.map(t=>t.floor.slice(0,2).map(v=>Math.round(v*100)).join('/')));
  assert.equal(floors.size,279,'身高与惯用手归一后，按厘米对拍地点去重');
  const dist=(a,b)=>Math.max(...a.path.map((p,i)=>gap(p,b.path[i])));
  const pairs=[];
  for(const [i,a] of traces.entries())for(const b of traces.slice(0,i).concat([...prior.values()]))pairs.push([dist(a,b),a.id,b.id]);
  pairs.sort((a,b)=>a[0]-b[0]);
  const round=x=>Math.round(x*1000)/1000;
  console.log('球路去重',pairs.length, pairs.slice(0,4));
  assert.equal(prior.size,25);
  assert(pairs[0][0]>.14,'归一后球心最大差需大于 14 厘米');
  assert.equal(seen.size,rows.length);
  // 正反对照。只改输入时机、前后方向、距离、防守人状态或卡片，复用同一个发球点。
  const spec=(key,slot,context)=>gm.personalHandles(A[key]).find(m=>m.slot===slot && m.context===context);
  const basic=spec('joe','FX','open'),covered=spec('joe','FX','mark');
  function chosen(row,opts,key='joe'){return gm.handleId(start(PH,key,row,1,120,opts).p);}
  assert.equal(chosen(basic,{basic:true}),'pushCross');
  assert.equal(chosen(basic,{basic:true,phase:1.5*Math.PI}),basic.id);
  assert.equal(chosen(basic,{gap:1.22}),'scissor');
  assert.equal(chosen(basic,{gap:1.8}),covered.id);
  assert.equal(chosen(basic,{gap:1.8,angle:180}),basic.id);
  assert.equal(chosen(basic,{gap:1.8,stun:1}),basic.id);
  assert.equal(chosen(basic,{gap:2.4}),basic.id);
  assert.equal(chosen(spec('joe','FX','drive'),{gap:1.22}),'scissor');
  assert.equal(chosen(spec('joe','FX','back'),{gap:1.22}),'scissor');
  assert.equal(chosen(spec('joe','FD','drive'),{gap:1.22}),'guard');
  assert.equal(spec('rodman','Ss','drive').base,'powerCross');
  assert.equal(spec('rodman','BX','mark').base,'rockBack');
  assert(!spec('rodman','FD','drive'),'低控球不获得不满足条件的内外晃');
  for(const key of [small,tall,'y2008BOS_rallen','kyrie','curry','lebron','rodman','shaq']){
    for(const m of gm.personalHandles(A[key]).filter(m=>m.slot==='Ss'||m.slot==='FX'))play(key,m,-1,30);
  }
  let seasonPlays=0;
  for(const key of examples.values()){
    const m=spec(key,'FX','drive')||spec(key,'Ss','drive');
    assert.equal(chosen(m,{},key),m.id,key+' 代表卡实战');
    seasonPlays+=Number(seasoned.has(key));
  }
  assert(examples.size>=192 && seasonPlays>=190);
  console.log('PASS 个人运球', {cards:keys.length,base:base.length,season:season.length,
    counts,low:low.length,profiles:examples.size,different,seasonPlays,heights:[A[small].h,A[tall].h],
    previous:initial.length,added:seen.size,priorCompared:prior.size,distinctFloors:floors.size,...Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,round(v)]))});
  return seen;
}
module.exports={run};
if(require.main===module)run(require('./replay-record.cjs').load(null,()=>.36,true));
