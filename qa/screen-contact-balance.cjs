// 真实按 B 站墙、真人移动撞墙或追防；统计从接触开始的减速、失衡与后卫拉开的距离。
(() => {
  const dt=1/60, dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function setup(PH,keys,seed) {
    const {game,T3}=PH,{G,t5:A}=game,T=T3.T;
    T3.stop(); game.seed(seed);
    T3.start({slots:keys.map(arch=>({arch,role:'human'})),clock:24,local:2,replay:false,fouls:false});
    A.checkStep(2);
    Object.assign(G,{time:30,phase:'live',score:[6,6],off:0,needClear:false,shotClock:18,chk:null,intro:null,tape:null,banner:null,bumpT:-9,pushT:-9});
    const [h,w,s,d,c,b]=G.players;
    const place=(p,x,y,vx=0,vy=0)=>Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,action:null,stam:100,hasBall:false});
    place(h,1.3,7.55);place(w,-6,11.4);place(s,0,7);place(d,-2.6,7);place(c,-5.7,10.5);place(b,4.8,12.4);
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false}); A.pickup(h);G.needClear=false;
    Object.assign(h,{gather:false,gaUsed:true,catchDribbled:true,dribDead:false});
    const marks=new Map([[d,h],[c,w],[b,s]]);
    marks.forEach((q,p)=>{p.opp=q;q.opp=p;});
    Object.assign(T,{marks,defTeam:1,acquired:29,nextPass:0,nextPick:Infinity});
    const tick=T3.tick;
    return {PH,game,T3,T,G,A,h,w,s,d,c,b,place,tick:inputs=>tick(dt,inputs)};
  }

  function screen(PH,{wall='shaq',guard='klay',seed=1,speed=4.8,offset=0.08,badges=true,disable=null,mature=true}={}) {
    const S=setup(PH,['mitchell','reggiemiller',wall,guard,'white','jjj'],seed);
    const {game,G,T,A,h,s,d,tick}=S, z=A.zeroInp;
    PH.B5.off=!badges;
    PH.B5.dis.brick=disable==='brick'; PH.B5.dis.dodger=disable==='dodger';
    const input=(chase=false)=>{
      const dx=h.x-d.x,dy=h.y-d.y,len=Math.max(0.45,Math.hypot(dx,dy));
      return {0:{...z(),mx:chase?.48:0,my:chase?.88:0,sprint:chase},
        2:{...z(),k3:{B:true}},3:{...z(),mx:chase?dx/len:1,my:chase?dy/len:0,sprint:true}};
    };
    // 不预置 T.pick 或命中；防守者先站在墙外，再从同一切入点按给定速度跑过。
    for(let i=0;i<(mature?28:8);i++)tick({2:{...z(),k3:{B:true}}});
    if(!T.pick || T.pick.s!==s || !s.screen3)throw Error('未建立真实挡墙');
    game.seed(seed*7919+13);
    const edge=Math.sqrt(0.94**2-offset**2);
    Object.assign(d,{x:s.x-edge-0.012,y:s.y+offset,vx:speed,vy:0,speed,face:0});
    const at=G.time,r={};
    function step() {
      tick(input(r.at!=null));
      if(r.at==null && T.pick?.contact?.d===d) {
        Object.assign(r,{at:G.time-at,tier:d.scrHit?.tier||1,slow:d.screenSlow3-G.time,stun:d.stun,kind:d.stun?d.stunK:'slow',
          keep:d.screenSpeed3,gap0:dist(h,d),badge:[PH.B5.tier(s,'brick'),PH.B5.tier(d,'dodger')]});
      }
      if(r.at!=null && r.gap==null && G.time-at-r.at>=0.45-1e-8) r.gap=dist(h,d);
    }
    return {...S,at,step,r};
  }
  function contact(PH,seed,post=false,mode='t3') {
    const S=setup(PH,['shaq','reggiemiller','jjj','trae','white','kessler'],seed);
    const {game,T3}=PH,{G,t5:A}=game;
    let h=S.h,d=S.d;
    if(mode==='2p') { T3.stop();game.newGame({mode:'2p',arch0:'shaq',arch1:'trae',fouls:false});[h,d]=G.players; }
    if(mode==='t5') {
      T3.stop();
      A.begin(Array.from({length:10},(_,i)=>Object.assign(A.makePlayer(i,i===0?'shaq':i===5?'trae':'klay','p1',game.TEAMS[+(i>=5)]),{tm:+(i>=5)})));
      G.players.forEach((q,i)=>S.place(q,(i%5-2)*2.5,2+Math.floor(i/5)*9));
      h=G.players[0]; d=G.players[5];
    }
    Object.assign(G,{time:30,phase:'live',intro:null,needClear:false,chk:null,tape:null,banner:null,off:0,shotClock:18,bumpT:-9,pushT:-9,fouls:false});
    if(mode==='t3')S.place(S.s,6.4,9.2);
    Object.assign(h,{x:-0.82,y:7,z:0,vx:5.8,vy:0,speed:5.8,gather:false,gaUsed:true,dribDead:false,action:null,stun:0,hasBall:true,stam:100,post,face:post?Math.PI:0});
    Object.assign(d,{x:0,y:7,z:0,vx:0,vy:0,speed:0,cd:0,action:null,stun:0,hasBall:false,stam:100});
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,holder:h.id,state:'held',dead:false,wasShot:false});game.seed(seed*7919+13);
    const at=G.time,r={};
    function step() {
      const run={...A.zeroInp(),mx:1,my:0,sprint:!post,post};
      if(mode==='2p')game.tick(dt,p=>p===h?run:A.zeroInp());
      else if(mode==='t5')A.step(G.players.map(p=>p===h?run:A.zeroInp()),dt);
      else S.tick({0:run});
      if(r.at==null && G.bumpT>=at)Object.assign(r,{at:G.time-at,kind:d.stunK||'',stun:d.stun,fall:d.stunK==='fall'&&d.stun>0});
    }
    return {...S,h,d,G,at,step,r};
  }
  // 同一名无球中锋、同样的追防线路。只有战术实际让他站墙，才由 5V5 掩护模块接手。
  function five(PH,set) {
    PH.T3.stop(); const {T5,game}=PH,{G}=game;
    game.seed(17); T5.start({home:'DEN',away:'GSW',human:-1});
    const T=T5.T, off=T.tm[0].on, def=T.tm[1].on, s=off.find(p=>p.arch.key==='jokic'), h=off.find(p=>p!==s), d=def[0];
    Object.assign(T,{phase:'live',time:10,pick:null}); Object.assign(G,{time:10,phase:'live',off:0});
    G.players.forEach((p,i)=>Object.assign(p,{x:5.8,y:2+i,z:0,vx:0,vy:0,speed:0,action:null,stun:0,off:false,hasBall:p===h}));
    Object.assign(G.ball,{state:'held',holder:h.id,dead:false});
    Object.assign(s,{x:0,y:7}); Object.assign(h,{x:2,y:7});
    s.f5.scrSet=set?{type:'flare',t:9.5,for:h,pl:1}:null;
    Object.assign(d,{x:-0.72,y:7,face:0,vx:5.6,speed:5.6,mark:h,opp:h}); d.f5.scr=-10;
    PH.scr.step(T,1/60);
    return d.scrHit?.tier||0;
  }
  const api={screen,contact,five};
  if(typeof module==='object')module.exports=api;else window.ScreenImpactQA=api;
})();

