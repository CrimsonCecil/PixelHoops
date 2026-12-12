const {open,chromium,fs}=require('./load.cjs');
(async()=>{const b=await chromium.launch({executablePath:process.env.PH_CHROME});try{
for(const old of [true,false]){
const p=await open(b,old?'a7bf013':null);
const pic=await p.evaluate(()=>{
const {game:g,render:r}=PH;
g.newGame({mode:'2p',arch0:'joe',arch1:'white'});const G={...g.G,phase:'live',intro:null,players:g.G.players.map(q=>({...q,off:true})),ball:{...g.G.ball,holder:-1,state:'loose',dead:true,x:0,y:7,z:145}};
const c=cv(972,824);c.fillStyle='#090e22';c.fillRect(0,0,972,824);
for (const [i,key] of ['rooftop','park','arena'].entries()){
 r.setScene(key);
 for (const [n,cam] of [[0,[0,9.13,1.65,-.37,12.85,3.52,378]],[1,[.1,11.26,1.67,.52,7.72,2.16,369]]]){
 r.render(G,0,()=>camera(...cam));c.drawImage(r.getCtx().canvas,4+n*484,3+274*i);
 }
}return c.canvas.toDataURL()
});
fs.writeFileSync(__dirname+'/'+(old?'before':'after')+'.png',Buffer.from(pic.split(',')[1],'base64'));await p.close();
}
}finally{await b.close()}})()
