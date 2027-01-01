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
  // 492d2c8 中当前未贴身的迎面补防，以及启动时仍在远离的反例。
  // #181 F7722，韦斯特法尔 起步。
  {seed:1748404864,keys:['hwestppa01', 'wiggins', 'pacomedadiet', 'hseymopa01', 'camjohnson', 'hwaltobi01'],id:0,f:7722,
   p:[-6.60158, 10.6931877, -0.2973509, -0.8947998, -1.5122052],q:[-4.9652968, 11.126066, -2.5030982, -0.6733307, 3.4002176],
   input:[0.7071068, 0.7071068],real:[-1, 0.2705358, 7.8846291],first:[6.5446146, 4.3311579],hazard:true,closing:true},
  // #181 F10291，维金斯 起步。
  {seed:1748404864,keys:['hwestppa01', 'wiggins', 'pacomedadiet', 'hseymopa01', 'camjohnson', 'hwaltobi01'],id:1,f:10291,
   p:[-6.4922688, 12.2878946, 1.8305944, -6.2527481, -1.4006834],q:[-5.2128796, 12.8718727, 0.4995827, -3.4560779, -8.9965726],
   input:[0.7396053, 0.6730408],real:[-1, 0.293141, 6.6778543],first:[5.6569174, 3.4798767],hazard:true,closing:true},
  // #193 F3937，克拉克森 起步。
  {seed:787354674,keys:['clarkson', 'tmac', 'wcj', 'ginobili', 'alphadiallo', 'kornet'],id:0,f:3937,
   p:[-5.5717474, 10.1244608, 4.4946711, -3.9271989, 0.2303451],q:[-4.2644541, 10.7735521, 0.3686779, 3.4973278, -2.6807366],
   input:[0.9745552, 0.2241477],real:[-1, 0.280057, 8.1613783],first:[8.1164635, 0.2550001],hazard:false,closing:false},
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
    // #181 两次预计贴近 1.347m / 1.352m，介于默认 1.34m 与 C1 1.36m 之间。
    // 锁定这三组新增原局的 C1 半径，避免换配置后还要求相同的碰撞预测。
    const view={physics:{contact:site.closing==null?g.K.bdR:.8,inoutBase:()=>A.inoutBase(h),inoutStride:A.inoutStride}};
    const test=d=>B.inoutChest(view,p,d,u,(d.x-p.x)*(A.HOOP.y-p.y)+(d.y-p.y)*p.x);
    console.log(site.f,side,actor,test(q));
    assert.equal(test(q),site.hazard,'前八帧贴胸才需要避开，#164 后续回追不追溯成起手封路');
    if(site.closing){
      assert(!test({...q,vx:0,vy:0}),'同站位停下时前八帧内不再扑进来');
      assert(!B.inoutChest({physics:{...view.physics,contact:.78}},p,q,u,(q.x-p.x)*(A.HOOP.y-p.y)+(q.y-p.y)*p.x),'默认半径下尚未进入试算范围');
    }
    assert(!test({...q,face:q.face+Math.PI}),'守将背身时保留原招');
    assert(!test({...q,y:q.y+1.6}),'拉开距离时不误挡');
    assert(!test({...q,z:.25}),'对手已起跳，不能算作站定');
  }
}