if(typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
  const opt=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null;
  const root=opt('--root')||path.resolve(__dirname,'..');
  let rand=43;
  const PH=require(path.join(root,'qa/replay-record.cjs')).load(null,()=>((rand=(Math.imul(rand,1664525)+1013904223)>>>0)/2**32));
  if(opt('--profile'))PH.TUNE.load(JSON.parse(fs.readFileSync(opt('--profile'),'utf8')));
  function run(opts) {
    const S=module.exports.screen(PH,{...opts,seed:rand=opts.seed});
    for(let i=0;i<85 && S.r.gap==null;i++)S.step();
    assert(S.r.gap!=null,'真实碰撞并观察追防：'+JSON.stringify(opts));
    return S.r;
  }
  const rows={},summary=rs=>({n:rs.length,slow:rs.reduce((a,r)=>a+r.slow,0)/rs.length,min:Math.min(...rs.map(r=>r.slow)),
    gap:rs.reduce((a,r)=>a+r.gap,0)/rs.length,daze:rs.filter(r=>r.kind==='daze').length,fall:rs.filter(r=>r.kind==='fall').length});
  function row(wall,guard,more={}) {
    const rs=Array.from({length:96},(_,i)=>run({wall,guard,seed:i+1,speed:[3.5,4.8,6.2][i%3],offset:[0.10,0.28][Math.floor(i/3)%2],...more}));
    return summary(rs);
  }
  for(const wall of ['trae','kat','shaq']) for(const guard of ['klay','caruso','white'])rows[wall+'/'+guard]=row(wall,guard);
  rows.noBrick=row('shaq','klay',{disable:'brick'}); rows.noDodge=row('shaq','white',{disable:'dodger'});
  rows.glance=row('shaq','klay',{offset:0.89,speed:4.8});
  rows.justSet=row('shaq','klay',{mature:false,speed:5.5});
  PH.B5.off=false; PH.B5.dis.brick=PH.B5.dis.dodger=false;
  const bumps={};
  for(const mode of ['2p','t3','t5'])for(const post of [false,true]){
    const rs=Array.from({length:96},(_,i)=>{const S=module.exports.contact(PH,rand=i+1,post,mode);
      for(let f=0;f<25&&S.r.at==null;f++)S.step();
      assert(S.r.at!=null,'身体实际接触：'+mode+'/'+post);return S.r;});
    bumps[mode+'/'+post]={fall:rs.filter(r=>r.fall).length,n:rs.length,stun:rs.reduce((a,r)=>a+r.stun,0)/rs.length};
  }
  const five={space:module.exports.five(PH,false),screen:module.exports.five(PH,true)};
  const result={rows,bumps,five};
  console.log(JSON.stringify(result,(_,v)=>typeof v==='number'?+v.toFixed(3):v));
  if(opt('--out'))fs.writeFileSync(opt('--out'),JSON.stringify(result,null,2));
  if(!process.argv.includes('--report')) {
    assert(rows['trae/white'].min>=0.43,'无徽章弱掩护撞实也能拖住强过挡人');
    assert(rows['shaq/klay'].daze+rows['shaq/klay'].fall>rows['kat/klay'].daze+rows['kat/klay'].fall);
    assert(rows['shaq/klay'].fall>0 && rows['shaq/klay'].fall<48 && rows['shaq/white'].fall < rows['shaq/klay'].fall);
    assert(rows['shaq/klay'].slow>rows.noBrick.slow && rows.noBrick.fall<rows['shaq/klay'].fall);
    assert(rows['shaq/white'].slow<rows.noDodge.slow && rows['shaq/white'].daze+rows['shaq/white'].fall < rows.noDodge.daze+rows.noDodge.fall);
    assert(rows.glance.fall===0 && rows.glance.daze===0 && rows.justSet.fall===0 && rows.justSet.daze===0,'擦肩和刚落位不产生重反应');
    assert(five.space===0 && five.screen>=2,'5V5 无球站位不被当作掩护，真站墙能卡住追防人');
    for(const mode of ['2p','t3','t5'])assert(bumps[mode+'/false'].fall===0 && bumps[mode+'/true'].fall>0,'普通跑动最多撞退，背打仍可撞倒');
  }
}
