function oop(PH, key='shaq',depth=2.05,seed=6){
 const {game:g,T3}=PH,{G,t5:A}=g, H=A.HOOP;
 T3.stop();g.seed(seed*7919);
 T3.start({slots:['nash',key,'kat','white','ad','zion'].map(arch=>({arch,role:'human'})),local:0,target:99,clock:0,replay:false});
 const [h,p,s,a,b,d]=G.players;
 Object.assign(G,{time:10,phase:'live',off:0,intro:null,needClear:false,shotClock:24,chk:null});
 const put=(pl,x,y,hasBall=false)=>Object.assign(pl,{x,y,vx:0,vy:0,vz:0,z:0,stun:0,action:null,speed:0,hasBall,face:Math.PI/2,off:false,prev:{},cutUntil:0});
 put(h,-4.8,H.y-5.7,true);put(p,.85,H.y-depth);put(s,6.4,5.4);put(a,-6.6,1.8);put(b,5.7,6.2);put(d,-5.1,10);
 Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1.25,dead:false,noPick:0});
 Object.assign(T3.T,{acquired:8,nextPass:9.8,nextPick:Infinity});
 let tapped=false;
 return {G,p,tick(i){let P=T3.T.pass;let press=!!P?.oop&&!tapped&&P.t>=0&&P.duration-P.t<=P.oop.lead;
 if(press)tapped=true;
 T3.tick(1/60,{[h.id]:{...A.zeroInp(),...(i<=5?{mx:.8,my:.6,k3:{Y:i===0||i===5}}:{})},[p.id]:{...A.zeroInp(),k3:{X:press}}})}}
}
function rejection(PH,seed,pressFrame,x,gap) {
 const gm=PH.game,{G,t5:A}=gm;PH.T3.stop();gm.newGame({mode:'2p',arch0:'jordan',arch1:'ad',target:99});gm.seed(seed);
 const [p,d]=G.players,H=A.HOOP;
 Object.assign(G,{off:0,phase:'live',needClear:false,tips:null,chk:null,intro:null});
 Object.assign(G.ball,{state:'held',holder:0,x:0,y:H.y-3,z:1});
 Object.assign(p,{hasBall:true,x:0,y:H.y-2.7,vx:0,vy:3.4,face:Math.PI/2,stam:100,ctrl:'p1'});
 Object.assign(d,{hasBall:false,x,y:p.y+gap,vx:0,vy:0,face:-Math.PI/2,stam:100,ctrl:'p2'});
 delete d.pose.passHands;G.vopt.replay=false;
 const z=A.zeroInp(),held={...z,a1:true};gm._dbg.startFinish(p,held,'lay','a1');
 const a=p.action;
 return {p,d,G,a,tick(i){gm.tick(1/60,q=>q===p?(a.inSteps||a.t+1e-9<a.ideal?held:z):i===pressFrame?held:z)}};
}
function makePlay(PH,part){
 const g=PH.game;g.setAudioSink(null);
 if(part==='block')return rejection(PH,1,18,-.6,1.45);
 if(part==='impact')return ContactImpactQA.stage(PH,4,false);
 if(part==='shot'||part==='handle')return clutch(PH,16);
 if(part==='pair')return oop(PH);
 if(part==='mill')return oop(PH,'carter',1.3);
 if(part==='big')return WinningDunkQA.stage(PH,'t3',6);
 if(part==='slam')return WinningDunkQA.stage(PH,'t3',1);
 if(part==='lob')return startLob();
 const s=SpinReview.stage(PH,'joe',{angle:28,hand:1,gap:1.28});s.d.stun=0;
 Object.assign(s.G.players[4],{x:-4,y:10.6});Object.assign(s.G.players[2],{x:-5.5,y:10.4});
 return {...s,tick(i){
 let n=i-117;
 if(part==='dawn'){s.tick(false);return}
 s.tick(n===0||n===1||n===6||n===7,n<5?0:-45,n>=79?{mx:-.32,my:.95,sprint:true}:{});
 }};
}
function clutch(PH,seed){
 const {G,A,p}=WinningShotQA.stage(PH,'horn',seed),d=G.players[1],z=A.zeroInp();
 Object.assign(G,{gclock:2.5});
 Object.assign(d,{face:-Math.PI/2,x:-.15,y:p.y+1.72,stun:0});
 let up=false;
 return {G,p,d,tick(i){
   const j=i-84;
   const hold=j>=0&&!up&&(j===0||p.action&&!p.action.released&&p.action.t<WinningShotQA.holdFor(p.action));
   if(j>0&&!hold)up=true;
   let inp=hold?{...z,a1:true}:z;
   if(i<2||i===42||i===43)inp={...z,a3:true,rs:true,rsPad:true,dx:i<2?1:-1,dy:0};
   const def={...z,mx:i>17&&i<42?.48:i>=66&&i<77?-.42:0,my:j>2&&j<13?-.5:0,a1:j===12||j===13,a3:j<11};
   PH.game.tick(1/60,q=>q===p?inp:def);
 }};
}
