// node qa/brain-dribble-release.cjs [--profile file] [--form file]
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./brain-teamwork.cjs');
const {game,T3} = PH, {G,t5:A} = game, {T} = T3;
const form = process.argv.indexOf('--form');
if (form>=0) require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));

// 经理人录像 rmycykc3138a44v2k，58.12 和 89.05 秒收招。前三帧只用于恢复视线与进攻记忆。
// 每人 x,y,vx,vy,face,stam,stun,stunK,yaw,neckYaw,z。录像未保存具体招式和冷却，按不同假设对照。
const frames = {
1743: [
  {ball:{"x":-5.849,"y":9.175,"z":0.842,"vx":-1.565,"vy":-2.566,"spin":42.889,"under":false,"state":"held","holder":0}, players:[
    [-5.919,8.723,-3.108,-6.234,0.543,65.674,0,"off",0.083,-0.278,0.087],
    [3.662,6.349,3.852,2.956,6.685,86.626,0,"off",0,1.36,0],
    [2.443,11.681,0,0,-3.151,96.484,0,"off",0,0.331,0],
    [-4.585,9.503,0,0,-2.777,88.295,0.343,"daze",0,0.121,0],
    [1.045,12.125,0,0,-1.14,96.5,0,"off",0,-0.632,0],
    [2.737,7.12,-1.719,-1.377,10.1,96.527,0,"spin",0,0.133,0]
  ]},
  {ball:{"x":-5.876,"y":9.051,"z":0.713,"vx":-1.565,"vy":-2.566,"spin":43.163,"under":false,"state":"held","holder":0}, players:[
    [-5.982,8.597,-0.642,-1.316,0.554,65.674,0,"off",0.017,-0.042,0],
    [3.812,6.465,4.709,3.645,6.805,86.47,0,"off",0,1.36,0],
    [2.443,11.681,0,0,-3.146,96.482,0,"off",0,0.345,0],
    [-4.585,9.503,0,0,-2.679,88.295,0.31,"daze",0,0.106,0],
    [1.045,12.125,0,0,-1.137,96.498,0,"off",0,-0.522,0],
    [2.694,7.085,-1.15,-0.965,10.123,96.524,0,"spin",0,0.217,0]
  ]},
  {ball:{"x":-5.887,"y":9.045,"z":0.641,"vx":-1.565,"vy":-2.566,"spin":43.326,"under":false,"state":"held","holder":0}, players:[
    [-5.995,8.57,-0.317,-0.629,0.561,65.674,0,"off",-0.003,0.023,0],
    [3.989,6.603,5.477,4.264,6.87,86.314,0,"off",0,1.36,0],
    [2.443,11.681,0,0,-3.145,96.479,0,"off",0,0.355,0],
    [-4.585,9.503,0,0,-2.623,88.295,0.276,"daze",0,0.062,0],
    [1.045,12.125,0,0,-1.136,96.496,0,"off",0,-0.355,0],
    [2.67,7.063,-0.587,-0.544,10.141,96.522,0,"spin",0,0.408,0]
  ]},
  {ball:{"x":-5.822,"y":9.105,"z":0.675,"vx":-1.565,"vy":-2.566,"spin":43.465,"under":false,"state":"held","holder":0}, players:[
    [-5.998,8.565,0,0,0.563,65.674,0,"off",-0.035,0.029,0],
    [4.172,6.745,5.477,4.264,6.905,86.159,0,"off",0,1.36,0],
    [2.443,11.681,0,0,-3.145,96.477,0,"off",0,0.357,0],
    [-4.585,9.503,0,0,-2.591,88.295,0.243,"daze",0,0.036,0],
    [1.045,12.125,0,0,-1.136,96.493,0,"off",0,-0.355,0],
    [2.664,7.056,-0.029,-0.117,10.141,96.52,0,"spin",0,0.618,0]
  ]}
],
2671: [
  {ball:{"x":5.076,"y":7.009,"z":0.403,"vx":0,"vy":0,"spin":21.097,"under":false,"state":"held","holder":0}, players:[
    [4.882,7.163,4.949,1.138,1.926,77.012,0,"off",0.339,0.628,0],
    [-4.603,7.117,5.953,-3.569,-0.592,93.87,0,"bodyBump",0,0.587,0],
    [-0.318,10.385,-4.281,4.599,2.225,88.115,0,"off",0,1.36,0],
    [0.02,9.441,-0.633,3.513,1.75,89.56,0,"off",0,-0.765,0],
    [-4.141,8.968,1.849,-0.122,5.805,93.428,0,"off",0,-0.815,0],
    [2.175,7.659,-0.756,-0.174,0.689,80.243,0.36,"spin",0.001,-0.886,0]
  ]},
  {ball:{"x":5.229,"y":7.35,"z":0.519,"vx":0,"vy":0,"spin":21.392,"under":false,"state":"held","holder":0}, players:[
    [5.039,7.199,4.643,1.068,1.946,77.012,0,"off",0.132,0.894,0],
    [-4.405,6.998,5.953,-3.569,-0.568,93.714,0,"bodyBump",0,0.579,0],
    [-0.476,10.523,-4.908,3.967,2.304,87.872,0,"off",0,1.36,0],
    [-0.007,9.587,-0.901,4.646,1.781,89.306,0,"off",0,-0.766,0],
    [-4.063,8.974,2.496,0.283,6.093,93.195,0,"off",0,-0.894,0],
    [2.156,7.655,-0.491,-0.113,0.833,80.243,0.327,"spin",0,-1.002,0]
  ]},
  {ball:{"x":5.405,"y":7.531,"z":0.549,"vx":0,"vy":0,"spin":21.676,"under":false,"state":"held","holder":0}, players:[
    [5.186,7.233,4.337,0.997,1.965,77.012,0,"off",0.002,0.928,0],
    [-4.206,6.879,5.953,-3.569,-0.555,93.559,0,"bodyBump",0,0.583,0],
    [-0.649,10.645,-5.203,3.663,2.39,87.628,0,"off",0,-1.36,0],
    [-0.047,9.769,-1.313,5.732,1.824,89.052,0,"off",0,-0.775,0],
    [-3.962,8.995,3.244,0.744,6.382,92.963,0,"off",0,-0.894,0],
    [2.146,7.652,-0.225,-0.052,0.914,80.243,0.293,"spin",0,-1.06,0]
  ]},
  {ball:{"x":5.891,"y":7.678,"z":0.527,"vx":0,"vy":0,"spin":21.951,"under":false,"state":"held","holder":0}, players:[
    [5.322,7.273,3.927,1.416,1.587,76.894,0,"off",-0.089,1.36,0],
    [-4.008,6.76,5.953,-3.569,-0.548,93.403,0,"bodyBump",0,0.592,0],
    [-0.823,10.767,-5.203,3.663,2.443,87.385,0,"off",0,-1.36,0],
    [-0.097,9.972,-1.423,5.923,1.807,89.149,0,"off",0,-0.719,0],
    [-3.833,9.032,4.06,1.253,6.67,92.73,0,"off",0,-0.894,0],
    [2.145,7.652,0,0,0.648,80.243,0.26,"spin",0,-0.777,0]
  ]}
]
};

