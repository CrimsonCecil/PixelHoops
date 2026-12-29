// node qa/head-vision.cjs [--profile C1.json]
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {T3,game}=PH,{T}=T3,{G,t5:A}=game;
const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
const delta=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const n=x=>+x.toFixed(3);
function trial({side=1,mode='fake',guard='mccollum',owner='harden',seed0=19201,hold=19,stick=1,tap=2,live=false,trace}={}) {
  const y=live ? 9 : 10.3;
  const left=mode==='covered'?[-5.8,y-.7]:mode==='lane'?[-2.9,7.85]:[-2.2,11.4];
  return stage({keys:[owner,'klay','markkanen',guard,'holiday','jjj'],side,seed0,
    at:[[0,5.55],[-6,y],[6.2,9],[0,7.55],left,[5.8,10.2]],run(){
      const [h,w,,d]=G.players;
      for(const q of G.players)if(live ? q===h : q!==d || mode==='human')q.ctrl='p1';
      const row={mode,side,guard,owner,peak:0,twist:0,min:4,bites:0};
      let biting=false;
      const pass=mode==='pass' || mode==='skip';
      for(let i=0;i<hold+(pass ? 66 : 26);i++){
        const wind=i<hold,icon=mode!=='plain' && (wind || i===hold&&pass);
        const o={...A.zeroInp(),k3:{RB:icon,A:mode==='pass'&&i===hold,B:mode==='skip'&&i===hold},
          mx:wind ? -.8*stick*side : .71*side,my:wind ? .6*stick : .7,sprint:!wind};
        if(wind && i>=tap)o.mx=o.my=0;
        // 同一人连续两次看左侧，第二次不能反复骗到同一拍。
        if(mode==='repeat' && i>=hold){
          o.k3.RB=i>=hold+5;o.mx=i===hold+5 ? -.8*side : 0;o.my=i===hold+5 ? .6 : 0;
        }
        if(mode==='blind')d.face=Math.PI/2;
        T3.tick(1/60,{0:o});
        const eye=T.brain?.guardEyes?.[d.id],r=eye?.glance;
        const head=PH.headYaw(h), f={i,hx:n(side*h.x),hy:n(h.y),angle:n(head),err:n(delta(head,angle(h,w))),
          sh:n(h.pose.lookTwist||0),dx:n(side*d.x),dy:n(d.y),vx:n(side*d.vx),bite:r?.until>G.time,ball:G.ball.state};
        if(trace)trace(f,eye,h,d);
        if(f.bite && !biting){row.bites++;row.first??=i;}
        biting=f.bite;
        if(mode==='repeat' && i>hold+10 && Math.abs(f.sh)>.25)row.second=true;
        if(i===hold-1){
          const snap=G.rec.at(-1)?.p[h.id];
          row.replay=snap && delta(PH.headYaw(snap),head)<1e-6;
          row.feet=[f.hx,f.hy,n(h.face)];
        }
        if(wind){row.peak=Math.max(row.peak,Math.abs(n(h.pose.neckYaw||0)));row.twist=Math.max(row.twist,Math.abs(f.sh));row.min=Math.min(row.min,f.err);}
        if(i===hold)Object.assign(row,{x:f.dx,v:f.vx});
        if(i===hold+7)Object.assign(row,{after:f.dx,gap:n(f.hx-f.dx)});
        if(i>=hold && f.vx>.05)row.back??=i-hold;
        if(T.pass?.from===h)row.to=T.pass.to.id;
        if(!h.hasBall)row.lost??=i;
        if(w.hasBall || G.players[2].hasBall){row.catch=i;row.receiver=w.hasBall?1:2;break;}
        if(d.stun)row.stun=true;
      }
      row.rim=n(delta(PH.headYaw(h),angle(h,A.HOOP)));
      return row;
    }});
}
// 不按任何键。只固定队友和弱侧防守站位，持球人和领防自主选择、运球、移动、传球。
function auto(owner,covered=false) {
  return stage({keys:[owner,'klay','markkanen','mccollum','holiday','jjj'],seed0:3,
    at:[[0,6],[-6,10.3],[6.2,9],[0,8.2],covered?[-5.7,10]:[-4.1,11.1],[5.8,10.2]],run(){
      const [h,w,,d]=G.players;
      for(const p of G.players)if(p!==h&&p!==d)p.ctrl='p1';
      const r={owner,covered,shown:0};
      for(let i=0;i<39;i++){
        T3.tick(1/60,{});
        const c=T.brain.last?.[0],read=T.brain.guardEyes?.[3]?.glance;
        r.first??=c?.route||c?.kind;
        if(c?.showLook)r.shown++;
        if(delta(PH.headYaw(h),angle(h,w))<.15 && h.pose.lookTwist>.2)r.face??=i;
        if(read?.until>G.time)r.lean??=i;
        if(h.action)r.move??=h.action.kind||h.action.type;
        if(T.pass?.from===h)r.pass??=i;
        if(i===19)r.dx=n(d.x);
      }
      r.x=n(h.x);
      return r;
    }});
}
module.exports={trial,auto};
if(require.main===module){
  const [fake,plain,covered,lane,pass,human,blind,repeat,skip]=
    ['fake','plain','covered','lane','pass','human','blind','repeat','skip'].map(mode=>trial({mode}));
  const mirror=trial({side:-1}), big=trial({owner:'gobert'}),quick=trial({hold:7}),neutral=trial({tap:0});
  const aggressive=trial({seed0:721}),steady=trial({seed0:721,guard:'daniels'});
  const live=trial({live:true}),guarded=trial({live:true,mode:'covered'});
  const cpu=auto('lebron'),marked=auto('lebron',true),center=auto('gobert');
  console.table([fake,plain,covered,lane,pass,human,blind,repeat,skip,mirror,big,quick,neutral,aggressive,steady],
    ['mode','guard','owner','min','twist','first','bites','after','gap','back','lost','to','catch']);
  console.table([cpu,marked,center]);
  for(const r of [fake,mirror,big,aggressive]){
    assert(r.replay && r.min<.1 && r.peak>.45 && r.twist>.25 && r.rim<.1,JSON.stringify(r));
    assert(r.first>7 && r.first<19 && r.bites===1 && r.v<-.8 && r.after<-.2 && r.gap>.35);
    assert(!r.stun && r.to==null && r.lost==null);
  }
  assert.deepEqual(fake.feet,plain.feet);
  assert(plain.after-fake.after>.25 && fake.back-plain.back>=3);
  for(const r of [plain,covered,lane,blind,quick,neutral,human,steady])assert.equal(r.bites,0);
  assert(covered.min<.1 && lane.min<.1 && quick.peak>.3 && neutral.twist===0);
  assert(covered.after===plain.after && lane.after===plain.after && human.after===0);
  assert(repeat.second && repeat.bites===1);
  assert(pass.to===1 && pass.lost===19 && pass.catch>pass.lost && pass.receiver===1);
  assert(skip.to===2 && skip.lost===19 && skip.catch>skip.lost && skip.receiver===2);
  assert(live.bites===1 && !guarded.bites && guarded.after-live.after>.2);
  assert(cpu.first==='lookOff' && cpu.face<cpu.lean && cpu.dx<-.04 && cpu.move==='hesi' && cpu.x>1);
  assert(!marked.shown && !marked.lean && center.pass===0 && !center.shown);
  T3.stop();PH.manager.cancel();
}
