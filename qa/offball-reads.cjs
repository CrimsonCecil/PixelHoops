// node qa/offball-reads.cjs [--profile C1.json]。固定喂球人/防守站位，只检验被测球员的真实脚步。
(function(){
  'use strict';
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const round=n=>+n.toFixed(3);
  function drill(PH,kind='tape',side=1,key='rsheppard',brain=true){
    const {game:g,T3:t}=PH,{G,t5:A}=g,{T}=t;
    const keys=['draymond',key,kind==='pair'?'kuminga':'gobert','mccollum','daniels','ejiofor'];
    t.stop();g.seed(911);
    t.start({clock:24,replay:false,brain,local:0,slots:keys.map((arch,i)=>({arch,role:(i===1||kind==='pair'&&i===2)?'cpu':'human'}))});
    if(!!T.brain!==brain)throw Error('引擎模式不匹配');
    A.checkStep(2);
    // 经理人录像 31.067 秒。只还原站位，改变相对方位或护筐角色做对照。
    const at=kind==='tape' ? [[1.58,4.704],[-6.877,10.991],[5.181,8.032],[.819,6.3],[-5.938,9.913],[5.424,9.588]] :
      [[1.5,6.4],[-5.2,9],[5.4,9.8],[2.7,6.2],[-4.4,8.1],[4.6,9.5]];
    if(kind==='loose')at[4]=[-6.8,6.35];
    if(kind==='vcut'){at[1]=[-5.4,7.55];at[4]=[-5.55,6.1];}
    if(kind==='drop')at[4]=[-4.4,10.1];
    if(kind==='corner'){at[1]=[-6.91,11.85];at[4]=[-2.4,10];}
    if(kind==='pair')at.splice(0,6,[0,5],[-5.2,7.4],[5.2,7.4],[2.8,4.4],[-4.75,6.45],[4.75,6.45]);
    if(kind==='occupied')at[2]=[-1.5,11.3];
    if(kind==='exit'){at[1]=[-1.6,11.9];at[4]=[-.6,11.7];}

    const P=G.players,[h,p]=P,marks=new Map();
    Object.assign(G,{time:30,phase:'live',off:0,shotClock:18,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
    P.forEach((q,i)=>{
      const [x,y]=at[i],opp=P[(i+3)%6];
      Object.assign(q,{x:x*side,y,vx:0,vy:0,stam:82,z:0,vz:0,stun:0,opp,speed:0,cd:0,action:null,
        post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
      if(i>=3)marks.set(q,opp);
    });
    for(const q of P)q.face=Math.atan2(h.y-q.y,h.x-q.x);
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);
    Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:40,nextPick:40,cover:null,swap:null,lastPass:null,
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
    Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});
    G.needClear=false;
    if(!brain)for(const p of P.slice(1,3))p.m3={m:'move',on:false,P:{},at:G.time,leg:0,legAt:0};
    const path=[],routes=[],partner=[],from=g.distHoop(p);
    let best=0,window=0,advance=0;
    for(let f=0;f<90;f++){
      if(kind==='vcut'&&f===15){Object.assign(P[5],{x:-1.45*side,y:11.38});Object.assign(P[4],{x:-4.35*side,y:9.75});}
      if(kind==='help'&&f===18)Object.assign(P[5],{x:-1.45*side,y:11.38,vx:0,vy:0});
      t.tick(1/60,{});
      const c=T.brain?.last?.[1],route=c?.motion||c?.route||p.ai.offRead?.motion||c?.kind;
      if(routes.at(-1)?.[1]!==route)routes.push([f,route]);
      const gap=Math.min(...P.slice(3).map(q=>dist(q,p)));
      const line=Math.min(...P.slice(3).map(q=>{
        const x=p.x-h.x,y=p.y-h.y,u=Math.min(1,Math.max(0,((q.x-h.x)*x+(q.y-h.y)*y)/(x*x+y*y||1)));
        return Math.hypot(q.x-h.x-x*u,q.y-h.y-y*u);
      }));
      if(kind==='pair')partner.push([round(g.distHoop(p)),round(g.distHoop(P[2])),!!(p.cutUntil>G.time),!!(P[2].cutUntil>G.time),T.brain?.last?.[2]?.motion]);
      path.push([round(p.x),round(p.y),round(gap),round(line)]);
      if(gap>1.9&&line>.75&&dist(h,p)>2.25&&dist(P[2],p)>1.65&&(g.isThree(p.x,p.y)||g.distHoop(p)<3))window++;else window=0;
      best=Math.max(window,best);advance=Math.max(advance,from-g.distHoop(p));
    }
    return {kind,key,side,brain,at,routes,path,partner,best,advance:round(advance),depth:round(g.distHoop(p)),travel:round(dist(p,{x:at[1][0]*side,y:at[1][1]}))};
  }
  function run(PH){
    const results=[];
    for(const side of [-1,1]){
      const test=(kind,key,brain,check)=>{
        const q=drill(PH,kind,side,key,brain);
        const {routes,best,advance,depth,travel}=q;
        const row={side,kind,key,brain,best,advance,depth,travel,routes};
        if(!check(q))throw Error('无球回归 '+JSON.stringify(row));
        results.push(row);
      };
      const sh='rsheppard';
      for(const brain of [true,false]){
        test('tape',sh,brain,q=>q.travel>2 && q.best>=18 && q.depth>6.75);
        test('deny',sh,brain,q=>q.advance>3 && q.depth<2.6 && q.best>=18);
        test('corner',sh,brain,q=>q.travel<.4 && q.best>=60);
        test('pair',sh,brain,q=>{
          const [a,b]=q.partner[60];
          return Math.min(a,b)<2.8 && Math.max(a,b)>6.6 && !q.partner.some(x=>x[2]&&x[3]);
        });
      }
      test('drop',sh,true,q=>q.advance<.5 && q.depth>6.75 && q.best>=18);
      test('help',sh,true,q=>q.advance>1.3 && q.advance<3 && q.depth>6.75 && q.best>=18);
      test('occupied',sh,true,q=>q.advance<.5 && q.best>=18);
      test('exit',sh,true,q=>q.travel>4 && q.depth>6.7 && q.best>=18);
      test('vcut',sh,true,q=>q.advance>1.2 && q.best>=18 && q.routes[0][1]==='plant' &&
        q.routes.some(([f,r])=>r==='lift' && f>12 && f<32));
      for(const k of [sh,'klay'])test('loose',k,true,q=>q.depth>6.75 && q.best>=18);
      for(const k of ['kuminga','gobert'])test('loose',k,true,q=>q.advance>3 && q.depth<2.6 && q.best>=18);
    }
    return results;
  }
  if(typeof module!=='undefined' && module.exports){
    require('./brain-teamwork.cjs');
    module.exports={drill,run};
    if(require.main===module)console.table(run(PH).map(({routes,...q})=>q));
  } else window.OffBallQA={drill,run};
})();
