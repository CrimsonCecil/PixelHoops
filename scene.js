function prepare(id){
 const game=PH.game,R=PH.render,frames=timeline(id);
 const s=makePlay(PH,id),{p,d,G,tick}=s;
 const team=G.players.length===6;
 R.setScene(team?'arena':['range','block','thunder'].includes(id)?'park':'rooftop');
 G.players.forEach(dressCast);
 let at=-1;window.events=[];
 game.setAudioSink((kind,name)=>{if(kind==='play')events.push([at,name])});
 window.shoot=j=>{
   const target=Math.round(frames[j]);
   for(;at<target;){at++;tick(at)}
   if(j===frames.length-1){
    const expected={tip:'2:0',euro:'2:0',reverse:'2:0',range:'3:0',thunder:'2:0',feed:'8:7',poster:'8:9',win:'11:9'};
    if(expected[id]&&G.score.join(':')!==expected[id])throw Error(id+' '+G.score.join(':'));
    if(id==='block'&&!G.stats[1].blk)throw Error('block');
    if(id==='poster'&&!G.fx.led.text.includes('隔人'))throw Error('poster')
   }
   const a=G.ball,H=game.t5.HOOP;
   const scene={...G,mode:'cinema',players:G.players.map(m=>({...m,off:m.off||(id==='tip'&&m===d),dummy:true,ghosts:null,ring:false,sk:null})),floats:[],banner:null,replay:null,intro:null};
   R.render(scene,1/60,()=>camera(...lens(id,frames[j],p,a,H,j)));
   const c=R.getCtx();
   if(team)score(c,id,j,G);
   return c.canvas.toDataURL()
 };
 return frames.length
}
function label(c,text,x,y,sz,col,align='left'){
 c.textBaseline='alphabetic';c.textAlign=align;c.fillStyle=col;c.font=sz+'px "Fusion Pixel 12px Proportional SC"';c.fillText(text,x,y);
}
function score(c,id,j,G){
 const win=id==='win' && G.score[0]>G.score[1];
 const t=win?0:Math.max(G.shotClock,0);
 const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 const x=12,y=10;
 box(x,y,129,24,'#101321');box(x,y,38,24,'#6323a0');box(x+91,y,38,24,'#cf1230');
 label(c,String(G.score[0]),x+19,y+18,16,'#ffffff','center');label(c,String(G.score[1]),x+110,y+18,16,'#ffffff','center');
 label(c,win?'FINAL':(Math.floor(t*10)/10).toFixed(1),x+64,y+17,win?12:16,win?'#ffd479':t<.1?'#ff563f':'#ffbf40','center');
 if(win){box(12,38,129,20,'#ffbf36');label(c,'GAME WINNER',78,54,12,'#20142e','center')}
}
