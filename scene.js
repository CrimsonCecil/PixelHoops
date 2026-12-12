function prepare(id){
 const game=PH.game,R=PH.render,frames=timeline(id);
 const s=makePlay(PH,id),{p,d,G,tick}=s;
 const court={dawn:'rooftop',spin:'rooftop',lob:'rooftop',block:'park',impact:'arena',pair:'park',mill:'park',slam:'arena',big:'arena',handle:'arena',clock:'arena',shot:'arena'};
 R.setScene(court[id]);
 const kits=[
  {jersey:'#0872c5',shorts:'#064f9b',trim:'#5af7fe',num:'#f2fdff',pinstripes:'#3688cf'},
  {jersey:'#ce273b',shorts:'#891d30',trim:'#ffb45c',num:'#fffaff'},
  {jersey:'#faaa1c',shorts:'#ef8420',trim:'#4c276b',num:'#351653'},
  {jersey:'#f4f5e9',shorts:'#e0dfd9',trim:'#165997',num:'#0b2c62'},
  {jersey:'#522479',shorts:'#341961',trim:'#e892fc',num:'#fff4be'},
  {jersey:'#048975',shorts:'#045d62',trim:'#52e0ae',num:'#fdffe7'}];
 const avatars=[
   ['#864630','#bc7452','curlfade','#e9fcff'],['#aa6642','#f4a379','short'],['#562b24','#99543b','afro','#40d7fa'],
   ['#78452b','#c27c53','locks'],['#904e36','#cd8050','fade','#f9c745'],['#b67746','#fac391','swept']];
 const look=G.players.map((m,i)=>{
   const a=(id==='mill'||id==='impact')&&m===p?0:id==='block'&&i===1?4:(id==='handle'||id==='shot')&&i===1?3:i;
   let kit=a<3?0:1,who=avatars[a],num=['08','14','21','05','26','11'][a];
   if(id==='impact'||id==='pair'){kit=id==='impact'?3:a<3?1:0;if(a===1){who=avatars[3];num='35'}}
   if(id==='mill')kit=a<3?0:1;
   if(id==='slam'&&m===p){kit=3;num='32';who=['#763d28','#ac6042','fade','#fff4c2']}
   if(id==='big'&&m===p){kit=0;num='55';who=avatars[2]}
   if((id==='mill'||id==='impact') && m===p){kit=0;who=avatars[0];num='08'}
   if(id==='handle'||id==='shot') {kit=m===p?0:3;if(m===p){who=avatars[0];num='08'}}
   const col={...m.col,inkKey:'street'+a,skin:who.slice(0,2),hair:a===5?'#713e26':'#25191d',style:who[2],band:who[3],beard:'',face:a?'square':'long',mask:null,smile:null,tattoos:null,dyed:null,sleeve:null,wristband:a===0?['#9bbbd7','#f3ffff']:null};
   game.wearKit({col,arch:{num}},kits[kit]);return col;
 });
 let at=-1;
 game.setAudioSink((kind,name)=>{if(kind==='play')console.log(id,at,name)});
 window.shoot=j=>{
   const target=Math.round(frames[j]);
   for(;at<target;){at++;tick(at)}
   const show=m=>{
     if(id==='dawn')return j>=72&&(m===p||m===d);
     if(id==='clock')return false;
     if(id==='handle'||id==='shot')return m===p||m===d;
     if(id==='slam'||id==='big')return m===p;
     if(id==='impact')return m===p||m===d;
     if(id==='lob'&&at>=40)return m===p;
     if(id==='spin'&&at<191)return m===p||m===d;
     if(id==='mill'||id==='pair')return m===p||steps[id][j]<27&&(m.id===0||m.id===5);
     return !m.off;
   };
   const a=G.ball,H=game.t5.HOOP, hide=id==='dawn'&&j<72||id==='clock';
   const scene={...G,mode:'cinema',players:G.players.map((m,i)=>({...m,off:!show(m),dummy:true,ghosts:null,col:look[i],ring:false,sk:null})),floats:[],banner:null,replay:null,intro:null};
   if(id==='shot'&&G.fx.led)scene.fx={...G.fx,led:{...G.fx.led,text:G.score[0]>G.score[1]?'GAME WINNER   绝杀':'LAST SHOT    最后一投'}};
   if(hide)scene.ball={...a,x:80,y:80,z:0,state:'loose',holder:-1,dead:true};
   R.render(scene,1/60,()=>camera(...lens(id,frames[j],p,a,H,j)));
   const c=R.getCtx();
   if(!hide && id==='shot' && j<129){
     const pos=R.proj(a.x,a.y,a.z);
     if(pos.x<7||pos.y<7||pos.x>473||pos.y>262)console.log('outside',id,j,Math.round(pos.x),Math.round(pos.y));
   }
   if(id==='clock'||id==='handle'||id==='shot') score(c,id,j,G);
   return c.canvas.toDataURL()
 };
 return frames.length
}
function label(c,text,x,y,sz,col,align='left'){
 c.textBaseline='alphabetic';c.textAlign=align;c.fillStyle=col;c.font=sz+'px "Fusion Pixel 12px Proportional SC"';c.fillText(text,x,y);
}
function score(c,id,j,G){
 const win=id==='shot' && G.score[0]>G.score[1];
 const t=id==='clock'?2.5:Math.max(G.gclock,0);
 const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 const x=12,y=10;
 box(x,y,129,24,'#101321');box(x,y,38,24,'#0b5396');box(x+91,y,38,24,'#dbd8c8');
 label(c,win?'13':'10',x+19,y+18,16,'#ffffff','center');label(c,'11',x+110,y+18,16,'#211a35','center');
 label(c,win?'FINAL':(Math.floor(t*10)/10).toFixed(1),x+64,y+17,win?12:16,win?'#ffd479':t<.1?'#ff563f':'#ffbf40','center');
 if(win){box(12,38,129,20,'#ffbf36');label(c,'GAME WINNER',78,54,12,'#20142e','center')}
}
