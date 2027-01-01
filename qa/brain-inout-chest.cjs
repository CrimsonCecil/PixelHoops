// node qa/brain-inout-chest.cjs [--profile C1.json]
// 取 ce251be 经理人 C1 中作出拨向的原始一帧，比较起步轨迹和镜像。
// 只取当时可见的守将。预判不读取下一拍，实测位移只用于独立核对执行层。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const load=Module._extensions['.js'];
Module._extensions['.js']=(m,file)=>{
  if(!file.endsWith('/brain3.js'))return load(m,file);
  const src=fs.readFileSync(file,'utf8');
  m._compile(src.replace('PH.Brain3 = { create,','PH.Brain3 = { inoutChest, create,'),file);
};
const {begin}=require('./brain-handles.cjs');
Module._extensions['.js']=load;
const {game:g,Brain3:B}=PH,{G,t5:A}=g;
const sites=[
  // #4 F4921，杰伦·格林 起步。
  {seed:6201,keys:['kgeorge', 'strus', 'jgreen', 'holiday', 'klay', 'kuminga'],id:2,f:4921,
   p:[3.9009167, 8.8044827, -9.9110207, -1.3016826, -3.8159011],q:[2.8961744, 9.4309862, 0.2300032, 3.5063754, -0.5575534],
   input:[-0.9745552, 0.2241477],real:[-1, 0.2752083, 8.4570189],first:[-7.6715957, 3.4609415],hazard:true},
  // #5 F8215，克莱 起步。
  {seed:6248,keys:['jgreen', 'klay', 'portis', 'nash', 'holiday', 'markkanen'],id:1,f:8215,
   p:[-2.4185721, 5.0168488, 0, 0, 1.2549147],q:[-2.4164533, 6.28709, 2.4023163, -3.7592328, -1.5724643],
   input:[-0.7396053, 0.6730408],real:[-1, 0.2962307, 6.5272153],first:[-3.9150176, 5.1776242],hazard:true},
  // #5 F12557，克莱 起步。
  {seed:6248,keys:['jgreen', 'klay', 'portis', 'nash', 'holiday', 'markkanen'],id:1,f:12557,
   p:[1.4066697, 4.6788915, -5.275336, 3.3632383, 2.5413554],q:[1.4982108, 5.664254, -3.0208808, 1.0263069, -1.6634313],
   input:[0.7396053, 0.6730408],real:[1, 0.2962307, 6.5272153],first:[3.9150176, 5.1776242],hazard:true},
  // #164 F6084，杜兰特 起步。
  {seed:6201,keys:['nash', 'durant', 'wemby', 'lebron', 'klay', 'shaq'],id:1,f:6084,
   p:[-6.0650347, 8.5910351, -1.7808048, 5.520791, -10.7900635],q:[-4.6581414, 8.8665348, -1.9657512, -0.5419593, 3.334967],
   input:[0.7396053, 0.6730408],real:[1, 0.285764, 7.050689],first:[4.1961253, 5.6203497],hazard:false},
];
for(const site of sites)for(const side of [1,-1]){
  const point=([x,y,vx,vy,face])=>({x:x*side,y,vx:vx*side,vy,face:side===1?face:Math.PI-face});
  const p=point(site.p),q={...point(site.q),z:0,visible:true,screened:0,stun:0};
  const u={x:site.input[0]*side,y:site.input[1]};
  const [os,T,sp]=site.real,dt=1/60;
  // 第一帧带横移，不能只算手势直线。
  const a={dx:u.x,dy:u.y,os:os*side,T,sp};
  const v=A.inoutStride(a,0,dt/T,dt);
  assert(Math.abs(v.vx-site.first[0]*side)<.0001 && Math.abs(v.vy-site.first[1])<.0001,'首帧必须与实测一致');
  const actors=[site.keys[site.id],'curry'];
  for(const actor of actors){
    const keys=site.keys.slice();keys[site.id]=actor;
    begin(keys,site.seed,'auto');
    const h=G.players[site.id];
    const view={physics:{contact:g.K.bdR,inoutBase:()=>A.inoutBase(h),inoutStride:A.inoutStride}};
    const test=d=>B.inoutChest(view,p,d,u,(d.x-p.x)*(A.HOOP.y-p.y)+(d.y-p.y)*p.x);
    console.log(site.f,side,actor,test(q));
    assert.equal(test(q),site.hazard,'前八帧贴胸才需要避开，#164 后续回追不追溯成起手封路');
    assert(!test({...q,face:q.face+Math.PI}),'守将背身时保留原招');
    assert(!test({...q,y:q.y+1.6}),'拉开距离时不误挡');
    assert(!test({...q,z:.25}),'对手已起跳，不能算作站定');
  }
}