function trial({i=2671,key='lillard',move=i===1743?'stepback':'cross',def='same',cd=.025,seed0=721,lock='',draw}={}) {
  const keys=[key,'avdija','zubac','delarrea','y2015DAL_dirk','y1997DAL_hgatlich01'];
  const sequence=frames[i], duration=i===1743?10/30:12/30;
  return stage({keys,seed0,at:sequence[0].players,run(){
    const P=G.players,h=P[0];
    Object.assign(G,{shotClock:18,score:i===1743?[7,6]:[12,8],lastShot:null});
    Object.assign(T,{acquired:27.45,nextPass:29.7,nextPick:29.5});
    Object.assign(h,{gotT:27.45,lastMove:move,lastMv:move,lastMoveT:30-duration});
    for(const [k,frame] of sequence.entries()){
      G.time=30-(3-k)/30;
      frame.players.forEach(([x,y,vx,vy,face,stam,stun,stunK,yaw,neckYaw,z],j)=>{
        Object.assign(P[j],{x,y,vx,vy,face,stam,stun,stunK,z,speed:Math.hypot(vx,vy)});
        Object.assign(P[j].pose,{yaw,neckYaw});
      });
      if(def==='recover') Object.assign(P[5],{x:h.x-.85,y:h.y+.8,face:-.78,vx:2,vy:-2,speed:Math.sqrt(8),stun:0,stunK:null});
      Object.assign(G.ball,frame.ball);
      if(k<3){
        h.action={type:'move',kind:move,mv:move,ix:i===2671?1:-1,iy:0,t:duration-(3-k)/30,T:duration};
        T.brain.step(h);
        assert(!T.pass,'收招前没有出球');
      }
    }
    Object.assign(h,{cd,action:null,mvEndT:30,lastMoveT:30});
    if(lock==='land') Object.assign(h,{landT:30,recT:30.2});
    if(lock==='edge') h.prev.a1=true;
    if(lock==='previous') h.gotT=30;
    const r={i,key,move,def,cd,seed0,lock};
    for(let f=0;f<150 && G.phase==='live';f++){
      T3.tick(1/60,{});
      if(!f){
        const c=T.brain.last[0], o=c.options.find(o=>o.kind==='shot');
        Object.assign(r,{first:c.kind,why:c.why,shot:o?.value,blocked:o?.blocked,release:o?.releaseGap,remaining:h.cd});
      }
      if(h.action?.type==='shot') r.jump??=f;
      if(T.pass?.from===h) r.pass??=[f,T.pass.kind,T.pass.to.id];
      if(G.ball.state==='shot' && G.stats[0].fga && r.ball==null)
        Object.assign(r,{ball:f,tpa:G.stats[0].tpa,contest:G.lastShot?.contest,pts:G.ball.shot?.pts});
      if(draw) draw(f,r);
      if(G.ball.holder>0 || G.stats[0].fg || G.ball.state==='loose' || !draw && (r.ball || r.pass || lock)) break;
    }
    return r;
  }});
}
module.exports={trial,frames};
if(require.main===module){
  for(const key of ['lillard','curry']) for(const move of ['cross','stepback']){
    const r=trial({key,move});
    assert(r.first==='shot' && r.jump===0 && !r.pass && r.remaining>0,JSON.stringify(r));
    assert(r.ball>0 && r.tpa===1 && r.pts===3 && r.contest===0,JSON.stringify(r));
    console.log(r.key,r.move,r.why,r.ball,r.contest);
  }
  for(const opts of [{key:'gafford'},{def:'recover'},{i:1743},{lock:'land'},{lock:'edge'},{lock:'previous'}]){
    const r=trial(opts);
    assert(r.first!=='shot' && r.jump!==0,JSON.stringify(r));
    if(opts.lock) assert(r.blocked,JSON.stringify(r));
    console.log(r.i,r.key,r.lock||r.def,r.why,r.blocked||r.release);
  }
}
