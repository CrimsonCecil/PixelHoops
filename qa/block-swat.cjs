// node qa/block-swat.cjs [--profile C1.json] [--out file] [--root dir --observe]
// 3V3 库里普通上篮。先交给原追帽训练，记帽后另跑 1.75 秒屏幕时间。米、秒。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
if(!process.argv.includes('--profile'))process.argv.push('--profile',require('node:path').join(__dirname,'block-swat-c1.json'));
const {trial}=require('./chase-drill.cjs');
const {game:{G},render:R,T3}=PH,draw=R.displayRig||PH.dishRig;
const observe=process.argv.includes('--observe'),rows=[];
const delta=(a,b)=>a.map((x,i)=>x-b[i]),len=v=>Math.hypot(...v);
function run(scene,hz=60) {
  const tick=T3.tick;
  let frame=0,load=0;
  T3.tick=function(dt,inp){
    if(++frame===1) G.players[4].y=3;
    const ret=tick.call(this,dt,inp),d=G.players[3];
    if(d.action?.type==='block'&&!d.action.bst && d.pose.blockLoad>0){
      const raw=PH.dishRig(d),k=draw(d);
      for(const key of ['handL','handR'])load=Math.max(load,len(delta(k[key],raw[key])));
    }
    return ret;
  };
  let r;
  try { r=trial({...scene,wings:['nurkic','portis']}); } finally { T3.tick=tick; }
  const d=G.players[3],a=d.action,b=G.ball,t=G.time,side=a?.hitArm===1?'R':'L';
  const row={...r,load};
  assert.equal(G.stats[3].blk,r.blk);
  if(!r.blk||r.pin||!['swat','facial','chase'].includes(r.style)){
    assert(!d.pose.blockSweep);
    return row;
  }
  const k=draw(d),h='hand'+side,s='sh'+side,v=Math.hypot(b.vx,b.vy);
  const origin=[b.x,b.y,b.z],axis=[b.vx/v,b.vy/v],base=delta(k[h],k[s]);
  const gap=len(delta(k[h],origin)),kind=a.swatPath;
  assert(gap<=R.BALL_R+.12 && b.state==='loose' && b.holder===-1);
  Object.assign(row,{kind,sideHit:side,gap,origin,v,vz:b.vz});
  const snap=d.pose.blockSweep;
  if(!observe)assert(kind && snap && snap.t===0 && snap.side===side);
  let prev=b.vz;
  for(let f=1;f<=1.75*hz;f++){
    T3.tick(1/hz,{});
    const e=G.time-t;
    assert.equal(G.stats[3].blk,1);
    if(e>.001 && e<.23 && d.pose.blockSweep){
      const J=draw(d),raw=PH.dishRig(d);
      const replay=draw({...d,action:null,pose:JSON.parse(JSON.stringify(d.pose))});
      assert(len(delta(J[h],replay[h]))<1e-6,'录像不依赖当前 action');
      for(const [u,w] of [[s,'el'+side],['el'+side,h],[h,'fg'+side]]){
        assert(Math.abs(len(delta(J[u],J[w]))-len(delta(raw[u],raw[w])))<1e-6,'挥臂保持骨长');
      }
    }
    if(e>=1/12-1e-6&&!row.at83){
      const J=draw(d),u=delta(delta(J[h],J[s]),base);
      row.at83={f,e,along:u[0]*axis[0]+u[1]*axis[1],dz:u[2],dist:len(u)};
    }
    if(!row.bounce&&b.state==='loose'&&prev<0&&b.vz>0){
      row.bounce={e,distance:Math.hypot(b.x-origin[0],b.y-origin[1]),vz:b.vz};
    }
    prev=b.vz;
    if(b.state!=='loose'||G.phase!=='live') {
      row.result={e,phase:G.phase,off:G.off,holder:b.holder};break;
    }
  }
  if(!observe){
    assert.equal(snap.t,0,'旧录像帧不能跟随当前动作推进');
    if(kind==='spike'){
      assert(row.vz<=-6 && v<7 && row.at83.dz<-.12,'高点下砸');
      assert(row.bounce && row.bounce.e<.38 && row.bounce.vz>3 && row.bounce.vz<6.5,'先落地再弹回争抢');
    }
  }
  return row;
}
for(const key of ['wemby','lebron','gobert','kgeorge']) for(const side of [-1,1])
  for(const [lag,speed,lat] of [[-1.7,-1,.33],[-1.7,-1,1.3],[1.2,6.4,1.3],[1.2,6.4,.88],[3.7,6.4,1.3]])
    for(const sd of [82131,84073,88002,89213])rows.push(run({key,side,lag,speed,lat,sd}));
const single=rows.filter(r=>r.at83&&r.style!=='facial');
const paths={};
for(const r of rows)if(r.kind)paths[r.kind]=(paths[r.kind]||0)+1;
const forward=single.filter(r=>r.at83.along>=.05).length;
if(!observe){
  assert(single.length>=50 && forward>=.9*single.length);
  assert(single.every(r=>r.at83.along>=-.02));
  assert(rows.filter(r=>r.lag===3.7).every(r=>!r.touch&&!r.blk));
  for(const name of ['spike','chase','sweep','tip','press'])assert(paths[name],name);
  for(const side of [-1,1]){
    const scene={key:'gobert',side,lag:-1.7,speed:-1,lat:.33,sd:82131};
    // 相同 60 Hz 输入命中后，分别用 30 / 60 / 120 Hz 走弹地与跟挥。
    const group=[30,60,120].map(hz=>run(scene,hz));
    assert(group.every(r=>r.kind==='spike'&&r.load>.12));
    assert(group.every(r=>r.origin[2]>=2.90 && r.block-r.release>=5),'两侧正面重扣须截到已离手的高球');
    const distances=group.map(r=>r.bounce.distance);
    assert(Math.max(...distances)-Math.min(...distances)<.25);
  }
}
if(process.argv.includes('--out'))fs.writeFileSync(process.argv[process.argv.indexOf('--out')+1],JSON.stringify(rows));
console.log({scenes:rows.length,paths,single:single.length,forward});
