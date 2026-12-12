// One original D minor motif, with the beat shortening on every new phrase.
window.scoreMusic=(sr,put,off)=>{
 const tau=Math.PI*2;
 const write=(frame,secs,voice,pan=0)=>{
  const start=Math.round(frame*1600),samples=Math.round(secs*sr);
  for(let i=0;i<samples;i++){
   const t=i/sr;
   put(start+i,voice(t,i/samples)*Math.min(1,i/70,(samples-i)/380),pan);
  }
 };
 const hz=key=>440*2**((key-69)/12);
 function note(f,key,duration,gain,type='bell',pan=0){
  const w=tau*hz(key);
  write(f,duration,(t,u)=>{
   const a=w*t;
   if(type==='bass')return gain*(Math.sin(a)+.29*Math.sin(2*a)+.13*Math.sin(3*a))*Math.pow(1-u,.67);
   if(type==='pad')return gain*Math.sin(Math.PI*u)**.72*(Math.sin(a)+.44*Math.sin(a*1.005)+.14*Math.sin(2*a));
   if(type==='brass'){
     const bloom=Math.min(1,t*29)*Math.min(1,(1-u)*6);
     return gain*bloom*(Math.sin(a)+.42*Math.sin(2.001*a)+.3*Math.sin(3*a)+.18*Math.sin(4*a)*bloom+.23*Math.sin(.991*a));
   }
   if(type==='lead')return gain*(Math.sin(a)+.26*Math.sin(3*a)+.21*Math.sin(a*2.004))*Math.exp(-2.7*u);
   return gain*Math.exp(-3.8*u)*(Math.sin(a)+.56*Math.sin(2.001*a)*Math.exp(-6*u)+.14*Math.sin(4*a));
  },pan)
 }
 function kick(f,gain){
  write(f,.5,t=>gain*(Math.sin(tau*(47*t+2.34*(1-Math.exp(-48*t))))+.25*Math.sin(tau*94*t))*Math.exp(-11*t));
 }
 let state=1422;const noise=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/2147483648-1);
 function snare(f,gain){
   let b=0;
   write(f,.22,(t,u)=>{
    b+=(noise()-b)*.47;
    return gain*(b*.86*Math.exp(-u*4)+Math.sin(tau*192*t)*.38*Math.exp(-u*9))
   });
 }
 function hat(f,gain,pan){
  let prev=0;
  write(f,.075,(t,u)=>{let b=noise(),v=b-prev;prev=b;return v*gain*Math.exp(-6*u)},pan)
 }
 function sweep(end,duration,gain,dir=1){
  let lp=0,b=0;
  write(end-30*duration,duration,(t,u)=>{
   lp+=(noise()-lp)*(.035+.13*u*u);b+=(lp-b)*.02;
   return (lp-b)*gain*u*u;
  },dir*.34)
 }
 const roots=[38,34,36,38,34,41,36,38,34,41,36,38,34,36,38,45,45];
 const chords={38:[50,57,65,69],34:[46,53,62,65],36:[48,55,64,67],41:[53,60,65,69],45:[45,52,61,67]};
 for(const [bar,step] of bars.entries()){
  const at=beats[bar*4],root=roots[bar],ch=chords[root],length=step/30;
  const power=Math.min(1,.28+.055*bar);
  if(bar<15){
    ch.forEach((k,n)=>note(at,k,4.05*length,.009+power*.003,'pad',(n-1.5)*.34));
    if(bar>=3)for(let i=0;i<8;i++) {
      const pitch=ch[[0,1,2,1,3,2,1,2][i]]+12;
      note(at+step*i/2,pitch,.74*length, .012*power,'bell',i%2?.48:-.48)
    }
    const motif=[ch[2],ch[1]+12,ch[0]+24,ch[3]];
    for(const n of (bar===0?[0,2,3]:bar<3?[0,3]:[0,1.5,2.5,3])){
      note(at+n*step,motif[Math.floor(n)],length*1.47,.016+power*.007,bar<7?'bell':'lead',.08);
    }
    if(bar>=3) {
      const hits=bar<7?[0]:bar<11?[0,2.5]:[0,1.5,2.5];
      for(const i of hits){
        const lengthS=length*(bar<7?1.12:.91);
        note(at+i*step,root+12,lengthS,.025*power,'brass',-.25);
        note(at+i*step,root+19,lengthS,.016*power,'brass',.25)
      }
    }
    if(bar>=7)note(at+step*3.5,ch[2]+12,length*.65,.019,'lead',-.35);
  }
  for(let i=0;i<4;i++){
    const f=at+i*step;
    if(f>=956)continue;
    const strong=i===0||i===2;
    if(bar===0){if(!i)note(0,38,2.9,.046,'bass');continue}
    if(strong||bar>=7)kick(f,strong?.10:.076);
    if(bar>=3&&bar<15&&!strong)snare(f,.12*power);
    if(bar>=1)note(f,root+(i===3&&bar>4?12:0),length*.85,.029+.028*power,'bass');
    if(bar>2){
     hat(f+step/2,.022,-.3);
     if(bar>=6)hat(f,.014,.3);
     if(bar>=10 && i%2===1)hat(f+step*.75,.013,.35);
     if(bar>=12 && bar<15)note(f+step*.5,ch[(i+1)%4]+12,.55*length,.016,'lead',.2);
    }
    if(bar>=14&&bar<16)snare(f+step/2,.062);
    if(bar>=15)hat(f+step*.25,.013,.28);
  }
 }
 for(const [f,d,g] of [[72,2.3,.032],[96,.46,.05],[176,.59,.061],[256,1.12,.109],[310,.45,.065],[376,.45,.061],[456,.48,.061],[516,1.18,.14],[572,.6,.092],[628,.42,.097],[680,.47,.11],[732,.88,.137],[780,.62,.131],[872,.73,.067],[922,.53,.068],[1020,.83,.11]])sweep(f,d,.75*g,f%4?-1:1)
 for(const f of [256,516,732,780])kick(f,.08);
 // Withhold the last three beats. The three actual rim ticks carry that phrase.
 for(const f of [990,1000,1010,1020,1040,1060])kick(f,.103);
 for(const [i,pitch] of [62,69,74,77].entries()){
   note(990+i*5,pitch,.95,.041,'lead',(i-1.5)*.21);
   note(1020,pitch,1.68,.013,'pad',(i-1.5)*.27)
 }
 note(1020,38,.91,.061,'bass');
 for(const n of [50,57,65])note(1020,n,.43,.022,'brass');
 for(const [j,f] of [1035,1040,1050,1060].entries())note(f,[57,62,69,74][j],.95,.029,'bell',-.3+.2*j);
 for(const f of [84,110,161,418,467,610,652,722,817,832,848])kick(f,.055);
 for(const f of [343,449,499,660,711,988]){kick(f,.092);snare(f,.062)}
 for(const [i,k] of [74,81,86].entries())note(1020+5*i,k,1.7,.032,'bell',.19*(i-1))
}
