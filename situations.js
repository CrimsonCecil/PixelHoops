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
 if(['impact','slam','big'].includes(part))return squad(PH,false,8);
 if(['shot','handle','clock'].includes(part))return squad(PH,true,16);
 if(['pair','lob','mill'].includes(part))return duel(PH,part,4);
 const s=SpinReview.stage(PH,'joe',{angle:28,hand:1,gap:1.28});s.d.stun=0;
 Object.assign(s.G.players[4],{x:-4,y:10.6});Object.assign(s.G.players[2],{x:-5.5,y:10.4});
 return {...s,tick(i){
 let n=i-117;
 if(part==='dawn'){s.tick(false);return}
 s.tick(n===0||n===1||n===6||n===7,n<5?0:-45,n>=79?{mx:-.32,my:.95,sprint:true}:{});
 }};
}
function duel(PH,id,seed){
 const gm=PH.game,{G,t5:A}=gm,H=A.HOOP,z=A.zeroInp();
 const power=id==='mill',base=id==='lob';
 PH.T3.stop();gm.seed(seed);
 gm.newGame({mode:'2p',arch0:power?'shaq':base?'jordan':'ginobili',arch1:'white',target:21,fouls:false});
 const [p,d]=G.players;
 Object.assign(G,{off:0,phase:'live',time:20,needClear:false,tips:null,chk:null,intro:null});
 const x=base?2.8:0,y=H.y-(base?.55:power?2.65:3.65);
 Object.assign(p,{hasBall:true,x,y,vx:base?-5:0,vy:base?0:5.6,speed:5.6,face:base?Math.PI:Math.PI/2,stam:100,ctrl:'p1'});
 Object.assign(d,{hasBall:false,x:base?1.46:power?-.48:.64,y:H.y-(base?1.18:power?.88:1.92),vx:0,vy:0,face:base?.56:-Math.PI/2,stam:100,ctrl:'p2'});
 delete d.pose.passHands;G.vopt.replay=false;
 Object.assign(G.ball,{state:'held',holder:0,x,y,z:1,dead:false,lastTouch:0});
 if(power)gm._dbg.startDunk(p,gm._dbg.finPlan(p),'a2','two');
 else gm._dbg.startFinish(p,{...z,a1:true,mx:-1,my:0,dx:.86,dy:-.5,rs:true,rsPad:true},base?'lay':'stick','a1');
 const a=p.action;
 return {G,p,d,tick(i){
   const hold=!power&&a&&(a.inSteps||a.t+1e-9<a.ideal);
   gm.tick(1/60,q=>q===p?{...z,a1:!!hold}:{...z,a1:i===(base?12:power?21:45),a3:i<12});
 }};
}
function squad(PH,final,seed){
 const {game:g,T3}=PH,{G,t5:A}=g,H=A.HOOP,z=A.zeroInp();
 T3.stop();g.seed(seed);
 T3.start({slots:['rallen','nash','zion','fox','white','kat'].map(arch=>({arch,role:'human'})),local:0,target:13,clock:24,replay:false,fouls:false});
 const [p,h,s,d,e,f]=G.players;
 Object.assign(G,{time:20,phase:'live',off:0,intro:null,needClear:false,shotClock:final?2.5:18,chk:null,score:final?[10,11]:[8,9],tape:null});
 G.vopt.replay=false;
 const points=final?[[0,7.08],[-2.55,3.19],[2.35,1.77],[1.87,5.07],[-2.14,1.77],[1.66,1.06]]:[[-4.2,1.96],[1.55,3.34],[-2.44,4.43],[-3.2,1.05],[.85,1.08],[-.43,1.34]];
 G.players.forEach((m,i)=>Object.assign(m,{x:points[i][0],y:H.y-points[i][1],vx:0,vy:0,vz:0,z:0,stun:0,action:null,speed:0,hasBall:m===h,face:Math.atan2(points[i][1],-points[i][0])+(i>2?Math.PI:0),off:false,prev:{},cutUntil:0,cd:0}));
 Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1.25,dead:false,lastTouch:h.id,noPick:0});
 Object.assign(T3.T,{acquired:19,nextPass:19.8,nextPick:Infinity});
 Object.assign(h,{vx:final?2:-2,vy:4.6,speed:5.1});
 g._dbg.startFinish(h,{...z,mx:final?.48:-.4,my:.87},'lay','a1');
 let up=false,caught=-1,go=-1;
 return {G,p,d,tick(i){
  const pad=G.players.map(()=>({...z}));
  pad[1].a1=i<24; if(i===23)Object.assign(pad[1],{pass:true,passKind:'chest',to:p});
  if(i===18)pad[4].a1=true;
  if(p.hasBall&&caught<0)caught=i;
  if(final){
    const j=i-87;
    if(i===56||i===57)Object.assign(pad[0],{a3:true,rs:true,rsPad:true,dx:-1,dy:0});
    const hold=j>=0&&!up&&(j===0||p.action&&!p.action.released&&p.action.t<WinningShotQA.holdFor(p.action));
    if(j>0&&!hold)up=true;
    pad[0].a1=!!hold;
    Object.assign(pad[3],{mx:i>40&&i<75?-.61:0,my:i>44&&i<68?-.37:j>2&&j<13?-.44:0,a1:j===11,a3:i>45&&j<11});
    if(i<35)pad[2].mx=.43;
    if(i>68&&i<117)Object.assign(pad[2],{mx:-.45,my:.21});
    if(i>=30&&i<=73)pad[5].mx=.36;
    if(i>78&&i<120)pad[5].mx=-.27;
    if(i>70&&i<116)pad[1].mx=-.48;
    if(i>80&&i<126)pad[4].mx=-.37;
  }else{
    if(caught>=0&&i===caught+14)Object.assign(pad[0],{pass:true,passKind:'bounce',to:s});
    if(caught>=0&&i>=caught+3&&i<caught+36)Object.assign(pad[2],{mx:.43,my:.72,sprint:true});
    if(s.hasBall&&go<0)go=i;
    if(go>=0&&i<go+14)Object.assign(pad[2],{mx:.37,my:.91,sprint:true,a2:i===go+6||i===go+7});
    if(i>27&&i<55)Object.assign(pad[3],{mx:-.42,my:-.4});
    if(i<20)pad[5].mx=.36;
    if(i>57&&i<85)pad[5].mx=-.35;
    if(go>=0&&i===go+20)pad[5].a1=true;
    if(i>70&&i<110)pad[1].mx=.62;
    if(i>75&&i<112)pad[4].mx=.45;
  }
  T3.tick(1/60,pad);
 }};
}
