// Record the supplied roster, animations and two-player controls without changing any ARCH ratings.
function faceoff(PH,atk,guard,seed,x,depth,dx,dd,run=5){
 const {game:g,T3}=PH,{G,t5:A}=g,H=A.HOOP,z=A.zeroInp();
 T3.stop();g.seed(seed);
 g.newGame({mode:'2p',arch0:atk,arch1:guard,target:21,fouls:false});
 const [p,d]=G.players;
 Object.assign(G,{off:0,phase:'live',time:20,needClear:false,tips:null,chk:null,intro:null});
 const dir=Math.atan2(depth,-x);
 Object.assign(p,{hasBall:true,x,y:H.y-depth,vx:run*Math.cos(dir),vy:run*Math.sin(dir),speed:run,face:dir,hand:1,stam:100,ctrl:'p1'});
 Object.assign(d,{hasBall:false,x:dx,y:H.y-dd,vx:0,vy:0,face:Math.atan2(dd-depth,x-dx),stam:100,ctrl:'p2'});
 G.players.forEach(m=>delete m.pose.passHands);G.vopt.replay=false;
 Object.assign(G.ball,{state:'held',holder:0,x,y:p.y,z:1,dead:false,lastTouch:0});
 return {G,g,p,d,H,z,step:(a={},b={})=>g.tick(1/60,q=>q===p?{...z,...a}:{...z,...b})};
}
function handle(PH,id,seed){
 const shot=id==='range',solo=id==='tip';
 const h=faceoff(PH,shot?'curry':'flagg',shot?'lebron':'edwards',seed,0,shot?7.41:solo?5.53:6.78,shot?-.11:.57,shot?5.58:5.65,0);
 const {G,p,d,z,g,H}=h;
 if(solo)d.off=true;
 let up=false;
 return {...h,tick(i){
  const atk={},def={};
  if(solo){
    if(i>=75&&i<102)Object.assign(atk,{my:.98,mx:.11,sprint:true});
    if(i===102)g._dbg.startFinish(p,{...z,my:1},'lay','a1');
    if(i>=102&&p.action?.type==='layup')atk.a1=p.action.inSteps||p.action.t+1e-9<p.action.ideal;
  }else if(!shot){
    const j=i-46;
    if(j===0||j===3)Object.assign(atk,{rs:true,rsPad:true,a3:true,dx:j?-.707:0,dy:j?.707:1});
    if(j>=41)Object.assign(atk,{sprint:true,my:.98,mx:-.13});
    if(j>21)Object.assign(def,{mx:-.73,my:.49,a3:true});
  }else{
    if(i===18||i===53)Object.assign(atk,{rs:true,rsPad:true,a3:true,dx:i===18?1:-1,dy:0});
    if(i>22&&i<=45)Object.assign(def,{a3:true,mx:.58});
    if(i>61&&i<94)Object.assign(def,{a3:true,mx:-.45,my:-.22});
    const j=i-93;
    const hold=j>=0&&!up&&(j===0||p.action&&!p.action.released&&p.action.t<WinningShotQA.holdFor(p.action));
    if(j>0&&!hold)up=true;
    atk.a1=!!hold;
    if(j>1&&j<16)def.my=-.45;
    if(j===13)def.a1=true;
  }
  h.step(atk,def);
 }};
}
function finish(PH,id,seed,offset){
 const lay=id==='reverse',euro=id==='euro',block=id==='block',slam=id==='thunder';
 const h=lay?faceoff(PH,'edwards','flagg',seed,2.9,.52,1.43,1.3):euro?faceoff(PH,'flagg','edwards',seed,0,3.65,.68,1.86):block?faceoff(PH,'curry','lebron',seed,0,2.77,-.56,1.2,3.5):faceoff(PH,'lebron','curry',seed,-.74,3.81,1.08,4.47,7.26);
 const {g,p,d,z}=h;
 if(slam)g._dbg.startDunk(p,g._dbg.finPlan(p),'a2','side',1);
 else g._dbg.startFinish(p,{...z,a1:true,mx:-1,my:0,dx:.86,dy:-.5,rs:true,rsPad:true},euro?'stick':'lay','a1');
 const a=p.action;
 return {...h,tick(i){
  const hold=!slam&&a&&(a.inSteps||a.t+1e-9<a.ideal);
  const press=offset??(lay?10:euro?41:block?13:31);
  h.step({a1:!!hold},{a1:i===press,a3:!slam&&i<9,mx:slam&&i<30?-.24:0,my:slam&&i<48?.94:0,sprint:slam});
 }};
}
const six=['kobe','nash','shaq','jordan','wade','rodman'];
function poster(PH,seed,offset=61){
 const {game:g,T3}=PH,{G,t5:A}=g,H=A.HOOP,z=A.zeroInp();
 T3.stop();g.seed(seed);
 T3.start({slots:six.map(arch=>({arch,role:'human'})),local:3,target:11,clock:24,replay:false,fouls:false});
 const [d,e,f,p,q,w]=G.players;
 Object.assign(G,{time:20,phase:'live',off:1,intro:null,needClear:false,shotClock:12,chk:null,score:[8,7],tape:null});G.vopt.replay=false;
 const points=[[.29,.42],[1.55,3.7],[-2.73,1.62],[.45,4.05],[4.1,2.97],[-3.86,2.83]];
 G.players.forEach((m,i)=>Object.assign(m,{x:points[i][0],y:H.y-points[i][1],vx:0,vy:0,vz:0,z:0,stun:0,action:null,speed:0,hasBall:m===p,face:Math.atan2(points[i][1],-points[i][0])+(i<3?Math.PI:0),off:false,prev:{},cutUntil:0,cd:0}));
 Object.assign(G.ball,{state:'held',holder:p.id,x:p.x,y:p.y,z:1.25,dead:false,lastTouch:p.id,noPick:0});
 G.players.forEach(m=>delete m.pose.passHands);Object.assign(T3.T,{acquired:19,nextPass:19.8,nextPick:Infinity});
 return {G,p,d,tick(i){
   const pad=G.players.map(()=>({...z}));
   if(i<43)Object.assign(pad[3],{mx:-.19,my:1,sprint:true,a2:false});
   if(i===24)g._dbg.startDunk(p,g._dbg.finPlan(p),'a2','two',1);
   if(i>=11&&i<36)Object.assign(pad[1],{mx:-.48,my:.46,a3:true});
   if(i>42&&i<74)Object.assign(pad[2],{mx:.65,my:.12});
   if(i>18&&i<59)pad[4].my=-.47;
   if(i<37)pad[5].my=.55;
   pad[0].a3=i>=0&&i<offset;
   pad[0].a1=i===offset;
   T3.tick(1/60,pad);
 }};
}
function makePlay(PH,id,seed,offset){
 PH.game.setAudioSink(null);
 seed??=({tip:2,spin:7,euro:10,reverse:6,range:14,block:6,thunder:4,feed:14,poster:1,win:16})[id];
 if(['spin','tip','range'].includes(id))return handle(PH,id,seed);
 if(id==='feed'||id==='win')return squad(PH,id==='win',seed);
 if(id==='poster')return poster(PH,seed,offset);
 return finish(PH,id,seed,offset);
}
function squad(PH,final,seed){
 const {game:g,T3}=PH,{G,t5:A}=g,H=A.HOOP,z=A.zeroInp();
 T3.stop();g.seed(seed);
 T3.start({slots:(final?six:['nash','kobe','shaq','wade','jordan','rodman']).map(arch=>({arch,role:'human'})),local:0,target:11,clock:24,replay:false,fouls:false});
 const [p,h,s,d,e,f]=G.players;
 Object.assign(G,{time:20,phase:'live',off:0,intro:null,needClear:false,shotClock:final?2.5:18,chk:null,score:final?[8,9]:[6,7],tape:null});
 G.vopt.replay=false;
 const points=final?[[0,7.08],[-2.55,3.19],[2.35,1.77],[1.87,5.07],[-2.14,1.77],[1.66,1.06]]:[[-4.2,1.96],[1.55,3.34],[-2.44,4.43],[-3.2,1.05],[.85,1.08],[-.43,1.34]];
 G.players.forEach((m,i)=>Object.assign(m,{x:points[i][0],y:H.y-points[i][1],vx:0,vy:0,vz:0,z:0,stun:0,action:null,speed:0,hasBall:m===h,face:Math.atan2(points[i][1],-points[i][0])+(i>2?Math.PI:0),off:false,prev:{},cutUntil:0,cd:0}));
 Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1.25,dead:false,lastTouch:h.id,noPick:0});
 G.players.forEach(m=>delete m.pose.passHands);Object.assign(T3.T,{acquired:19,nextPass:19.8,nextPick:Infinity});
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
function dressCast(p){
 const key=p.arch.key;
 const kits={
   edwards:{jersey:'#ecf9fb',trim:'#60be24',shorts:'#efffff',num:'#09224d'},
   lebron:{jersey:'#ffb11c',trim:'#611f83',shorts:'#f8a812',num:'#4a1962'},
   kobe:{jersey:'#6323a0',trim:'#ffca30',shorts:'#421474',num:'#fff0b2'},
   jordan:{jersey:'#cf1230',trim:'#120d20',shorts:'#b51029',num:'#fff4ef'}
 };
 const role={nash:'kobe',shaq:'kobe',wade:'jordan',rodman:'jordan'}[key]||key;
 PH.game.wearKit(p,kits[role]||PH.game.kitFor(p.arch,false));
}
PH.game.dress=dressCast;
