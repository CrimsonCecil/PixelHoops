// 经理人「西蒙斯等」01-02 12:28，30 Hz F2621。重建防板落地站位，持球人与队友全程电脑，防守按下方轨迹复现。
'use strict';
function trial(PH,start,{key='hgilmoar01',mode='screened',side=1,seed=83,draw}={}) {
  const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
  start(['bensimmons','haliburton',key,'y2021WAS_hwestbru01','y1996WSB_hhowarju01','ad'],'auto',seed);
  A.checkStep(2);
  Object.assign(G,{time:86.783,phase:'live',off:1,score:[6,6],shotClock:18,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null,lastShot:null});
  const positions=[[-1.908, 5.791, -0.445, -1.546, -8.124, 92.799],
    [3.299, 6.326, 0, 0, -4.276, 92.895],
    [0.584, 13.5, 1.075, 0.921, -5.045, 90.025],
    [-1.619, 7.386, 1.647, -1.072, -6.86, 93.118],
    [-1.075, 11.88, -0.25, 0.897, -5.51, 90.307],
    [0.653, 12.186, 0.765, 1.293, -4.906, 90.139]];
  if(mode==='open')positions[5]=[-1.5,10.8,0,0,0,90];
  if(mode==='deny')positions[5]=[3.15,7.15,0,0,0,90];
  if(mode==='middle')positions[5]=[1.96,9.91,0,0,0,90];
  const P=G.players,[,q,h]=P;
  positions.forEach(([x,y,vx,vy,face,stam],j)=>Object.assign(P[j],{x:x*side,y,vx:vx*side,vy,face:side===1?face:Math.PI-face,
    stam,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,hasBall:false,action:null,prev:A.zeroInp()}));
  Object.assign(G.ball,{state:'loose',holder:-1,x:h.x,y:h.y,z:1,wasShot:true,dead:false});
  A.pickup(h);G.time=87.383;
  for(const p of P)Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y});
  Object.assign(h,{landT:87.35,landS:'two',rebLandEnd:87.45,cd:.067});
  // 按录像前进方向还原已选定的右侧翼清球点，左右对照同时镜像。
  h.ai.lift3={spot:{x:side*5.9,y:7.2},until:G.time+.45};
  Object.assign(T,{nextPass:88.18,nextPick:90});
  if(!G.needClear||!h.ai.boardOut||!T.brain)throw Error('未进入防板清球');
  Object.assign(G.fx,{hit:0,slow:0,slowC:0,slowScale:null});game.seed(seed);
  const r={key,mode,side,seed};
  // 原录像的连续防守走位，仅在复现原封堵时使用。在途和之后由比赛接管。
  const defense=[
    [[-1.619, 7.386, 1.647, -1.072, -6.86], [-1.075, 11.88, -0.25, 0.897, -5.51], [0.653, 12.186, 0.765, 1.293, -4.906]],
    [[-1.585, 7.343, 0.835, -1.329, -7.232], [-1.065, 11.917, 0.494, 1.19, -5.53], [0.681, 12.211, 0.878, 0.575, -5.225]],
    [[-1.578, 7.293, -0.038, -1.559, -7.603], [-1.028, 11.964, 1.311, 1.485, -5.561], [0.713, 12.211, 1.003, -0.199, -5.384]],
    [[-1.598, 7.241, -0.728, -1.533, -7.974], [-0.961, 12.021, 2.257, 1.784, -5.604], [0.75, 12.184, 1.14, -0.999, -5.703]],
    [[-1.619, 7.196, -0.601, -1.264, -8.297], [-0.859, 12.088, 3.34, 2.051, -5.659], [0.792, 12.131, 1.292, -1.796, -6.021]],
    [[-1.636, 7.161, -0.465, -0.979, -8.297], [-0.719, 12.159, 4.463, 2.143, -5.729], [0.839, 12.051, 1.457, -2.608, -6.34]],
    [[-1.642, 7.147, -0.119, -0.251, -8.466], [-0.568, 12.226, 4.565, 1.977, -5.822], [0.893, 11.942, 1.683, -3.492, -6.659]],
    [[-1.642, 7.147, 0, 0, -8.466], [-0.413, 12.287, 4.668, 1.749, -5.927], [0.956, 11.805, 1.962, -4.279, -6.977]],
    [[-1.642, 7.147, 0, 0, -8.128], [-0.261, 12.338, 4.398, 1.464, -6.039], [1.025, 11.655, 2.088, -4.553, -7.296]],
    [[-1.642, 7.147, 0, 0, -7.79], [-0.128, 12.375, 3.892, 0.964, -6.155], [1.096, 11.501, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.452], [-0.013, 12.397, 3.31, 0.549, -6.265], [1.167, 11.346, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.116], [0.082, 12.405, 2.702, 0.171, -6.365], [1.238, 11.191, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.099], [0.167, 12.397, 2.64, -0.373, -6.449], [1.309, 11.036, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.11], [0.266, 12.375, 3.071, -0.759, -6.521], [1.38, 10.881, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.122], [0.378, 12.34, 3.414, -1.158, -6.584], [1.451, 10.727, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.134], [0.497, 12.292, 3.594, -1.513, -6.638], [1.522, 10.572, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.146], [0.614, 12.236, 3.496, -1.726, -6.685], [1.593, 10.417, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.158], [0.728, 12.174, 3.404, -1.9, -6.727], [1.664, 10.262, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.17], [0.84, 12.107, 3.321, -2.042, -6.763], [1.734, 10.107, 2.129, -4.644, -7.424]],
    [[-1.642, 7.147, 0, 0, -7.182], [0.972, 12.022, 4.151, -2.748, -6.795], [1.806, 9.953, 2.172, -4.624, -7.415]],
    [[-1.642, 7.147, 0, 0, -7.194], [1.108, 11.927, 4.069, -2.868, -6.823], [1.888, 9.804, 2.697, -4.319, -7.296]],
    [[-1.642, 7.147, 0, 0, -7.206], [1.242, 11.829, 3.993, -2.973, -6.848], [1.989, 9.667, 3.127, -4.036, -7.195]],
    [[-1.642, 7.147, 0, 0, -7.219], [1.374, 11.729, 3.953, -3.03, -6.871], [2.077, 9.522, 2.652, -4.366, -7.308]],
    [[-1.642, 7.147, 0, 0, -7.231], [1.505, 11.626, 3.908, -3.09, -6.893], [2.171, 9.388, 2.892, -3.968, -7.224]],
    [[-1.642, 7.147, 0, 0, -7.243], [1.634, 11.522, 3.863, -3.147, -6.912], [2.278, 9.264, 3.314, -3.62, -7.113]],
    [[-1.642, 7.147, 0, 0, -7.255], [1.761, 11.415, 3.82, -3.201, -6.93], [2.398, 9.157, 3.713, -3.005, -6.963]]
  ];
  for(let i=0;i<265 && G.phase==='live' && G.off===0;i++){
    if(mode==='screened' && i<50 && r.begin==null) {
      const frame=Math.floor(i/2);
      defense[frame].forEach((point,j)=>{
        const [x,y,vx,vy,face]=point.map((v,k)=>i%2?(v+defense[frame+1][j][k])/2:v);
        Object.assign(P[j+3],{x:x*side,y,vx:vx*side,vy,speed:Math.hypot(vx,vy),face:side===1?face:Math.PI-face});
      });
    }
    T3.tick(1/60,{});
    if(draw)draw(i);
    if(i===12)r.step=+(h.x*side-.584).toFixed(2);
    if(T.pass?.from===h){
      r.begin??=i;r.to??=T.pass.to.id;
      if(T.pass.t>=0)r.release??=i;
    }
    if(!G.needClear&&T3.holder())r.clear??=[i,T3.holder().id];
    if(r.to===1&&q.hasBall&&T.lastPass?.from===h&&T.lastPass.to===q&&r.caught==null){
      r.caught=i;
      r.arc=game.isThree(q.x,q.y)&&!G.needClear;
      r.room=+Math.min(...P.slice(3).map(d=>Math.hypot(q.x-d.x,q.y-d.y))).toFixed(2);
    }
    if(G.lastShot){
      const {who,pts,made}=G.lastShot;
      r.shot??=[i,who,pts,!!made];if(!draw)break;
    }
  }
  r.lost=G.stats[h.id].tov;
  return r;
}
if(typeof module!=='undefined')module.exports=trial;
if(typeof require!=='undefined'&&require.main===module){
  const {start}=require('./brain-teamwork.cjs');
  const assert=require('node:assert/strict');
  const run=opt=>{const row=trial(PH,start,opt);console.log(JSON.stringify(row));return row;};
  for(const side of [1,-1]) {
    const screened=run({side}), open=run({side,mode:'open'});
    const deny=run({side,mode:'deny'}), middle=run({side,mode:'middle'});
    const guard=run({side,key:'nash'}), big=run({side,key:'mrobinson'});
    assert(screened.begin>0 && screened.release<=36 && screened.to===1 &&
      screened.arc && screened.room>3 && !screened.lost,'近身封线时先调整站位，再送到弧外空位');
    assert(screened.shot?.[1]===1 && screened.shot[2]===3 &&
      screened.shot[0]-screened.caught<=30,'接稳后半秒内实际投出三分');
    assert(open.release<screened.release && open.arc,'传线畅通直接传，不强制横移');
    // 中段防守人在默认档会追往侧翼，原版也在第 66 拍等到传线打开。C1 仍应自带过线。
    const profile=process.argv.includes('--profile');
    if(!profile)assert(middle.begin===66 && middle.release===73 && middle.caught===90 &&
      middle.arc && !middle.lost,'中段防守离开球路后按原有时序出球并接稳');
    for(const r of (profile?[deny,middle]:[deny]))assert(r.clear?.[1]===2 && !(r.begin<r.clear[0]),
      '贴住射手或中段拦截时不硬传，保留自带出线');
    assert(guard.arc && guard.release<screened.release && big.clear?.[1]===2,
      '同位置换人，保留阅读和传球速度的差异');
  }
}
