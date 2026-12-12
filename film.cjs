const {open,chromium,fs}=require('./load.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try {
 const page=await open(b,'new'),read=n=>fs.readFileSync('qa/'+n+'.cjs','utf8');
 await page.addScriptTag({content:read('winning-dunk-slow').split("if (typeof require === 'function'")[0]});
 const src=read('t3-alley-palm');
 await page.addScriptTag({content:'window.startLob=()=>{const mirror=1,dt=1/120;'+src.slice(src.indexOf('const { game: gm'),src.indexOf('for (const dt'))+src.slice(src.indexOf('  T3.stop()'),src.indexOf('  let peak'))+';return {G,p,tick(j){'+src.slice(src.indexOf('    const t=j*dt'),src.indexOf('    if (b.state==='))+'}}}'});
 await page.addScriptTag({content:fs.readFileSync(__dirname+'/angles.js','utf8')});
 const mode=process.argv[2]||'sample';
 for(const part of ['spin','lob','slam']){
 await page.evaluate(part=>{
   const R=PH.render,game=PH.game;
   const s=part==='spin'?SpinReview.stage(PH,'joe',{angle:28,hand:1,gap:1.28}):part==='lob'?startLob():WinningDunkQA.stage(PH,'t3',1);
   const {p,d,G,tick}=s;
   if(part==='spin') {d.stun=0;Object.assign(G.players[4],{x:-4,y:10.6});Object.assign(G.players[2],{x:-5.5,y:10.4})}
   R.setScene(({spin:'rooftop',lob:'rooftop',slam:'park'})[part]);
   const team={jersey:'#0872c5',shorts:'#064f9b',trim:'#5af7fe',num:'#f2fdff',pinstripes:'#3688cf'},away={jersey:'#ce273b',shorts:'#891d30',trim:'#ffb45c',num:'#fffaff'};
   const avatars=[
    ['#864630','#bc7452','curlfade','#e9fcff'],['#aa6642','#f4a379','short'],['#562b24','#99543b','afro','#40d7fa'],
    ['#78452b','#c27c53','locks'],['#904e36','#cd8050','fade','#f9c745'],['#b67746','#fac391','swept']];
   let players=G.players.map((m,i)=>{
    let id=part==='slam'?(i+3)%6:i;
    let who=part==='slam'?['#763d28','#ac6042','fade','#fff4c2']:avatars[id];
    const col={...m.col,inkKey:'street'+id,skin:who.slice(0,2),hair:id===5?'#713e26':'#25191d',style:who[2],band:who[3],beard:'',face:id?'square':'long',mask:null,smile:null,tattoos:null,dyed:null,sleeve:null,wristband:id===0?['#9bbbd7','#f3ffff']:null};
    game.wearKit({col,arch:{num:part==='slam'?'32':['08','14','21','05','26','11'][id]}},part==='slam'?{jersey:'#faaa1c',shorts:'#ef8420',trim:'#4c276b',num:'#351653'}:id<3?team:away);
    return col;
   });
   let at=-1;
   game.setAudioSink((kind,name)=>{if(kind==='play')console.log(part,at,name)});
   window.shoot=(frame,debug)=>{
    for(;at<frame;){
     at++;
     if(part==='spin'){
       let n=at-117;
       tick(n===0||n===1||n===6||n===7,n<5?0:-45,n>=79?{mx:-.32,my:.95,sprint:true}:{});
     }else tick(at)
    }
    const a=G.ball,H=game.t5.HOOP;
    const shot={...G,mode:'cinema',players:G.players.map((m,i)=>({...m,off:m.off||(part==='spin'&&i!==0&&i!==3&&at<191)||(part==='lob'&&at>=40&&i!==2)||(part==='slam'&&i!==3),ghosts:null,col:players[i],ring:false,sk:null})),floats:[],banner:null,replay:null,intro:null};
    R.render(shot,1/60,()=>camera(...lens(part,at,p,a,H)));
    if(debug) console.log(part, at, p.action?.kind||p.action?.type||'-', G.score.join('/'),[p.x,p.y,p.z,a.x,a.y,a.z].map(x=>x.toFixed(2)).join(' '));
    return R.getCtx().canvas.toDataURL();
   };
 },part);
 const frames=mode==='sample'?Array.from({length:12},(_,i)=>({spin:26,lob:17,slam:9}[part])*(i+1)):await page.evaluate(part=>timeline(part),part);
 let n=0;
 for(let i=0;i<frames.length;i+=12){
 let images=await page.evaluate(([times,debug])=>times.map(t=>shoot(t,debug)),[frames.slice(i,i+12),mode==='sample']);
 for(let d of images) fs.writeFileSync(__dirname+'/film/'+part+'-'+String(n++).padStart(3,'0')+'.png',Buffer.from(d.split(',')[1],'base64'));
 }
 console.log(part,n+' frames');
 }
}finally{await b.close()}})()
