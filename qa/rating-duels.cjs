// Fixed 11-point games. Reuse the same seeds, team order and matchups on either side of a patch.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'), 'js');
const w = { PH:{}, performance, setTimeout(){},clearTimeout(){},addEventListener(){} };
w.window = w;
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team5','team3']) {
  new Function('window','PH',fs.readFileSync(path.join(root,name+'.js'),'utf8'))(w,w.PH);
}
const g=w.PH.game, G=g.G;
const pairs=[['delarrea','sga'],['karaban','giannis'],['stirtz','curry'],['beringer','jokic']];
for(const [low,high] of pairs) {
  const record = {low,high,win:0,loss:0,incomplete:0,scored:0,allowed:0,opponentFGA:0,opponentFG:0};
  for(let i=0;i<32;i++) {
    const left=i%2,right=1-left;
    g.seed(14001+(i>>1)*573);
    g.newGame({target:11,mode:'cpu',arch0:left?high:low,arch1:left?low:high,diff:1,clock:24,replay:false});
    for(const p of G.players)p.ctrl='cpu';
    G.vopt.replay=false;g.introEnd();
    for(let j=0;j<24000&&G.winner<0&&G.state!=='over'&&G.phase!=='over';j++)g.tick(1/60);
    if(G.winner<0){record.incomplete++;continue;}
    record[G.winner===left?'win':'loss']++;
    record.scored+=G.score[left];record.allowed+=G.score[right];
    record.opponentFGA+=G.stats[right].fga;record.opponentFG+=G.stats[right].fg;
  }
  console.log(JSON.stringify(record));
}
